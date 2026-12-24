/**
 * Synchronized Game Actions
 * Every state transition uses atomic multi-path updates or transactions
 * so simultaneous clicks from both devices never overwrite or desync each other.
 */

import { APP_CONFIG } from "../firebase-config.js";
import { initFirebase } from "./firebase.js";
import { getNextPosition } from "./questions.js";

/**
 * Transitions the room from lobby into Chapter 1, Question 1.
 * Either participant can start once both are connected.
 */
export async function startExperience(state) {
  const { db, dbMod } = await initFirebase();
  const roomCode = state.roomCode;
  const now = Date.now();

  const progressRef = dbMod.ref(db, `rooms/${roomCode}/progress`);
  await dbMod.runTransaction(progressRef, (curr) => {
    if (!curr || curr.phase === "lobby") {
      return {
        chapterIndex: 0,
        questionIndex: 0,
        phase: "answering",
        seq: ((curr && curr.seq) || 0) + 1,
        updatedAt: now
      };
    }
    return undefined; // Already started by the other device
  });

  await dbMod.update(dbMod.ref(db), {
    [`rooms/${roomCode}/meta/status`]: "playing",
    [`rooms/${roomCode}/meta/startedAt`]: now
  });
}

/**
 * Submits (or skips) a participant's private answer for the current question.
 * Writes /answers and /submissions atomically in a single update so rules
 * guarantee immutability and server-side secrecy before both submit.
 */
export async function submitAnswer(state, qid, { text = "", prediction = "", skipped = false }) {
  const { db, dbMod } = await initFirebase();
  const roomCode = state.roomCode;
  const slot = state.mySlot;
  const uid = state.myUid;
  const now = Date.now();

  const cleanText = skipped
    ? ""
    : String(text || "").trim().slice(0, APP_CONFIG.maxAnswerLength || 1800);
  const cleanPrediction = String(prediction || "")
    .trim()
    .slice(0, APP_CONFIG.maxPredictionLength || 600);

  if (!skipped && !cleanText) {
    throw Object.assign(new Error("Please write a short answer or choose Skip."), {
      code: "app/empty-answer"
    });
  }

  const answerPayload = {
    text: cleanText,
    skipped: Boolean(skipped),
    submittedAt: now,
    uid
  };
  if (cleanPrediction) {
    answerPayload.prediction = cleanPrediction;
  }

  const updates = {};
  updates[`rooms/${roomCode}/answers/${qid}/${slot}`] = answerPayload;
  updates[`rooms/${roomCode}/submissions/${qid}/${slot}`] = {
    submitted: true,
    skipped: Boolean(skipped),
    submittedAt: now
  };

  await dbMod.update(dbMod.ref(db), updates);

  // If partner had already submitted before this write, advance progress to 'reveal' safely
  const partnerSlot = state.partnerSlot;
  if (state.submissions?.[qid]?.[partnerSlot]?.submitted) {
    await transitionToReveal(roomCode, state.progress?.chapterIndex ?? 0, state.progress?.questionIndex ?? 0);
  }
}

/**
 * Moves progress into 'reveal' phase atomically when both answers exist.
 */
export async function transitionToReveal(roomCode, chapterIndex, questionIndex) {
  const { db, dbMod } = await initFirebase();
  const progressRef = dbMod.ref(db, `rooms/${roomCode}/progress`);
  await dbMod.runTransaction(progressRef, (curr) => {
    if (!curr) return undefined;
    if (
      curr.phase === "answering" &&
      curr.chapterIndex === chapterIndex &&
      curr.questionIndex === questionIndex
    ) {
      return {
        chapterIndex: curr.chapterIndex,
        questionIndex: curr.questionIndex,
        phase: "reveal",
        seq: (curr.seq || 0) + 1,
        updatedAt: Date.now()
      };
    }
    return undefined;
  });
}

/**
 * Sets or toggles a gentle reaction chip on a revealed question.
 */
export async function setReaction(state, qid, reactionId) {
  const { db, dbMod } = await initFirebase();
  const ref = dbMod.ref(db, `rooms/${state.roomCode}/reactions/${qid}/${state.myUid}`);
  const current = state.reactions?.[qid]?.[state.myUid];
  if (current === reactionId) {
    await dbMod.remove(ref);
  } else {
    await dbMod.set(ref, reactionId);
  }
}

/**
 * Saves a participant's end-of-chapter reflection ('similar' | 'different' | 'revealing').
 */
export async function setChapterReflection(state, chapterId, reflectionId) {
  const { db, dbMod } = await initFirebase();
  const ref = dbMod.ref(db, `rooms/${state.roomCode}/reflections/${chapterId}/${state.myUid}`);
  await dbMod.set(ref, reflectionId);
}

/**
 * Synchronized Continue:
 * Marks this participant ready to move on. Advances to the next question,
 * chapter reflection pause, or keepsake ONLY when both participants are ready.
 * Uses a transaction so simultaneous clicks never skip a question!
 */
export async function markContinueReady(state) {
  const { db, dbMod } = await initFirebase();
  const roomCode = state.roomCode;
  const uidA = state.memberIndex?.A;
  const uidB = state.memberIndex?.B;
  const myUid = state.myUid;

  const progressRef = dbMod.ref(db, `rooms/${roomCode}/progress`);
  let reachedKeepsake = false;

  await dbMod.runTransaction(progressRef, (curr) => {
    if (!curr) return undefined;
    if (curr.phase !== "reveal" && curr.phase !== "chapter_pause") return undefined;

    const ready = Object.assign({}, curr.continueReady || {});
    ready[myUid] = true;

    const bothReady = Boolean(uidA && uidB && ready[uidA] && ready[uidB]);
    if (!bothReady) {
      return {
        ...curr,
        continueReady: ready,
        updatedAt: Date.now()
      };
    }

    // Both ready -> advance deterministically
    const next = getNextPosition(curr.chapterIndex, curr.questionIndex);

    if (curr.phase === "reveal" && next.chapterCompleted && !next.done) {
      // End of a chapter -> thoughtful reflection pause
      return {
        chapterIndex: curr.chapterIndex,
        questionIndex: curr.questionIndex,
        phase: "chapter_pause",
        seq: (curr.seq || 0) + 1,
        updatedAt: Date.now()
      };
    }

    if (next.done) {
      reachedKeepsake = true;
      return {
        chapterIndex: 6,
        questionIndex: 1,
        phase: "keepsake",
        seq: (curr.seq || 0) + 1,
        updatedAt: Date.now()
      };
    }

    return {
      chapterIndex: next.chapterIndex,
      questionIndex: next.questionIndex,
      phase: "answering",
      seq: (curr.seq || 0) + 1,
      updatedAt: Date.now()
    };
  });

  if (reachedKeepsake) {
    await dbMod.update(dbMod.ref(db), {
      [`rooms/${roomCode}/meta/status`]: "keepsake",
      [`rooms/${roomCode}/meta/completedAt`]: Date.now()
    });
  }
}

/**
 * Submits (or skips) a participant's closing reflection for the keepsake.
 * Kept private until both participants submit their final thought.
 */
export async function submitFinalThought(state, { text = "", skipped = false }) {
  const { db, dbMod } = await initFirebase();
  const roomCode = state.roomCode;
  const slot = state.mySlot;
  const uid = state.myUid;
  const now = Date.now();

  const cleanText = skipped ? "" : String(text || "").trim().slice(0, 1200);
  if (!skipped && !cleanText) {
    throw Object.assign(new Error("Write a short note or choose to leave it blank."), {
      code: "app/empty-final"
    });
  }

  const updates = {};
  updates[`rooms/${roomCode}/finalThoughts/${slot}`] = {
    text: cleanText,
    skipped: Boolean(skipped),
    submittedAt: now,
    uid
  };
  updates[`rooms/${roomCode}/finalSubmissions/${slot}`] = {
    submitted: true,
    skipped: Boolean(skipped),
    submittedAt: now
  };

  await dbMod.update(dbMod.ref(db), updates);
}
