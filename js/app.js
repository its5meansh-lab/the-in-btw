/**
 * The In-Between — Application Controller
 * Two Perspectives. One Shared Story.
 */

import { APP_CONFIG } from "../firebase-config.js";
import { isFirebaseConfigured, getConfigIssues, friendlyFirebaseError } from "./firebase.js";
import {
  CHAPTERS,
  TOTAL_CHAPTERS,
  TOTAL_QUESTIONS,
  REFLECTIONS,
  getChapter,
  getQuestion,
  getOverallQuestionNumber
} from "./questions.js";
import {
  createRoom,
  joinRoom,
  reconnectRoom,
  attachPresence,
  leaveRoom,
  closeRoom
} from "./room.js";
import {
  RoomSync,
  getMe,
  getPartner,
  hasBothSubmitted,
  hasBothAnswersLoaded,
  hasBothFinalSubmitted
} from "./sync.js";
import {
  startExperience,
  submitAnswer,
  transitionToReveal,
  setReaction,
  setChapterReflection,
  markContinueReady,
  submitFinalThought
} from "./game.js";
import {
  renderRevealMarkup,
  renderReactionButtonsMarkup,
  getContinueStatusText,
  runRevealChoreography,
  clearRevealBackdrop,
  resetRevealHistory
} from "./reveals.js";
import {
  renderKeepsakeMarkup,
  downloadKeepsakeTxt,
  downloadKeepsakePdf,
  openSummaryCardModal
} from "./keepsake.js";
import {
  escapeHtml,
  buildInviteLink,
  parseInviteFromString,
  getInviteFromCurrentUrl,
  clearInviteParamsFromUrl,
  loadActiveSession,
  clearActiveSession,
  normalizeRoomCode,
  normalizeJoinKey,
  getInitials,
  copyToClipboard,
  showToast,
  openModal,
  initParticles
} from "./utils.js";
import { ambientAudio } from "./audio.js";

/* ---------- App State ---------- */

const appState = {
  screen: "landing", // landing | setup_required | create | join | room | expired
  prefill: { roomCode: "", joinKey: "", name: "" },
  roomSync: null,
  detachPresence: null,
  roomState: null,
  renderedViewKey: null,
  drafts: {}, // { [qid]: { text, prediction, predOpen } }
  finalDraft: "",
  seenInterludes: new Set(),
  activeInterlude: null, // chapterIndex or null
  interludeTimer: null,
  inFlight: false
};

const stageEl = document.getElementById("app-stage");
const presenceEl = document.getElementById("topbar-presence");
const presenceDotEl = document.getElementById("partner-presence-dot");
const presenceTextEl = document.getElementById("partner-presence-text");
const progressNavEl = document.getElementById("chapter-progress");
const progressSegmentsEl = document.getElementById("progress-segments");
const progressLabelEl = document.getElementById("progress-label");
const roomMenuBtn = document.getElementById("room-menu-btn");

/* ---------- Initialization ---------- */

function init() {
  initParticles();
  buildProgressSegments();
  wireGlobalChrome();

  // Check if URL contains an invitation link (?room=CODE#key=KEY)
  const invite = getInviteFromCurrentUrl();
  if (invite.roomCode) {
    appState.prefill.roomCode = invite.roomCode;
    appState.prefill.joinKey = invite.joinKey;
    clearInviteParamsFromUrl();

    if (!isFirebaseConfigured()) {
      setScreen("setup_required");
      return;
    }

    // If user is already a member of this exact room, reconnect seamlessly
    const saved = loadActiveSession();
    if (saved && saved.roomCode === invite.roomCode) {
      attemptAutoReconnect(saved.roomCode);
      return;
    }

    setScreen("join");
    return;
  }

  // Always show the cinematic opening first; if a saved room exists, offer one-tap return
  setScreen("landing");
}

function buildProgressSegments() {
  progressSegmentsEl.innerHTML = CHAPTERS.map(
    (ch) => `<div class="chapter-progress__seg" data-seg="${ch.id}"><div class="chapter-progress__fill"></div></div>`
  ).join("");
}

function wireGlobalChrome() {
  const brandLink = document.getElementById("brand-link");
  brandLink?.addEventListener("click", (e) => {
    e.preventDefault();
    if (appState.roomSync) {
      openRoomMenu();
    } else {
      setScreen("landing");
    }
  });

  const soundBtn = document.getElementById("sound-toggle");
  const iconOff = document.getElementById("sound-icon-off");
  const iconOn = document.getElementById("sound-icon-on");
  const label = document.getElementById("sound-label");

  soundBtn?.addEventListener("click", () => {
    const enabled = ambientAudio.toggle();
    soundBtn.classList.toggle("is-active", enabled);
    soundBtn.setAttribute("aria-pressed", String(enabled));
    iconOff.style.display = enabled ? "none" : "block";
    iconOn.style.display = enabled ? "block" : "none";
    label.textContent = enabled ? "Sound on" : "Sound off";
    showToast(enabled ? "Ambient sound enabled." : "Ambient sound muted.", 2000);
  });

  roomMenuBtn?.addEventListener("click", openRoomMenu);
}

/* ---------- Screen Routing ---------- */

function setScreen(screen) {
  appState.screen = screen;
  appState.renderedViewKey = null;
  clearRevealBackdrop();

  if (screen !== "room") {
    updateTopChrome(null);
  }

  switch (screen) {
    case "landing":
      renderLanding();
      break;
    case "setup_required":
      renderSetupRequired();
      break;
    case "create":
      renderCreateForm();
      break;
    case "join":
      renderJoinForm();
      break;
    case "expired":
      renderExpiredView();
      break;
    case "room":
      if (appState.roomState) renderRoomState(appState.roomState);
      break;
  }
}

/* ---------- 1. Cinematic Opening ---------- */

function renderLanding() {
  const saved = loadActiveSession();
  const hasSavedRoom = Boolean(saved && saved.roomCode && isFirebaseConfigured());

  stageEl.innerHTML = `
    <section class="view hero" data-view-key="landing">
      <svg class="hero__emblem enter-fade-in" viewBox="0 0 80 80" fill="none" aria-hidden="true">
        <circle cx="31" cy="40" r="21" stroke="#E9B9B5" stroke-width="1.35" stroke-opacity="0.88"/>
        <circle cx="49" cy="40" r="21" stroke="#B7A8D5" stroke-width="1.35" stroke-opacity="0.84"/>
        <circle cx="40" cy="40" r="2.6" fill="#F5F0EA"/>
      </svg>

      <h1 class="display-title enter-fade-up stagger-1">THE IN-BETWEEN</h1>

      <p class="hero__tagline enter-fade-up stagger-2">
        Two Perspectives<span>&middot;</span>One Shared Story
      </p>

      <div class="divider-line enter-fade-in stagger-2"></div>

      <p class="lead-quote enter-fade-up stagger-3">
        “Somewhere between what I remember, what you remember, and what neither of us has said out loud — there’s a story only the two of us can tell.”
      </p>

      <div class="hero__actions enter-fade-up stagger-4">
        <button type="button" class="btn btn--primary" id="landing-create-btn">Create a Room</button>
        <button type="button" class="btn btn--secondary" id="landing-join-btn">Join a Room</button>
      </div>

      ${
        hasSavedRoom
          ? `
        <div class="hero__meta enter-fade-in stagger-5">
          <button type="button" class="btn btn--ghost btn--small" id="resume-room-btn">
            Return to room ${escapeHtml(saved.roomCode)}
          </button>
        </div>`
          : `
        <p class="hero__meta enter-fade-in stagger-5">
          Private &middot; Two devices &middot; Seven chapters
        </p>`
      }
    </section>
  `;

  document.getElementById("landing-create-btn")?.addEventListener("click", () => {
    if (!isFirebaseConfigured()) {
      setScreen("setup_required");
      return;
    }
    setScreen("create");
  });

  document.getElementById("landing-join-btn")?.addEventListener("click", () => {
    if (!isFirebaseConfigured()) {
      setScreen("setup_required");
      return;
    }
    setScreen("join");
  });

  document.getElementById("resume-room-btn")?.addEventListener("click", () => {
    if (saved) attemptAutoReconnect(saved.roomCode);
  });
}

/* ---------- 2. Firebase Configuration Notice (Never Pretends It Works) ---------- */

function renderSetupRequired() {
  const issues = getConfigIssues();
  stageEl.innerHTML = `
    <section class="view view--narrow enter-fade-up" data-view-key="setup_required">
      <button type="button" class="back-link" id="setup-back-btn">&larr; Back</button>

      <div class="card">
        <div class="config-status-pill">Live sync not configured yet</div>
        <h1 class="section-title" style="font-size:1.95rem;">Connect Firebase to begin</h1>
        <p class="subtitle">
          The In-Between uses real two-device synchronization through Firebase Anonymous Auth and Realtime Database. We won't simulate a room when credentials are missing.
        </p>

        <div class="setup-steps">
          <ol>
            <li>Create a free Firebase project (Spark plan) in the Firebase Console.</li>
            <li>Enable <strong>Anonymous</strong> sign-in under <em>Authentication &rarr; Sign-in method</em>.</li>
            <li>Create a <strong>Realtime Database</strong> and paste the contents of <code>database.rules.json</code> into its Rules tab.</li>
            <li>Add your Web app config values into <code>firebase-config.js</code>, then refresh this page.</li>
          </ol>
        </div>

        ${
          issues.length
            ? `<p class="muted-note" style="font-size:0.8rem;margin-bottom:20px;">Detected: ${escapeHtml(issues[0])}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ""}</p>`
            : ""
        }

        <div class="form-actions" style="margin-top:10px;">
          <button type="button" class="btn btn--secondary btn--block" id="setup-retry-btn">I've updated firebase-config.js</button>
        </div>
      </div>
    </section>
  `;

  document.getElementById("setup-back-btn")?.addEventListener("click", () => setScreen("landing"));
  document.getElementById("setup-retry-btn")?.addEventListener("click", () => window.location.reload());
}

/* ---------- 3. Create Room Screen ---------- */

function renderCreateForm(errorMsg = "") {
  stageEl.innerHTML = `
    <section class="view view--narrow enter-fade-up" data-view-key="create">
      <button type="button" class="back-link" id="create-back-btn">&larr; Back</button>

      <div class="card">
        <p class="eyebrow">Step One</p>
        <h1 class="section-title" style="font-size:2rem;">Create a private room</h1>
        <p class="subtitle" style="margin-bottom:28px;">
          You'll receive a unique six-character room code and a private invitation link to share with the other person.
        </p>

        <form id="create-room-form" novalidate>
          <div class="field">
            <label class="field__label" for="create-name-input">
              <span>Your name or nickname</span>
              <span class="field__hint">How they'll see you</span>
            </label>
            <input
              id="create-name-input"
              class="input"
              type="text"
              maxlength="${APP_CONFIG.maxNameLength || 28}"
              autocomplete="given-name"
              placeholder="e.g. Maya"
              value="${escapeHtml(appState.prefill.name)}"
              required
            />
          </div>

          <div class="form-error" id="create-error" style="${errorMsg ? "" : "display:none;"}">${escapeHtml(errorMsg)}</div>

          <div class="form-actions">
            <span class="muted-note" style="font-size:0.8rem;">No account or email needed.</span>
            <button type="submit" class="btn btn--primary" id="create-submit-btn">Create Room</button>
          </div>
        </form>
      </div>
    </section>
  `;

  document.getElementById("create-back-btn")?.addEventListener("click", () => setScreen("landing"));
  const input = document.getElementById("create-name-input");
  const form = document.getElementById("create-room-form");
  const btn = document.getElementById("create-submit-btn");
  const errEl = document.getElementById("create-error");

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (appState.inFlight) return;
    const name = input.value.trim();
    appState.prefill.name = name;

    if (!name) {
      errEl.textContent = "Please enter your name or nickname.";
      errEl.style.display = "block";
      input.focus();
      return;
    }

    appState.inFlight = true;
    errEl.style.display = "none";
    btn.disabled = true;
    btn.innerHTML = `<span class="btn__spinner"></span> Creating...`;

    try {
      const session = await createRoom(name);
      await enterRoom(session);
    } catch (err) {
      errEl.textContent = err?.code === "app/invalid-name" ? err.message : friendlyFirebaseError(err);
      errEl.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Create Room";
    } finally {
      appState.inFlight = false;
    }
  });

  window.setTimeout(() => input?.focus(), 80);
}

/* ---------- 4. Join Room Screen ---------- */

function renderJoinForm(errorMsg = "") {
  const hasInviteKey = Boolean(appState.prefill.joinKey);

  stageEl.innerHTML = `
    <section class="view view--narrow enter-fade-up" data-view-key="join">
      <button type="button" class="back-link" id="join-back-btn">&larr; Back</button>

      <div class="card">
        <p class="eyebrow eyebrow--lavender">Joining Together</p>
        <h1 class="section-title" style="font-size:2rem;">Join a private room</h1>
        <p class="subtitle" style="margin-bottom:26px;">
          ${
            hasInviteKey
              ? "Your invitation link is ready. Just add your name to step inside."
              : "Paste the invitation link you received, or enter the room code and invite passcode."
          }
        </p>

        <form id="join-room-form" novalidate>
          <div class="field">
            <label class="field__label" for="join-code-input">
              <span>Room code</span>
              <span class="field__hint">Or paste full invite link</span>
            </label>
            <input
              id="join-code-input"
              class="input input--code"
              type="text"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              placeholder="ABC234"
              value="${escapeHtml(appState.prefill.roomCode)}"
              required
            />
          </div>

          <div class="field">
            <label class="field__label" for="join-key-input">
              <span>Invite passcode</span>
              <span class="field__hint">${hasInviteKey ? "Filled from invite link" : "Shown below the room code"}</span>
            </label>
            <input
              id="join-key-input"
              class="input"
              type="text"
              autocomplete="off"
              spellcheck="false"
              placeholder="Included automatically in invite links"
              value="${escapeHtml(appState.prefill.joinKey)}"
              required
            />
          </div>

          <div class="field">
            <label class="field__label" for="join-name-input">
              <span>Your name or nickname</span>
            </label>
            <input
              id="join-name-input"
              class="input"
              type="text"
              maxlength="${APP_CONFIG.maxNameLength || 28}"
              autocomplete="given-name"
              placeholder="e.g. Arjun"
              value="${escapeHtml(appState.prefill.name)}"
              required
            />
          </div>

          <div class="form-error" id="join-error" style="${errorMsg ? "" : "display:none;"}">${escapeHtml(errorMsg)}</div>

          <div class="form-actions">
            <span class="muted-note" style="font-size:0.8rem;">Private &middot; Two people max.</span>
            <button type="submit" class="btn btn--primary" id="join-submit-btn">Join Room</button>
          </div>
        </form>
      </div>
    </section>
  `;

  document.getElementById("join-back-btn")?.addEventListener("click", () => setScreen("landing"));

  const codeInput = document.getElementById("join-code-input");
  const keyInput = document.getElementById("join-key-input");
  const nameInput = document.getElementById("join-name-input");
  const form = document.getElementById("join-room-form");
  const btn = document.getElementById("join-submit-btn");
  const errEl = document.getElementById("join-error");

  // Auto-parse full invite link if pasted into the room code field
  codeInput?.addEventListener("paste", (e) => {
    const pasted = e.clipboardData?.getData("text") || "";
    if (pasted.includes("room=") || pasted.includes("http")) {
      e.preventDefault();
      const parsed = parseInviteFromString(pasted);
      if (parsed.roomCode) codeInput.value = parsed.roomCode;
      if (parsed.joinKey) keyInput.value = parsed.joinKey;
      appState.prefill.roomCode = codeInput.value;
      appState.prefill.joinKey = keyInput.value;
      nameInput?.focus();
    }
  });

  codeInput?.addEventListener("input", () => {
    if (!codeInput.value.includes("room=")) {
      codeInput.value = normalizeRoomCode(codeInput.value);
    }
  });

  form?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (appState.inFlight) return;

    const parsed = codeInput.value.includes("room=")
      ? parseInviteFromString(codeInput.value)
      : { roomCode: normalizeRoomCode(codeInput.value), joinKey: "" };

    const roomCode = parsed.roomCode;
    const joinKey = normalizeJoinKey(keyInput.value || parsed.joinKey);
    const name = nameInput.value.trim();

    appState.prefill = { roomCode, joinKey, name };
    errEl.style.display = "none";

    appState.inFlight = true;
    btn.disabled = true;
    btn.innerHTML = `<span class="btn__spinner"></span> Joining...`;

    try {
      const session = await joinRoom(roomCode, joinKey, name);
      await enterRoom(session);
    } catch (err) {
      const msg =
        err?.code && err.code.startsWith("app/")
          ? err.message
          : friendlyFirebaseError(err);
      errEl.textContent = msg;
      errEl.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Join Room";
    } finally {
      appState.inFlight = false;
    }
  });

  window.setTimeout(() => {
    if (appState.prefill.roomCode && appState.prefill.joinKey) nameInput?.focus();
    else codeInput?.focus();
  }, 80);
}

/* ---------- Reconnect Flow ---------- */

async function attemptAutoReconnect(roomCode) {
  stageEl.innerHTML = `
    <section class="view view--narrow" style="text-align:center;">
      <div class="waiting-pulse">
        <div class="waiting-pulse__ring"></div>
        <div class="waiting-pulse__ring"></div>
        <div class="waiting-pulse__dot"></div>
      </div>
      <p class="subtitle">Reconnecting to room ${escapeHtml(roomCode)}...</p>
    </section>
  `;

  try {
    const session = await reconnectRoom(roomCode);
    if (!session) {
      showToast("That room could not be restored. You can create or join a new one.");
      setScreen("landing");
      return;
    }
    await enterRoom(session);
  } catch (err) {
    if (err?.code === "app/room-expired") {
      clearActiveSession();
      setScreen("expired");
    } else {
      showToast(friendlyFirebaseError(err));
      setScreen("landing");
    }
  }
}

function renderExpiredView() {
  stageEl.innerHTML = `
    <section class="view view--narrow enter-fade-up" data-view-key="expired">
      <div class="card" style="text-align:center;">
        <p class="eyebrow">Room Unavailable</p>
        <h1 class="section-title">This space has closed</h1>
        <p class="subtitle" style="margin:14px auto 28px;max-width:380px;">
          This room has expired or is no longer active. You're welcome to open a fresh room whenever you're ready.
        </p>
        <button type="button" class="btn btn--primary" id="expired-home-btn">Return Home</button>
      </div>
    </section>
  `;
  document.getElementById("expired-home-btn")?.addEventListener("click", () => setScreen("landing"));
}

/* ---------- Enter & Teardown Room ---------- */

async function enterRoom(session) {
  teardownRoomListeners();
  resetRevealHistory();
  appState.drafts = {};
  appState.finalDraft = "";
  appState.seenInterludes.clear();
  appState.activeInterlude = null;

  appState.screen = "room";
  appState.roomSync = new RoomSync(
    session,
    (state) => {
      appState.roomState = state;
      if (appState.screen === "room") {
        renderRoomState(state);
      }
    },
    (err) => {
      const code = String(err?.code || err?.message || "");
      if (code.includes("PERMISSION_DENIED") || code.includes("permission-denied")) {
        showToast("Room access ended or the room has expired.");
        teardownRoomListeners();
        clearActiveSession();
        setScreen("expired");
      }
    }
  );

  appState.detachPresence = attachPresence(session.roomCode, session.uid, (online) => {
    appState.roomSync?.setLocalConnection(online);
  });

  await appState.roomSync.start();
}

function teardownRoomListeners() {
  if (appState.interludeTimer) {
    window.clearTimeout(appState.interludeTimer);
    appState.interludeTimer = null;
  }
  if (appState.detachPresence) {
    appState.detachPresence();
    appState.detachPresence = null;
  }
  if (appState.roomSync) {
    appState.roomSync.stop();
    appState.roomSync = null;
  }
  appState.roomState = null;
  clearRevealBackdrop();
}

/* ---------- Top Chrome & Progress Rail ---------- */

function updateTopChrome(state) {
  if (!state) {
    presenceEl.classList.remove("is-visible");
    progressNavEl.classList.remove("is-visible");
    roomMenuBtn.style.display = "none";
    return;
  }

  roomMenuBtn.style.display = "inline-flex";
  presenceEl.classList.add("is-visible");

  const partner = getPartner(state);
  presenceDotEl.className = "presence-dot";
  if (!state.connected) {
    presenceTextEl.textContent = "Reconnecting...";
  } else if (!partner.joined) {
    presenceTextEl.textContent = `Room ${state.roomCode}`;
  } else if (partner.left) {
    presenceTextEl.textContent = `${partner.name} left`;
  } else if (partner.online) {
    presenceDotEl.classList.add("is-partner-online");
    presenceTextEl.textContent = `${partner.name} here`;
  } else {
    presenceTextEl.textContent = `${partner.name} away`;
  }

  const phase = state.progress?.phase || "lobby";
  const showProgress =
    phase === "answering" || phase === "reveal" || phase === "chapter_pause";

  progressNavEl.classList.toggle("is-visible", showProgress);
  if (showProgress) {
    const chIdx = state.progress?.chapterIndex ?? 0;
    const qIdx = state.progress?.questionIndex ?? 0;
    const ch = getChapter(chIdx);
    const segs = progressSegmentsEl.querySelectorAll(".chapter-progress__fill");
    segs.forEach((fill, idx) => {
      let scale = 0;
      if (idx < chIdx) scale = 1;
      else if (idx === chIdx) {
        if (phase === "chapter_pause") scale = 1;
        else if (phase === "reveal") scale = (qIdx + 1) / (ch?.questions.length || 2);
        else scale = (qIdx + 0.5) / (ch?.questions.length || 2);
      }
      fill.style.transform = `scaleX(${scale})`;
    });
    progressLabelEl.textContent = `Chapter ${ch?.number || "01"} of 0${TOTAL_CHAPTERS}`;
  }
}

/* ---------- Main Room State Dispatcher ---------- */

function renderRoomState(state) {
  updateTopChrome(state);

  if (!state.hydrated.meta || !state.hydrated.members || !state.hydrated.progress) {
    if (appState.renderedViewKey !== "room-loading") {
      appState.renderedViewKey = "room-loading";
      stageEl.innerHTML = `
        <section class="view view--narrow" style="text-align:center;">
          <div class="waiting-pulse">
            <div class="waiting-pulse__ring"></div>
            <div class="waiting-pulse__ring"></div>
            <div class="waiting-pulse__dot"></div>
          </div>
          <p class="subtitle">Opening your room...</p>
        </section>
      `;
    }
    return;
  }

  // Expired check
  if (state.meta?.expiresAt && Date.now() > state.meta.expiresAt) {
    teardownRoomListeners();
    clearActiveSession();
    setScreen("expired");
    return;
  }

  const phase = state.progress?.phase || "lobby";
  const chIdx = state.progress?.chapterIndex ?? 0;
  const qIdx = state.progress?.questionIndex ?? 0;
  const q = getQuestion(chIdx, qIdx);

  // If both answers are submitted while still on 'answering', gently nudge progress to 'reveal'
  if (phase === "answering" && q && hasBothSubmitted(state, q.id)) {
    transitionToReveal(state.roomCode, chIdx, qIdx).catch(() => {});
  }

  if (phase !== "reveal") {
    clearRevealBackdrop();
  }

  if (phase === "lobby") {
    renderLobby(state);
    return;
  }

  if (phase === "keepsake") {
    renderKeepsake(state);
    return;
  }

  if (phase === "chapter_pause") {
    renderChapterPause(state, chIdx);
    return;
  }

  if (phase === "reveal" && q) {
    if (!hasBothAnswersLoaded(state, q.id)) {
      renderWaitingForRevealSync(state, q);
      return;
    }
    renderReveal(state, q);
    return;
  }

  if (phase === "answering" && q) {
    // Show subtle chapter title interlude on entering a new chapter's first question
    if (
      qIdx === 0 &&
      !appState.seenInterludes.has(chIdx) &&
      !state.submissions?.[q.id]?.[state.mySlot]?.submitted
    ) {
      renderChapterInterlude(state, chIdx);
      return;
    }
    renderQuestionOrWaiting(state, chIdx, qIdx, q);
  }
}

/* ---------- Helper: Connection / Partner Notices ---------- */

function buildStatusBannerHtml(state) {
  const partner = getPartner(state);
  if (!state.connected) {
    return `<div class="banner-notice"><span>Connection paused — trying to reconnect automatically. Your progress is safe.</span></div>`;
  }
  if (state.meta?.status === "closed") {
    return `<div class="banner-notice"><span>This room has been closed to new answers. You can still read or export your keepsake.</span></div>`;
  }
  if (partner.joined && partner.left) {
    return `<div class="banner-notice"><span>${escapeHtml(partner.name)} stepped out of the room. They can still rejoin using their device.</span><button type="button" class="btn btn--ghost btn--small" id="banner-keepsake-btn">View Keepsake</button></div>`;
  }
  return "";
}

function wireBannerButtons() {
  document.getElementById("banner-keepsake-btn")?.addEventListener("click", () => {
    if (!appState.roomState) return;
    // Let remaining user preview/export their keepsake safely locally
    appState.renderedViewKey = null;
    stageEl.innerHTML = renderKeepsakeMarkup(appState.roomState, appState.finalDraft);
    wireKeepsakeActions(appState.roomState);
  });
}

/* ---------- Lobby View ---------- */

function renderLobby(state) {
  const viewKey = "lobby";
  const me = getMe(state);
  const partner = getPartner(state);
  const personA = me.slot === "A" ? me : partner;
  const personB = me.slot === "B" ? me : partner;
  const inviteLink = state.joinKey ? buildInviteLink(state.roomCode, state.joinKey) : "";
  const bothJoined = personA.joined && personB.joined;

  if (appState.renderedViewKey === viewKey) {
    // Update dynamic slots in place without flicker
    const grid = document.getElementById("lobby-participants");
    if (grid) grid.innerHTML = renderParticipantTilesHtml(personA, personB, me.slot);
    const startBtn = document.getElementById("start-exp-btn");
    const statusText = document.getElementById("lobby-status-text");
    if (startBtn) startBtn.disabled = !bothJoined;
    if (statusText) {
      statusText.textContent = bothJoined
        ? "Both of you are here. Either of you can begin."
        : "Waiting for the second person to join...";
    }
    return;
  }

  appState.renderedViewKey = viewKey;
  stageEl.innerHTML = `
    <section class="view view--narrow enter-fade-up" data-view-key="lobby">
      ${buildStatusBannerHtml(state)}
      <div class="card">
        <p class="eyebrow" style="text-align:center;">Private Room Ready</p>
        <h1 class="section-title" style="text-align:center;font-size:2.05rem;">Waiting for two perspectives</h1>

        <div class="invite-box">
          <div class="invite-box__label">Room Code</div>
          <div class="invite-box__code">${escapeHtml(state.roomCode)}</div>
          ${
            state.joinKey
              ? `<div class="invite-box__passcode">Invite passcode: <code>${escapeHtml(state.joinKey)}</code></div>`
              : ""
          }
          <div class="invite-box__actions">
            ${
              inviteLink
                ? `
              <button type="button" class="btn btn--secondary btn--small" id="copy-link-btn">Copy Invite Link</button>
              <button type="button" class="btn btn--ghost btn--small" id="copy-code-btn">Copy Code</button>
              <button type="button" class="btn btn--ghost btn--small" id="share-invite-btn">Share</button>
            `
                : `<button type="button" class="btn btn--secondary btn--small" id="copy-code-btn">Copy Code</button>`
            }
          </div>
        </div>

        <div class="participants-grid" id="lobby-participants">
          ${renderParticipantTilesHtml(personA, personB, me.slot)}
        </div>

        <p class="muted-note" id="lobby-status-text" style="text-align:center;margin:18px 0 22px;">
          ${bothJoined ? "Both of you are here. Either of you can begin." : "Waiting for the second person to join..."}
        </p>

        <button type="button" class="btn btn--primary btn--block" id="start-exp-btn" ${bothJoined ? "" : "disabled"}>
          Begin Together
        </button>

        <div class="room-meta-footer">
          <button type="button" id="lobby-leave-btn">Leave room</button>
        </div>
      </div>
    </section>
  `;

  wireBannerButtons();

  document.getElementById("copy-link-btn")?.addEventListener("click", async () => {
    const ok = await copyToClipboard(inviteLink);
    showToast(ok ? "Invitation link copied." : "Couldn't copy link automatically.");
  });

  document.getElementById("copy-code-btn")?.addEventListener("click", async () => {
    const text = state.joinKey
      ? `Room code: ${state.roomCode}\nInvite passcode: ${state.joinKey}`
      : state.roomCode;
    const ok = await copyToClipboard(text);
    showToast(ok ? "Room details copied." : "Couldn't copy code automatically.");
  });

  document.getElementById("share-invite-btn")?.addEventListener("click", async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: "The In-Between",
          text: "Join me in a private room for The In-Between — two perspectives, one shared story.",
          url: inviteLink
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    const ok = await copyToClipboard(inviteLink);
    showToast(ok ? "Invitation link copied." : "Share link manually from the room box.");
  });

  document.getElementById("start-exp-btn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!appState.roomState || btn.disabled) return;
    btn.disabled = true;
    btn.innerHTML = `<span class="btn__spinner"></span> Starting...`;
    try {
      await startExperience(appState.roomState);
    } catch (err) {
      showToast(friendlyFirebaseError(err));
      btn.disabled = false;
      btn.textContent = "Begin Together";
    }
  });

  document.getElementById("lobby-leave-btn")?.addEventListener("click", confirmLeaveRoom);
}

function renderParticipantTilesHtml(personA, personB, mySlot) {
  const tile = (p, label) => {
    if (!p.joined) {
      return `
        <div class="participant-tile is-empty">
          <div class="participant-tile__avatar">?</div>
          <p class="participant-tile__name" style="color:var(--text-muted);">${label}</p>
          <div class="participant-tile__status">Awaiting invitation</div>
        </div>
      `;
    }
    const isMe = p.slot === mySlot;
    return `
      <div class="participant-tile is-connected">
        <div class="participant-tile__avatar">${escapeHtml(getInitials(p.name))}</div>
        <p class="participant-tile__name">${escapeHtml(p.name)}</p>
        <div class="participant-tile__status">
          <span class="presence-dot ${p.online ? (isMe ? "is-online" : "is-partner-online") : ""}"></span>
          <span>${isMe ? "You" : p.online ? "Connected" : "Away"}</span>
        </div>
      </div>
    `;
  };
  return `${tile(personA, "Person A")}${tile(personB, "Person B")}`;
}

/* ---------- Chapter Title Interlude ---------- */

function renderChapterInterlude(state, chIdx) {
  const viewKey = `interlude:${chIdx}`;
  if (appState.renderedViewKey === viewKey) return;
  appState.renderedViewKey = viewKey;
  appState.activeInterlude = chIdx;

  const ch = getChapter(chIdx);
  if (!ch) return;

  stageEl.innerHTML = `
    <section class="view view--narrow chapter-interlude enter-fade-in" data-view-key="${viewKey}">
      <p class="chapter-interlude__roman enter-fade-up">${escapeHtml(ch.roman)}</p>
      <h1 class="chapter-interlude__title enter-fade-up stagger-1">${escapeHtml(ch.title)}</h1>
      <p class="chapter-interlude__theme enter-fade-up stagger-2">${escapeHtml(ch.theme)}</p>
      <div class="divider-line enter-fade-in stagger-3"></div>
      <button type="button" class="btn btn--ghost btn--small enter-fade-in stagger-4" id="interlude-skip-btn">
        Enter chapter &rarr;
      </button>
    </section>
  `;

  const advance = () => {
    if (appState.interludeTimer) {
      window.clearTimeout(appState.interludeTimer);
      appState.interludeTimer = null;
    }
    appState.seenInterludes.add(chIdx);
    appState.activeInterlude = null;
    if (appState.roomState) renderRoomState(appState.roomState);
  };

  document.getElementById("interlude-skip-btn")?.addEventListener("click", advance);
  appState.interludeTimer = window.setTimeout(advance, 2400);
}

/* ---------- Question Answering & Waiting ---------- */

function renderQuestionOrWaiting(state, chIdx, qIdx, q) {
  const ch = getChapter(chIdx);
  const mySlot = state.mySlot;
  const partner = getPartner(state);
  const mySub = Boolean(state.submissions?.[q.id]?.[mySlot]?.submitted);
  const partnerSub = Boolean(state.submissions?.[q.id]?.[state.partnerSlot]?.submitted);
  const overallNum = getOverallQuestionNumber(chIdx, qIdx);

  if (mySub) {
    renderWaitingView(state, ch, q, overallNum, partner, partnerSub);
    return;
  }

  const viewKey = `question:${q.id}`;
  if (appState.renderedViewKey === viewKey) {
    // Update subtle partner-submitted indicator without touching textarea focus!
    const cue = document.getElementById("partner-sub-cue");
    if (cue) {
      cue.textContent = partnerSub
        ? `${partner.name} has already locked their answer — it stays hidden until you submit.`
        : "Your answer stays private until you've both submitted.";
    }
    return;
  }

  appState.renderedViewKey = viewKey;
  if (!appState.drafts[q.id]) {
    appState.drafts[q.id] = { text: "", prediction: "", predOpen: false };
  }
  const draft = appState.drafts[q.id];
  const maxLen = APP_CONFIG.maxAnswerLength || 1800;

  stageEl.innerHTML = `
    <section class="view enter-fade-up" data-view-key="${viewKey}">
      ${buildStatusBannerHtml(state)}
      <div class="card">
        <div class="chapter-badge">
          <div class="chapter-badge__meta">
            <span class="chapter-badge__num">Chapter ${escapeHtml(ch.number)}</span>
            <span class="chapter-badge__title">${escapeHtml(ch.title)}</span>
          </div>
          <span class="chapter-badge__count">${overallNum} of ${TOTAL_QUESTIONS}</span>
        </div>

        <h1 class="question-text">${escapeHtml(q.text)}</h1>

        <div class="field" style="margin-top:26px;margin-bottom:8px;">
          <textarea
            id="answer-textarea"
            class="textarea"
            maxlength="${maxLen}"
            placeholder="${escapeHtml(q.placeholder || "Write honestly...")}"
            aria-label="Your answer"
          >${escapeHtml(draft.text)}</textarea>
          <div class="char-counter"><span id="answer-char-count">${draft.text.length}</span> / ${maxLen}</div>
        </div>

        ${
          q.predictionPrompt
            ? `
          <div class="prediction-toggle ${draft.predOpen ? "is-open" : ""}" id="prediction-box">
            <button type="button" class="prediction-toggle__head" id="prediction-toggle-btn" aria-expanded="${draft.predOpen ? "true" : "false"}">
              <span>The little prediction &middot; Optional</span>
              <span id="prediction-toggle-icon">${draft.predOpen ? "&minus;" : "+"}</span>
            </button>
            <div class="prediction-toggle__body">
              <p class="muted-note" style="font-size:0.82rem;margin-bottom:10px;">${escapeHtml(q.predictionPrompt)}</p>
              <textarea
                id="prediction-textarea"
                class="textarea textarea--compact"
                maxlength="${APP_CONFIG.maxPredictionLength || 600}"
                placeholder="Take a quiet guess before reading theirs..."
              >${escapeHtml(draft.prediction)}</textarea>
            </div>
          </div>`
            : ""
        }

        <div class="privacy-cue">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
          </svg>
          <span id="partner-sub-cue">
            ${
              partnerSub
                ? `${escapeHtml(partner.name)} has already locked their answer — it stays hidden until you submit.`
                : "Your answer stays private until you've both submitted."
            }
          </span>
        </div>

        <div class="form-error" id="answer-error" style="display:none;"></div>

        <div class="form-actions">
          <button type="button" class="btn btn--ghost" id="skip-answer-btn">Skip for now</button>
          <button type="button" class="btn btn--primary" id="submit-answer-btn">Lock My Answer</button>
        </div>
      </div>
    </section>
  `;

  wireBannerButtons();

  const textarea = document.getElementById("answer-textarea");
  const counter = document.getElementById("answer-char-count");
  const predBox = document.getElementById("prediction-box");
  const predBtn = document.getElementById("prediction-toggle-btn");
  const predIcon = document.getElementById("prediction-toggle-icon");
  const predInput = document.getElementById("prediction-textarea");
  const errEl = document.getElementById("answer-error");
  const submitBtn = document.getElementById("submit-answer-btn");
  const skipBtn = document.getElementById("skip-answer-btn");

  textarea?.addEventListener("input", () => {
    draft.text = textarea.value;
    if (counter) counter.textContent = String(textarea.value.length);
    if (errEl) errEl.style.display = "none";
  });

  predBtn?.addEventListener("click", () => {
    draft.predOpen = !draft.predOpen;
    predBox?.classList.toggle("is-open", draft.predOpen);
    predBtn.setAttribute("aria-expanded", String(draft.predOpen));
    if (predIcon) predIcon.textContent = draft.predOpen ? "−" : "+";
    if (draft.predOpen) predInput?.focus();
  });

  predInput?.addEventListener("input", () => {
    draft.prediction = predInput.value;
  });

  const handleSend = async (skipped) => {
    if (appState.inFlight || !appState.roomState) return;
    errEl.style.display = "none";

    if (!skipped && !draft.text.trim()) {
      errEl.textContent = "Write a few words first, or tap “Skip for now” without any pressure.";
      errEl.style.display = "block";
      textarea?.focus();
      return;
    }

    appState.inFlight = true;
    submitBtn.disabled = true;
    skipBtn.disabled = true;
    const origLabel = submitBtn.textContent;
    if (!skipped) submitBtn.innerHTML = `<span class="btn__spinner"></span> Locking...`;

    try {
      await submitAnswer(appState.roomState, q.id, {
        text: draft.text,
        prediction: draft.prediction,
        skipped
      });
      ambientAudio.playChime("submit");
    } catch (err) {
      errEl.textContent = err?.code === "app/empty-answer" ? err.message : friendlyFirebaseError(err);
      errEl.style.display = "block";
      submitBtn.disabled = false;
      skipBtn.disabled = false;
      submitBtn.textContent = origLabel;
    } finally {
      appState.inFlight = false;
    }
  };

  submitBtn?.addEventListener("click", () => handleSend(false));
  skipBtn?.addEventListener("click", () => handleSend(true));
}

function renderWaitingView(state, ch, q, overallNum, partner, partnerSub) {
  const viewKey = `waiting:${q.id}`;
  if (appState.renderedViewKey === viewKey) {
    const status = document.getElementById("waiting-status-note");
    if (status) {
      status.textContent = partnerSub
        ? "Both answers are locked. Revealing together..."
        : partner.left
          ? `${partner.name} has stepped away. You'll both reveal once they return and submit.`
          : `Neither of you can read the other's answer until both are locked.`;
    }
    return;
  }

  appState.renderedViewKey = viewKey;
  const myAns = state.answers?.[q.id]?.[state.mySlot];
  const previewText = myAns
    ? myAns.skipped
      ? "You chose to skip this question for now."
      : myAns.text
    : "Your answer is safely locked.";

  stageEl.innerHTML = `
    <section class="view view--narrow enter-fade-up" data-view-key="${viewKey}">
      ${buildStatusBannerHtml(state)}
      <div class="card">
        <div class="chapter-badge">
          <div class="chapter-badge__meta">
            <span class="chapter-badge__num">Chapter ${escapeHtml(ch.number)}</span>
            <span class="chapter-badge__title">${escapeHtml(ch.title)}</span>
          </div>
          <span class="chapter-badge__count">${overallNum} of ${TOTAL_QUESTIONS}</span>
        </div>

        <div class="waiting-panel">
          <div class="waiting-pulse">
            <div class="waiting-pulse__ring"></div>
            <div class="waiting-pulse__ring"></div>
            <div class="waiting-pulse__dot"></div>
          </div>
          <p class="waiting-panel__quote">
            Waiting for ${escapeHtml(partner.name)}...
          </p>
          <p class="muted-note" id="waiting-status-note">
            ${
              partnerSub
                ? "Both answers are locked. Revealing together..."
                : "Neither of you can read the other's answer until both are locked."
            }
          </p>
        </div>

        <div class="my-locked-preview">
          <div class="my-locked-preview__label">Your locked perspective</div>
          <p class="my-locked-preview__text">${escapeHtml(previewText)}</p>
        </div>
      </div>
    </section>
  `;
  wireBannerButtons();
}

function renderWaitingForRevealSync(state, q) {
  const viewKey = `reveal-sync:${q.id}`;
  if (appState.renderedViewKey === viewKey) return;
  appState.renderedViewKey = viewKey;
  stageEl.innerHTML = `
    <section class="view view--narrow" style="text-align:center;">
      <div class="waiting-pulse">
        <div class="waiting-pulse__ring"></div>
        <div class="waiting-pulse__ring"></div>
        <div class="waiting-pulse__dot"></div>
      </div>
      <p class="waiting-panel__quote" style="font-family:var(--font-serif);font-style:italic;font-size:1.25rem;">
        Bringing both perspectives together...
      </p>
    </section>
  `;
}

/* ---------- Reveal View ---------- */

function renderReveal(state, q) {
  const viewKey = `reveal:${q.id}`;
  if (appState.renderedViewKey === viewKey) {
    // Update live reactions & synchronized continue status cleanly without resetting animation
    const reactionsBar = document.getElementById("reactions-bar");
    if (reactionsBar) {
      reactionsBar.innerHTML = renderReactionButtonsMarkup(state, q.id);
      wireReactionButtons(q.id);
    }
    const status = document.getElementById("continue-status");
    if (status) status.textContent = getContinueStatusText(state);
    const continueBtn = document.getElementById("continue-btn");
    if (continueBtn) {
      const meReady = Boolean(state.progress?.continueReady?.[state.myUid]);
      continueBtn.disabled = meReady;
      if (meReady) continueBtn.textContent = "Waiting...";
    }
    return;
  }

  appState.renderedViewKey = viewKey;
  stageEl.innerHTML = renderRevealMarkup(state);
  runRevealChoreography(state);
  wireReactionButtons(q.id);

  const continueBtn = document.getElementById("continue-btn");
  const meReady = Boolean(state.progress?.continueReady?.[state.myUid]);
  if (meReady && continueBtn) {
    continueBtn.disabled = true;
    continueBtn.textContent = "Waiting...";
  }

  continueBtn?.addEventListener("click", async () => {
    if (!appState.roomState || continueBtn.disabled) return;
    continueBtn.disabled = true;
    try {
      await markContinueReady(appState.roomState);
    } catch (err) {
      showToast(friendlyFirebaseError(err));
      continueBtn.disabled = false;
    }
  });
}

function wireReactionButtons(qid) {
  document.querySelectorAll("[data-reaction]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!appState.roomState) return;
      const reactionId = btn.getAttribute("data-reaction");
      try {
        await setReaction(appState.roomState, qid, reactionId);
      } catch (err) {
        showToast(friendlyFirebaseError(err));
      }
    });
  });
}

/* ---------- End-of-Chapter Pause ("The Unexpected Similarity") ---------- */

function renderChapterPause(state, chIdx) {
  const ch = getChapter(chIdx);
  const nextCh = getChapter(chIdx + 1);
  if (!ch || !nextCh) return;

  const viewKey = `chapter_pause:${ch.id}`;
  if (appState.renderedViewKey === viewKey) {
    const grid = document.getElementById("reflection-grid");
    if (grid) {
      grid.innerHTML = renderReflectionCardsHtml(state, ch.id);
      wireReflectionCards(ch.id);
    }
    const status = document.getElementById("pause-status");
    if (status) status.textContent = getContinueStatusText(state);
    const btn = document.getElementById("pause-continue-btn");
    const meReady = Boolean(state.progress?.continueReady?.[state.myUid]);
    if (btn) {
      btn.disabled = meReady;
      if (meReady) btn.textContent = "Waiting...";
    }
    return;
  }

  appState.renderedViewKey = viewKey;
  const meReady = Boolean(state.progress?.continueReady?.[state.myUid]);

  stageEl.innerHTML = `
    <section class="view enter-fade-up" data-view-key="${viewKey}">
      <div class="card" style="text-align:center;">
        <p class="eyebrow">End of Chapter ${escapeHtml(ch.number)} &middot; ${escapeHtml(ch.title)}</p>
        <h1 class="section-title" style="font-size:clamp(1.65rem,4vw,2.25rem);">How did those answers feel together?</h1>
        <p class="subtitle" style="max-width:480px;margin:10px auto 0;">
          Optional — tap whichever resonates most before stepping into the next chapter.
        </p>

        <div class="reflection-options" id="reflection-grid">
          ${renderReflectionCardsHtml(state, ch.id)}
        </div>

        <div class="reveal-footer" style="margin-top:20px;">
          <button type="button" class="btn btn--primary" id="pause-continue-btn" ${meReady ? "disabled" : ""}>
            ${meReady ? "Waiting..." : `Continue to Chapter ${escapeHtml(nextCh.number)}`}
          </button>
          <div class="sync-status" id="pause-status">${escapeHtml(getContinueStatusText(state))}</div>
        </div>
      </div>
    </section>
  `;

  wireReflectionCards(ch.id);

  document.getElementById("pause-continue-btn")?.addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    if (!appState.roomState || btn.disabled) return;
    btn.disabled = true;
    try {
      await markContinueReady(appState.roomState);
    } catch (err) {
      showToast(friendlyFirebaseError(err));
      btn.disabled = false;
    }
  });
}

function renderReflectionCardsHtml(state, chapterId) {
  const map = state.reflections?.[chapterId] || {};
  const myUid = state.myUid;
  const partner = getPartner(state);

  return REFLECTIONS.map((ref) => {
    const mine = map[myUid] === ref.id;
    const theirs = partner.uid && map[partner.uid] === ref.id;
    const whoText =
      mine && theirs
        ? `Both of you`
        : mine
          ? `You`
          : theirs
            ? partner.name
            : "";

    return `
      <button type="button" class="reflection-card ${mine ? "is-selected" : ""}" data-reflection="${ref.id}">
        <p class="reflection-card__title">${escapeHtml(ref.title)}</p>
        <p class="reflection-card__sub">${escapeHtml(ref.sub)}</p>
        <div class="reflection-card__who">${escapeHtml(whoText)}</div>
      </button>
    `;
  }).join("");
}

function wireReflectionCards(chapterId) {
  document.querySelectorAll("[data-reflection]").forEach((card) => {
    card.addEventListener("click", async () => {
      if (!appState.roomState) return;
      try {
        await setChapterReflection(appState.roomState, chapterId, card.getAttribute("data-reflection"));
      } catch (err) {
        showToast(friendlyFirebaseError(err));
      }
    });
  });
}

/* ---------- Keepsake View ---------- */

function renderKeepsake(state) {
  const bothFinal = hasBothFinalSubmitted(state);
  const myFinalSub = Boolean(state.finalSubmissions?.[state.mySlot]?.submitted);
  const key = `keepsake:${myFinalSub ? 1 : 0}:${bothFinal ? 1 : 0}`;

  if (appState.renderedViewKey === key) return;

  // Keep user's draft if typing when partner submits their final note
  const existingInput = document.getElementById("final-thought-input");
  if (existingInput) appState.finalDraft = existingInput.value;

  appState.renderedViewKey = key;
  stageEl.innerHTML = renderKeepsakeMarkup(state, appState.finalDraft);
  wireKeepsakeActions(state);
}

function wireKeepsakeActions(state) {
  const input = document.getElementById("final-thought-input");
  const errEl = document.getElementById("final-thought-error");
  const submitBtn = document.getElementById("submit-final-btn");
  const skipBtn = document.getElementById("skip-final-btn");

  input?.addEventListener("input", () => {
    appState.finalDraft = input.value;
    if (errEl) errEl.style.display = "none";
  });

  const sendFinal = async (skipped) => {
    if (appState.inFlight || !appState.roomState) return;
    if (!skipped && !appState.finalDraft.trim()) {
      errEl.textContent = "Write a brief note or choose “Leave blank”.";
      errEl.style.display = "block";
      input?.focus();
      return;
    }
    appState.inFlight = true;
    submitBtn.disabled = true;
    skipBtn.disabled = true;
    try {
      await submitFinalThought(appState.roomState, {
        text: appState.finalDraft,
        skipped
      });
      ambientAudio.playChime("complete");
    } catch (err) {
      errEl.textContent = friendlyFirebaseError(err);
      errEl.style.display = "block";
      submitBtn.disabled = false;
      skipBtn.disabled = false;
    } finally {
      appState.inFlight = false;
    }
  };

  submitBtn?.addEventListener("click", () => sendFinal(false));
  skipBtn?.addEventListener("click", () => sendFinal(true));

  document.getElementById("download-pdf-btn")?.addEventListener("click", () => {
    downloadKeepsakePdf(appState.roomState || state);
  });

  document.getElementById("download-txt-btn")?.addEventListener("click", () => {
    downloadKeepsakeTxt(appState.roomState || state);
  });

  document.getElementById("share-card-btn")?.addEventListener("click", () => {
    openSummaryCardModal(appState.roomState || state);
  });

  document.getElementById("keepsake-home-btn")?.addEventListener("click", () => {
    teardownRoomListeners();
    setScreen("landing");
  });
}

/* ---------- Room Menu & Leave/Close Actions ---------- */

function openRoomMenu() {
  const state = appState.roomState;
  if (!state) return;

  const inviteLink = state.joinKey ? buildInviteLink(state.roomCode, state.joinKey) : "";

  openModal({
    title: `Room ${state.roomCode}`,
    body: "Your conversation is private to this two-person room. Leaving keeps your partner's copy intact.",
    actions: [
      ...(inviteLink
        ? [
            {
              label: "Copy Invite Link",
              className: "btn--secondary",
              onClick: async (close) => {
                const ok = await copyToClipboard(inviteLink);
                showToast(ok ? "Invite link copied." : "Couldn't copy link.");
                close();
              }
            }
          ]
        : []),
      {
        label: "Export TXT",
        className: "btn--secondary",
        onClick: (close) => {
          downloadKeepsakeTxt(state);
          close();
        }
      },
      {
        label: "Leave Room",
        className: "btn--ghost",
        onClick: (close) => {
          close();
          confirmLeaveRoom();
        }
      },
      {
        label: "Close Room",
        className: "btn--ghost",
        onClick: (close) => {
          close();
          confirmCloseRoom();
        }
      },
      {
        label: "Done",
        className: "btn--primary"
      }
    ]
  });
}

function confirmLeaveRoom() {
  const state = appState.roomState;
  if (!state) {
    setScreen("landing");
    return;
  }

  openModal({
    title: "Leave this room?",
    body: "You can return anytime from this device while the room is still active. The other person will keep access to answers already revealed.",
    actions: [
      { label: "Stay", className: "btn--secondary" },
      {
        label: "Leave Room",
        className: "btn--primary",
        onClick: async (close) => {
          close();
          const { roomCode, myUid } = state;
          teardownRoomListeners();
          await leaveRoom(roomCode, myUid);
          showToast("You left the room.");
          setScreen("landing");
        }
      }
    ]
  });
}

function confirmCloseRoom() {
  const state = appState.roomState;
  if (!state) return;

  openModal({
    title: "Close room permanently?",
    body: "No new answers can be submitted once closed. Both of you can still download the keepsake before leaving.",
    actions: [
      { label: "Cancel", className: "btn--secondary" },
      {
        label: "Close Room",
        className: "btn--primary",
        onClick: async (close) => {
          close();
          try {
            await closeRoom(state.roomCode, state.myUid);
            showToast("Room closed to new answers.");
          } catch (err) {
            showToast(friendlyFirebaseError(err));
          }
        }
      }
    ]
  });
}

/* ---------- Boot ---------- */

document.addEventListener("DOMContentLoaded", init);
