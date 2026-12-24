/**
 * Firebase Modular SDK Loader & Configuration Validator
 * ---------------------------------------------------------------------------
 * Loads official Firebase ES modules (Auth + Realtime Database) only when
 * valid credentials are present in firebase-config.js.
 *
 * NEVER pretends Firebase is configured when placeholders are present.
 */

import { firebaseConfig, APP_CONFIG } from "../firebase-config.js";

let sdkCache = null;
let initPromise = null;

const PLACEHOLDER_MARKERS = [
  "YOUR_API_KEY",
  "YOUR_PROJECT_ID",
  "YOUR_MESSAGING_SENDER_ID",
  "YOUR_APP_ID"
];

export function isFirebaseConfigured() {
  if (!firebaseConfig || typeof firebaseConfig !== "object") return false;
  const required = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
  for (const key of required) {
    const val = firebaseConfig[key];
    if (!val || typeof val !== "string" || val.trim().length < 6) return false;
    if (PLACEHOLDER_MARKERS.some((marker) => val.includes(marker))) return false;
  }
  if (!/^https:\/\/.+firebase(io\.com|database\.app)\/?/i.test(firebaseConfig.databaseURL.trim())) {
    return false;
  }
  return true;
}

export function getConfigIssues() {
  const issues = [];
  if (!firebaseConfig || typeof firebaseConfig !== "object") {
    return ["firebase-config.js does not export a valid firebaseConfig object."];
  }
  const required = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
  required.forEach((k) => {
    const val = firebaseConfig[k];
    if (!val || PLACEHOLDER_MARKERS.some((m) => String(val).includes(m))) {
      issues.push(`Missing or placeholder value for "${k}"`);
    }
  });
  if (
    firebaseConfig.databaseURL &&
    !PLACEHOLDER_MARKERS.some((m) => String(firebaseConfig.databaseURL).includes(m)) &&
    !/^https:\/\/.+firebase(io\.com|database\.app)\/?/i.test(String(firebaseConfig.databaseURL))
  ) {
    issues.push('databaseURL should look like "https://your-project-default-rtdb.firebaseio.com" or "...firebasedatabase.app"');
  }
  return issues;
}

export async function initFirebase() {
  if (!isFirebaseConfigured()) {
    const err = new Error("Firebase is not configured yet. Please update firebase-config.js.");
    err.code = "app/not-configured";
    throw err;
  }

  if (initPromise) return initPromise;

  initPromise = (async () => {
    const v = APP_CONFIG.firebaseSdkVersion || "10.14.1";
    const base = `https://www.gstatic.com/firebasejs/${v}`;

    const [appMod, authMod, dbMod] = await Promise.all([
      import(`${base}/firebase-app.js`),
      import(`${base}/firebase-auth.js`),
      import(`${base}/firebase-database.js`)
    ]);

    const app = appMod.getApps().length
      ? appMod.getApp()
      : appMod.initializeApp(firebaseConfig);

    const auth = authMod.getAuth(app);
    const db = dbMod.getDatabase(app);

    sdkCache = {
      app,
      auth,
      db,
      authMod,
      dbMod
    };
    return sdkCache;
  })().catch((err) => {
    initPromise = null;
    throw err;
  });

  return initPromise;
}

export function getFirebase() {
  return sdkCache;
}

/**
 * Ensures the user has a persistent anonymous Firebase Auth identity.
 * Same device/browser keeps the same UID across refreshes for seamless recovery.
 */
export async function ensureAnonymousUser() {
  const { auth, authMod } = await initFirebase();

  if (auth.currentUser) {
    return auth.currentUser;
  }

  // Wait briefly for persisted session restoration before signing in anonymously
  const restored = await new Promise((resolve) => {
    let settled = false;
    const unsub = authMod.onAuthStateChanged(auth, (user) => {
      if (settled) return;
      settled = true;
      unsub();
      resolve(user || null);
    });
    window.setTimeout(() => {
      if (settled) return;
      settled = true;
      unsub();
      resolve(auth.currentUser || null);
    }, 2500);
  });

  if (restored) return restored;

  const cred = await authMod.signInAnonymously(auth);
  return cred.user;
}

/**
 * Maps Firebase errors to calm, human-friendly messages.
 */
export function friendlyFirebaseError(err) {
  const code = String(err?.code || err?.message || "");
  if (code.includes("app/not-configured")) {
    return "Firebase isn't configured yet. Add your project credentials to firebase-config.js to enable live rooms.";
  }
  if (code.includes("auth/operation-not-allowed")) {
    return "Anonymous sign-in isn't enabled in Firebase Authentication yet. Enable it in the Firebase Console.";
  }
  if (code.includes("auth/network-request-failed") || code.includes("offline")) {
    return "We couldn't reach the room right now. Please check your internet connection and try again.";
  }
  if (code.includes("PERMISSION_DENIED") || code.includes("permission-denied")) {
    return "Access to this room was declined. Double-check your room code and invite passcode — the room may also be full, closed, or expired.";
  }
  if (code.includes("auth/invalid-api-key")) {
    return "The Firebase API key in firebase-config.js appears to be invalid.";
  }
  return "Something interrupted the connection. Please try again in a moment.";
}
