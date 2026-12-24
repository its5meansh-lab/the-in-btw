/**
 * Real-Time Room Synchronizer
 * ---------------------------------------------------------------------------
 * Subscribes to individual child paths under /rooms/{roomCode} instead of the
 * room root so Firebase's strict server-side read rules on /answers and
 * /finalThoughts remain fully enforced.
 *
 * Partner's answer is ONLY subscribed to once BOTH submission flags are true.
 */

import { initFirebase } from "./firebase.js";
import { CHAPTERS } from "./questions.js";

export function createEmptyRoomState(session) {
  return {
    roomCode: session.roomCode,
    myUid: session.uid,
    mySlot: session.slot,
    partnerSlot: session.slot === "A" ? "B" : "A",
    joinKey: session.joinKey || "",
    connected: true,
    meta: null,
    memberIndex: {},
    members: {},
    presence: {},
    progress: null,
    submissions: {},
    answers: {},         // { [qid]: { A?: {...}, B?: {...} } }
    reactions: {},       // { [qid]: { [uid]: reactionId } }
    reflections: {},     // { [cid]: { [uid]: reflectionId } }
    finalSubmissions: {},// { A?: {...}, B?: {...} }
    finalThoughts: {},   // { A?: {...}, B?: {...} }
    hydrated: {
      meta: false,
      members: false,
      progress: false
    }
  };
}

export class RoomSync {
  constructor(session, onUpdate, onError) {
    this.session = session;
    this.onUpdate = onUpdate;
    this.onError = onError;
    this.state = createEmptyRoomState(session);
    this.unsubs = [];
    this.answerUnsubs = new Set();
    this.finalUnsubs = new Set();
    this.started = false;
    this.disposed = false;
    this._emitScheduled = false;
  }

  emit() {
    if (this.disposed) return;
    if (this._emitScheduled) return;
    this._emitScheduled = true;
    queueMicrotask(() => {
      this._emitScheduled = false;
      if (!this.disposed && this.onUpdate) {
        this.onUpdate(this.state);
      }
    });
  }

  setLocalConnection(connected) {
    if (this.state.connected !== connected) {
      this.state.connected = connected;
      this.emit();
    }
  }

  async start() {
    if (this.started || this.disposed) return;
    this.started = true;

    const { db, dbMod } = await initFirebase();
    if (this.disposed) return;

    const base = `rooms/${this.session.roomCode}`;

    const subscribe = (subpath, handler, handleErr = true) => {
      const r = dbMod.ref(db, `${base}/${subpath}`);
      const unsub = dbMod.onValue(
        r,
        (snap) => {
          if (this.disposed) return;
          handler(snap.val());
          this.emit();
        },
        (err) => {
          if (this.disposed) return;
          if (handleErr && this.onError) {
            this.onError(err, subpath);
          }
        }
      );
      this.unsubs.push(unsub);
    };

    subscribe("meta", (val) => {
      this.state.meta = val;
      this.state.hydrated.meta = true;
    });

    subscribe("joinKey", (val) => {
      if (val) this.state.joinKey = val;
    }, false);

    subscribe("memberIndex", (val) => {
      this.state.memberIndex = val || {};
    });

    subscribe("members", (val) => {
      this.state.members = val || {};
      this.state.hydrated.members = true;
    });

    subscribe("presence", (val) => {
      this.state.presence = val || {};
    });

    subscribe("progress", (val) => {
      this.state.progress = val;
      this.state.hydrated.progress = true;
    });

    subscribe("reactions", (val) => {
      this.state.reactions = val || {};
    });

    subscribe("reflections", (val) => {
      this.state.reflections = val || {};
    });

    subscribe("submissions", (val) => {
      this.state.submissions = val || {};
      this._syncAnswerListeners(db, dbMod);
    });

    subscribe("finalSubmissions", (val) => {
      this.state.finalSubmissions = val || {};
      this._syncFinalThoughtListeners(db, dbMod);
    });

    // Subscribe to own answers immediately (rules allow reading own slot even before partner submits)
    this._syncAnswerListeners(db, dbMod);
    this._syncFinalThoughtListeners(db, dbMod);
  }

  _syncAnswerListeners(db, dbMod) {
    const base = `rooms/${this.session.roomCode}`;
    const mySlot = this.state.mySlot;
    const partnerSlot = this.state.partnerSlot;

    for (const ch of CHAPTERS) {
      for (const q of ch.questions) {
        const qid = q.id;
        const sub = this.state.submissions[qid] || {};
        const mySub = Boolean(sub[mySlot]?.submitted);
        const partnerSub = Boolean(sub[partnerSlot]?.submitted);
        const bothSub = mySub && partnerSub;

        // Subscribe to my own submitted answer so refresh recovers it cleanly
        if (mySub) {
          this._ensureAnswerSub(db, dbMod, base, qid, mySlot);
        }
        // STRICT PRIVACY: only subscribe to partner's answer once BOTH have submitted
        if (bothSub) {
          this._ensureAnswerSub(db, dbMod, base, qid, partnerSlot);
        }
      }
    }
  }

  _ensureAnswerSub(db, dbMod, base, qid, slot, attempt = 0) {
    const key = `${qid}:${slot}`;
    if (this.answerUnsubs.has(key)) return;
    this.answerUnsubs.add(key);

    const r = dbMod.ref(db, `${base}/answers/${qid}/${slot}`);
    const unsub = dbMod.onValue(
      r,
      (snap) => {
        if (this.disposed) return;
        const val = snap.val();
        if (val) {
          if (!this.state.answers[qid]) this.state.answers[qid] = {};
          this.state.answers[qid][slot] = val;
          this.emit();
        }
      },
      () => {
        // Allow retry if a momentary permission race occurred while submissions settled
        this.answerUnsubs.delete(key);
        if (!this.disposed && attempt < 4) {
          window.setTimeout(() => {
            if (!this.disposed) {
              this._ensureAnswerSub(db, dbMod, base, qid, slot, attempt + 1);
            }
          }, 450 * (attempt + 1));
        }
      }
    );
    this.unsubs.push(unsub);
  }

  _syncFinalThoughtListeners(db, dbMod) {
    const base = `rooms/${this.session.roomCode}`;
    const mySlot = this.state.mySlot;
    const partnerSlot = this.state.partnerSlot;
    const mySub = Boolean(this.state.finalSubmissions[mySlot]?.submitted);
    const partnerSub = Boolean(this.state.finalSubmissions[partnerSlot]?.submitted);

    if (mySub) {
      this._ensureFinalSub(db, dbMod, base, mySlot);
    }
    if (mySub && partnerSub) {
      this._ensureFinalSub(db, dbMod, base, partnerSlot);
    }
  }

  _ensureFinalSub(db, dbMod, base, slot, attempt = 0) {
    if (this.finalUnsubs.has(slot)) return;
    this.finalUnsubs.add(slot);

    const r = dbMod.ref(db, `${base}/finalThoughts/${slot}`);
    const unsub = dbMod.onValue(
      r,
      (snap) => {
        if (this.disposed) return;
        const val = snap.val();
        if (val) {
          this.state.finalThoughts[slot] = val;
          this.emit();
        }
      },
      () => {
        this.finalUnsubs.delete(slot);
        if (!this.disposed && attempt < 4) {
          window.setTimeout(() => {
            if (!this.disposed) {
              this._ensureFinalSub(db, dbMod, base, slot, attempt + 1);
            }
          }, 450 * (attempt + 1));
        }
      }
    );
    this.unsubs.push(unsub);
  }

  stop() {
    this.disposed = true;
    this.unsubs.forEach((fn) => {
      try { fn(); } catch {}
    });
    this.unsubs = [];
    this.answerUnsubs.clear();
    this.finalUnsubs.clear();
  }
}

export function getParticipantInfo(state, slot) {
  const uid = state.memberIndex?.[slot] || null;
  const member = uid ? state.members?.[uid] || null : null;
  const pres = uid ? state.presence?.[uid] || null : null;
  return {
    slot,
    uid,
    name: member?.name || (slot === "A" ? "Person A" : "Person B"),
    joined: Boolean(member),
    online: Boolean(pres?.online) && !member?.left,
    left: Boolean(member?.left),
    ready: Boolean(member?.ready)
  };
}

export function getMe(state) {
  return getParticipantInfo(state, state.mySlot);
}

export function getPartner(state) {
  return getParticipantInfo(state, state.partnerSlot);
}

export function hasBothSubmitted(state, qid) {
  const sub = state.submissions?.[qid];
  return Boolean(sub?.A?.submitted && sub?.B?.submitted);
}

export function hasBothAnswersLoaded(state, qid) {
  const ans = state.answers?.[qid];
  return Boolean(ans?.A && ans?.B);
}

export function hasBothFinalSubmitted(state) {
  return Boolean(
    state.finalSubmissions?.A?.submitted && state.finalSubmissions?.B?.submitted
  );
}
