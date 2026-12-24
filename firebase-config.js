/**
 * The In-Between — Firebase Configuration
 * ---------------------------------------------------------------------------
 * Replace the placeholder values below with your own Firebase project config.
 * You can find these values in:
 *   Firebase Console -> Project Settings -> General -> Your apps (Web app)
 *
 * IMPORTANT:
 * - Never commit real production secrets unrelated to Firebase Web Config.
 *   (Firebase Web API keys identify your project; actual access control is
 *    enforced by Firebase Anonymous Auth + database.rules.json.)
 * - Make sure you:
 *     1. Enable Anonymous Sign-In in Firebase Authentication.
 *     2. Create a Realtime Database (free Spark plan works great).
 *     3. Deploy database.rules.json to your Realtime Database Rules.
 * - Full step-by-step instructions are in README.md.
 */

export const firebaseConfig = {
  apiKey: "AIzaSyAaeWXfJIzXA0X-ieBLMS8kVAerrKoOK6I",
  authDomain: "weeeeeee-ff662.firebaseapp.com",
  databaseURL: "https://weeeeeee-ff662-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "weeeeeee-ff662",
  storageBucket: "weeeeeee-ff662.firebasestorage.app",
  messagingSenderId: "17936646910",
  appId: "1:17936646910:web:71d25fb42556ded445dbaf",
  measurementId: "G-ND190PDG1D"
};

/**
 * Application-level settings (safe to customize).
 */
export const APP_CONFIG = {
  // Room lifetime in hours before it expires (7 days by default)
  roomExpiryHours: 168,
  // Maximum character length for question answers
  maxAnswerLength: 1800,
  // Maximum character length for prediction notes
  maxPredictionLength: 600,
  // Maximum character length for participant display names
  maxNameLength: 28,
  // Minimum Firebase JS SDK version loaded from official CDN
  firebaseSdkVersion: "10.14.1"
};
