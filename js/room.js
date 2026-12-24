/**
 * Room Lifecycle Manager
 * Handles room creation, authenticated invitation-key joining,
 * reconnection after refresh, presence tracking, and leaving/closing rooms.
 */

import { APP_CONFIG } from "../firebase-config.js";
import { initFirebase, ensureAnonymousUser } from "./firebase.js";
import {
  generateRoomCode,
  generateJoinKey,
  normalizeRoomCode,
  normalizeJoinKey,
  isValidRoomCode,
  isValidJoinKey,
  sanitizeName,
  saveActiveSession,
  clearActiveSession
} from "./utils.js";

/**
 * Creates a brand-new private room atomically.
 * Retries automatically on the extremely unlikely event of a room code collision.
 */
export async function createRoom(displayName) {
  const cleanName = sanitizeName(displayName, APP_CONFIG.maxNameLength);
  if (!cleanName) {
    throw Object.assign(new Error("Please enter your name or nickname."), { code: "app/invalid-name" });
  }

  const { db, dbMod } = await initFirebase();
  const user = await ensureAnonymousUser();
  const uid = user.uid;

  const now = Date.now();
  const expiryMs = (APP_CONFIG.roomExpiryHours || 168) * 60 * 60 * 1000;
  const expiresAt = now + expiryMs;

  let lastError = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    const roomCode = generateRoomCode();
    const joinKey = generateJoinKey();

    const updates = {};
    updates[`rooms/${roomCode}/meta`] = {
      code: roomCode,
      createdAt: now,
      expiresAt,
      createdBy: uid,
      status: "lobby",
      version: 1
    };
    updates[`rooms/${roomCode}/joinKey`] = joinKey;
    updates[`rooms/${roomCode}/memberIndex/A`] = uid;
    updates[`rooms/${roomCode}/members/${uid}`] = {
      slot: "A",
      name: cleanName,
      joinedAt: now,
      ready: false,
      left: false
    };
    updates[`rooms/${roomCode}/presence/${uid}`] = {
      online: true,
      lastSeen: dbMod.serverTimestamp()
    };
    updates[`rooms/${roomCode}/progress`] = {
      chapterIndex: 0,
      questionIndex: 0,
      phase: "lobby",
      seq: 0,
      updatedAt: now
    };

    try {
      await dbMod.update(dbMod.ref(db), updates);
      const session = { roomCode, uid, slot: "A", name: cleanName, joinKey };
      saveActiveSession(session);
      return session;
    } catch (err) {
      lastError = err;
      const msg = String(err?.code || err?.message || "");
      // Retry only if it could be a room-code collision
      if (!msg.includes("PERMISSION_DENIED") && !msg.includes("permission-denied")) {
        throw err;
      }
    }
  }
  throw lastError || new Error("Could not create room. Please try again.");
}

/**
 * Joins an existing room as participant B using roomCode + invite joinKey.
 * If this exact authenticated device is ALREADY a member (e.g. page refresh
 * or clicking the invite link again), gracefully reconnects instead of failing.
 */
export async function joinRoom(rawRoomCode, rawJoinKey, displayName) {
  const roomCode = normalizeRoomCode(rawRoomCode);
  const joinKey = normalizeJoinKey(rawJoinKey);
  const cleanName = sanitizeName(displayName, APP_CONFIG.maxNameLength);

  if (!isValidRoomCode(roomCode)) {
    throw Object.assign(new Error("Please enter a valid 6-character room code."), { code: "app/invalid-code" });
  }
  if (!cleanName) {
    throw Object.assign(new Error("Please enter your name or nickname."), { code: "app/invalid-name" });
  }

  const { db, dbMod } = await initFirebase();
  const user = await ensureAnonymousUser();
  const uid = user.uid;

  // First check if this device is already a member of this room (reconnection path)
  const existing = await tryReconnectToRoom(roomCode, uid, db, dbMod);
  if (existing) {
    // Optionally update name if user changed it and mark back inside room
    const updates = {};
    if (cleanName && cleanName !== existing.name) {
      updates[`rooms/${roomCode}/members/${uid}/name`] = cleanName;
      existing.name = cleanName;
    }
    updates[`rooms/${roomCode}/members/${uid}/left`] = false;
    updates[`rooms/${roomCode}/presence/${uid}`] = {
      online: true,
      lastSeen: dbMod.serverTimestamp()
    };
    await dbMod.update(dbMod.ref(db), updates);
    saveActiveSession(existing);
    return existing;
  }

  // New member must supply valid invite passcode
  if (!isValidJoinKey(joinKey)) {
    throw Object.assign(
      new Error("Please include the invite passcode or open the full invitation link shared with you."),
      { code: "app/missing-key" }
    );
  }

  const now = Date.now();
  const updates = {};
  updates[`rooms/${roomCode}/joinAttempts/${uid}`] = joinKey;
  updates[`rooms/${roomCode}/memberIndex/B`] = uid;
  updates[`rooms/${roomCode}/members/${uid}`] = {
    slot: "B",
    name: cleanName,
    joinedAt: now,
    ready: false,
    left: false
  };
  updates[`rooms/${roomCode}/presence/${uid}`] = {
    online: true,
    lastSeen: dbMod.serverTimestamp()
  };

  await dbMod.update(dbMod.ref(db), updates);

  const session = { roomCode, uid, slot: "B", name: cleanName, joinKey };
  saveActiveSession(session);
  return session;
}

async function tryReconnectToRoom(roomCode, uid, db, dbMod) {
  try {
    const memberSnap = await dbMod.get(dbMod.ref(db, `rooms/${roomCode}/members/${uid}`));
    if (!memberSnap.exists()) return null;
    const member = memberSnap.val();
    const metaSnap = await dbMod.get(dbMod.ref(db, `rooms/${roomCode}/meta`));
    if (!metaSnap.exists()) return null;
    const meta = metaSnap.val();
    if (meta.expiresAt && Date.now() > meta.expiresAt) {
      throw Object.assign(new Error("This room has expired."), { code: "app/room-expired" });
    }
    let joinKey = "";
    try {
      const keySnap = await dbMod.get(dbMod.ref(db, `rooms/${roomCode}/joinKey`));
      if (keySnap.exists()) joinKey = keySnap.val();
    } catch {
      // Non-fatal
    }
    return {
      roomCode,
      uid,
      slot: member.slot,
      name: member.name,
      joinKey
    };
  } catch (err) {
    if (err?.code === "app/room-expired") throw err;
    // PERMISSION_DENIED simply means not yet a member
    return null;
  }
}

/**
 * Reconnects to a previously joined room stored in localStorage.
 */
export async function reconnectRoom(roomCode) {
  const normalized = normalizeRoomCode(roomCode);
  if (!isValidRoomCode(normalized)) return null;

  const { db, dbMod } = await initFirebase();
  const user = await ensureAnonymousUser();
  const session = await tryReconnectToRoom(normalized, user.uid, db, dbMod);
  if (!session) {
    clearActiveSession();
    return null;
  }

  // Re-mark online
  try {
    await dbMod.update(dbMod.ref(db), {
      [`rooms/${normalized}/members/${user.uid}/left`]: false,
      [`rooms/${normalized}/presence/${user.uid}`]: {
        online: true,
        lastSeen: dbMod.serverTimestamp()
      }
    });
  } catch {
    // Non-fatal during temporary offline states
  }

  saveActiveSession(session);
  return session;
}

/**
 * Monitors Firebase connection state (.info/connected) and updates presence
 * with an automatic onDisconnect handler so the partner sees real status.
 */
export function attachPresence(roomCode, uid, onConnectionChange) {
  let unsub = null;
  let active = true;

  initFirebase().then(({ db, dbMod }) => {
    if (!active) return;
    const connectedRef = dbMod.ref(db, ".info/connected");
    const presenceRef = dbMod.ref(db, `rooms/${roomCode}/presence/${uid}`);

    unsub = dbMod.onValue(connectedRef, (snap) => {
      const isConnected = snap.val() === true;
      if (onConnectionChange) onConnectionChange(isConnected);
      if (isConnected) {
        dbMod
          .onDisconnect(presenceRef)
          .set({ online: false, lastSeen: dbMod.serverTimestamp() })
          .catch(() => {});
        dbMod
          .set(presenceRef, { online: true, lastSeen: dbMod.serverTimestamp() })
          .catch(() => {});
      }
    });
  }).catch(() => {});

  return () => {
    active = false;
    if (unsub) unsub();
  };
}

/**
 * Marks the participant as having left the room and cleans up local session.
 * Does NOT erase the partner's keepsake so they can still read/export shared answers.
 */
export async function leaveRoom(roomCode, uid) {
  try {
    const { db, dbMod } = await initFirebase();
    await dbMod.update(dbMod.ref(db), {
      [`rooms/${roomCode}/members/${uid}/left`]: true,
      [`rooms/${roomCode}/members/${uid}/leftAt`]: Date.now(),
      [`rooms/${roomCode}/presence/${uid}`]: {
        online: false,
        lastSeen: dbMod.serverTimestamp()
      }
    });
  } catch {
    // Ignore errors when leaving while offline/expired
  } finally {
    clearActiveSession();
  }
}

/**
 * Permanently closes a room so no new writes/answers can be added.
 */
export async function closeRoom(roomCode, uid) {
  const { db, dbMod } = await initFirebase();
  await dbMod.update(dbMod.ref(db), {
    [`rooms/${roomCode}/meta/status`]: "closed",
    [`rooms/${roomCode}/meta/closedBy`]: uid
  });
}
