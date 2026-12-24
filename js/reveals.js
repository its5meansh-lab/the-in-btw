/**
 * Reveal View Renderer & Choreography
 * Handles the cinematic, restrained reveal of both participants' answers:
 *   1. Slightly dims ambient backdrop
 *   2. Fades in first answer card
 *   3. Fades in second answer card
 *   4. Displays quiet whisper message ("Two answers. One moment.")
 *
 * Tracks already-revealed questions so live reaction/continue updates
 * never re-trigger the animation or flicker.
 */

import { REACTIONS, getChapter, getQuestion, getNextPosition } from "./questions.js";
import { getParticipantInfo } from "./sync.js";
import { escapeHtml } from "./utils.js";
import { ambientAudio } from "./audio.js";

const revealedOnce = new Set();

export function resetRevealHistory() {
  revealedOnce.clear();
}

export function renderRevealMarkup(state) {
  const chIdx = state.progress?.chapterIndex ?? 0;
  const qIdx = state.progress?.questionIndex ?? 0;
  const ch = getChapter(chIdx);
  const q = getQuestion(chIdx, qIdx);
  if (!ch || !q) return "";

  const ansA = state.answers?.[q.id]?.A || { text: "", skipped: true };
  const ansB = state.answers?.[q.id]?.B || { text: "", skipped: true };
  const personA = getParticipantInfo(state, "A");
  const personB = getParticipantInfo(state, "B");
  const mySlot = state.mySlot;

  const revealKey = `${state.roomCode}:${q.id}`;
  const instant = revealedOnce.has(revealKey);

  const renderCard = (person, ans, slot, otherName) => {
    const isMine = slot === mySlot;
    const isSkipped = Boolean(ans?.skipped || !String(ans?.text || "").trim());
    const hasPrediction = Boolean(ans?.prediction && String(ans.prediction).trim());

    return `
      <article class="answer-card answer-card--${slot.toLowerCase()} ${instant ? "is-revealed" : ""}" data-reveal-card="${slot}">
        <header class="answer-card__author">
          <span class="answer-card__name">${escapeHtml(person.name)}</span>
          ${isMine ? `<span class="answer-card__you">You</span>` : ""}
        </header>
        ${
          isSkipped
            ? `<p class="answer-card__body answer-card__skipped">Chose to sit this one out for now.</p>`
            : `<p class="answer-card__body">${escapeHtml(ans.text)}</p>`
        }
        ${
          hasPrediction
            ? `
          <div class="answer-card__prediction">
            <div class="answer-card__prediction-label">Before reading, ${escapeHtml(person.name)} guessed ${escapeHtml(otherName)} might say</div>
            <p class="answer-card__prediction-text">"${escapeHtml(ans.prediction)}"</p>
          </div>`
            : ""
        }
      </article>
    `;
  };

  const next = getNextPosition(chIdx, qIdx);
  const ctaLabel = next.done
    ? "Finish Together"
    : next.chapterCompleted
      ? "Reflect on This Chapter"
      : "Continue";

  return `
    <section class="view view--wide" data-view-key="reveal:${q.id}">
      <div class="reveal-header enter-fade-up">
        <p class="eyebrow">Chapter ${escapeHtml(ch.number)} &middot; ${escapeHtml(ch.title)}</p>
        <h1 class="question-text">${escapeHtml(q.text)}</h1>
        <p class="reveal-whisper ${instant ? "is-shown" : ""}" id="reveal-whisper">
          ${escapeHtml(q.whisper || "Two answers. One moment.")}
        </p>
      </div>

      <div class="reveal-grid">
        ${renderCard(personA, ansA, "A", personB.name)}
        ${renderCard(personB, ansB, "B", personA.name)}
      </div>

      ${
        q.conversationPause
          ? `
        <div class="conversation-pause enter-fade-in stagger-3">
          Take a moment. This one might deserve a conversation.
        </div>`
          : ""
      }

      <div class="reactions-bar" id="reactions-bar" role="group" aria-label="Optional reactions">
        ${renderReactionButtonsMarkup(state, q.id)}
      </div>

      <div class="reveal-footer">
        <button type="button" class="btn btn--primary" id="continue-btn">
          ${escapeHtml(ctaLabel)}
        </button>
        <div class="sync-status" id="continue-status" aria-live="polite">
          ${escapeHtml(getContinueStatusText(state))}
        </div>
      </div>
    </section>
  `;
}

export function renderReactionButtonsMarkup(state, qid) {
  const map = state.reactions?.[qid] || {};
  const myUid = state.myUid;
  const partnerUid = state.memberIndex?.[state.partnerSlot];
  const partnerName = getParticipantInfo(state, state.partnerSlot).name;

  return REACTIONS.map((r) => {
    const isMine = map[myUid] === r.id;
    const isPartner = partnerUid && map[partnerUid] === r.id;
    return `
      <button
        type="button"
        class="reaction-pill ${isMine ? "is-mine" : ""}"
        data-reaction="${r.id}"
        aria-pressed="${isMine ? "true" : "false"}"
      >
        <span>${escapeHtml(r.label)}</span>
        ${isPartner ? `<span class="reaction-pill__badge">&middot; ${escapeHtml(partnerName)}</span>` : ""}
      </button>
    `;
  }).join("");
}

export function getContinueStatusText(state) {
  const ready = state.progress?.continueReady || {};
  const myUid = state.myUid;
  const partner = getParticipantInfo(state, state.partnerSlot);
  const meReady = Boolean(ready[myUid]);
  const partnerReady = Boolean(partner.uid && ready[partner.uid]);

  if (meReady && !partnerReady) {
    return `Waiting for ${partner.name} to finish reading...`;
  }
  if (!meReady && partnerReady) {
    return `${partner.name} is ready whenever you are.`;
  }
  if (partner.left) {
    return `${partner.name} has stepped away from the room.`;
  }
  return "Continue when you've both had a moment with this.";
}

export function runRevealChoreography(state) {
  const chIdx = state.progress?.chapterIndex ?? 0;
  const qIdx = state.progress?.questionIndex ?? 0;
  const q = getQuestion(chIdx, qIdx);
  if (!q) return;

  document.body.classList.add("is-revealing");

  const revealKey = `${state.roomCode}:${q.id}`;
  if (revealedOnce.has(revealKey)) return;
  revealedOnce.add(revealKey);

  const cardA = document.querySelector('[data-reveal-card="A"]');
  const cardB = document.querySelector('[data-reveal-card="B"]');
  const whisper = document.getElementById("reveal-whisper");

  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (prefersReduced) {
    cardA?.classList.add("is-revealed");
    cardB?.classList.add("is-revealed");
    whisper?.classList.add("is-shown");
    return;
  }

  ambientAudio.playChime("reveal");

  window.setTimeout(() => cardA?.classList.add("is-revealed"), 240);
  window.setTimeout(() => cardB?.classList.add("is-revealed"), 920);
  window.setTimeout(() => whisper?.classList.add("is-shown"), 1550);
}

export function clearRevealBackdrop() {
  document.body.classList.remove("is-revealing");
}
