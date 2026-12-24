/**
 * Utility helpers: security-safe escaping, room codes, invite links,
 * session storage, clipboard, subtle particle canvas, toasts, and modals.
 */

const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0, O, 1, I
const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";
const SESSION_KEY = "the_in_between_session_v1";

export function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function secureRandomChars(alphabet, length) {
  const out = [];
  const arr = new Uint32Array(length);
  if (window.crypto && window.crypto.getRandomValues) {
    window.crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < length; i++) {
      arr[i] = Math.floor(Math.random() * 0xffffffff);
    }
  }
  for (let i = 0; i < length; i++) {
    out.push(alphabet[arr[i] % alphabet.length]);
  }
  return out.join("");
}

export function generateRoomCode() {
  return secureRandomChars(ROOM_ALPHABET, 6);
}

export function generateJoinKey() {
  return secureRandomChars(KEY_ALPHABET, 16);
}

export function normalizeRoomCode(input) {
  return String(input || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
}

export function normalizeJoinKey(input) {
  return String(input || "")
    .replace(/[^A-Za-z0-9]/g, "")
    .slice(0, 32);
}

export function isValidRoomCode(code) {
  return /^[A-HJ-NP-Z2-9]{6}$/.test(code);
}

export function isValidJoinKey(key) {
  return /^[A-Za-z0-9]{12,32}$/.test(key);
}

/**
 * Builds an invitation URL that places the secret key in the #fragment
 * so browsers do not send it in HTTP requests or Referer headers.
 */
export function buildInviteLink(roomCode, joinKey) {
  const url = new URL(window.location.href);
  url.search = `?room=${encodeURIComponent(roomCode)}`;
  url.hash = `key=${encodeURIComponent(joinKey)}`;
  return url.toString();
}

/**
 * Parses room code + joinKey from current URL or a pasted invite link.
 */
export function parseInviteFromString(raw) {
  if (!raw) return { roomCode: "", joinKey: "" };
  const trimmed = String(raw).trim();
  try {
    const parsed = new URL(trimmed, window.location.origin);
    const roomCode = normalizeRoomCode(parsed.searchParams.get("room") || "");
    const hashParams = new URLSearchParams((parsed.hash || "").replace(/^#/, ""));
    const joinKey = normalizeJoinKey(hashParams.get("key") || "");
    if (roomCode || joinKey) {
      return { roomCode, joinKey };
    }
  } catch {
    // Fallback below
  }
  return {
    roomCode: normalizeRoomCode(trimmed),
    joinKey: ""
  };
}

export function getInviteFromCurrentUrl() {
  const searchParams = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams((window.location.hash || "").replace(/^#/, ""));
  return {
    roomCode: normalizeRoomCode(searchParams.get("room") || ""),
    joinKey: normalizeJoinKey(hashParams.get("key") || "")
  };
}

export function clearInviteParamsFromUrl() {
  try {
    const clean = `${window.location.origin}${window.location.pathname}`;
    window.history.replaceState({}, document.title, clean);
  } catch {
    // Ignore history API issues
  }
}

export function saveActiveSession(session) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Storage full or unavailable
  }
}

export function loadActiveSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && isValidRoomCode(parsed.roomCode)) {
      return parsed;
    }
  } catch {
    // Corrupted JSON
  }
  return null;
}

export function clearActiveSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function sanitizeName(name, maxLen = 28) {
  return String(name || "")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .trim()
    .slice(0, maxLen);
}

export function formatDateLong(ts = Date.now()) {
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric"
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toDateString();
  }
}

export async function copyToClipboard(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function showToast(message, duration = 3000) {
  const region = document.getElementById("toast-region");
  if (!region) return;
  const el = document.createElement("div");
  el.className = "toast";
  el.textContent = message;
  region.appendChild(el);

  window.setTimeout(() => {
    el.classList.add("is-leaving");
    window.setTimeout(() => el.remove(), 320);
  }, duration);
}

export function openModal({ title, body, htmlBody = "", actions = [] }) {
  const root = document.getElementById("modal-root");
  if (!root) return () => {};

  const close = () => {
    root.innerHTML = "";
    document.removeEventListener("keydown", onKey);
  };

  const onKey = (e) => {
    if (e.key === "Escape") close();
  };

  root.innerHTML = `
    <div class="modal-backdrop enter-fade-in" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-card enter-fade-up">
        <h2 class="modal-card__title" id="modal-title">${escapeHtml(title)}</h2>
        ${htmlBody ? htmlBody : `<p class="modal-card__body">${escapeHtml(body || "")}</p>`}
        <div class="modal-card__actions" id="modal-actions"></div>
      </div>
    </div>
  `;

  const actionsEl = root.querySelector("#modal-actions");
  actions.forEach((act) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `btn ${act.className || "btn--secondary"} btn--small`;
    btn.textContent = act.label;
    btn.addEventListener("click", () => {
      if (act.onClick) act.onClick(close);
      else close();
    });
    actionsEl.appendChild(btn);
  });

  root.querySelector(".modal-backdrop").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) close();
  });

  document.addEventListener("keydown", onKey);
  return close;
}

/**
 * Subtle drifting ambient particles on a lightweight canvas.
 * Automatically disables animation when user prefers reduced motion.
 */
export function initParticles() {
  const canvas = document.getElementById("particles-canvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const prefersReduced =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let width = 0;
  let height = 0;
  let particles = [];
  let rafId = null;

  const palette = [
    "rgba(232, 212, 182, 0.24)", // Champagne
    "rgba(217, 154, 168, 0.22)", // Dusty rose
    "rgba(183, 168, 213, 0.18)", // Muted lavender
    "rgba(245, 240, 234, 0.16)"  // Warm ivory
  ];

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = width < 640 ? 22 : 38;
    particles = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.9 + Math.random() * 1.9,
      vx: (Math.random() - 0.5) * 0.14,
      vy: -0.05 - Math.random() * 0.14,
      color: palette[Math.floor(Math.random() * palette.length)],
      phase: Math.random() * Math.PI * 2
    }));
  };

  const drawFrame = (t = 0) => {
    ctx.clearRect(0, 0, width, height);
    for (const p of particles) {
      if (!prefersReduced) {
        p.x += p.vx;
        p.y += p.vy;
        if (p.y < -8) {
          p.y = height + 8;
          p.x = Math.random() * width;
        }
        if (p.x < -8) p.x = width + 8;
        if (p.x > width + 8) p.x = -8;
      }
      const pulse = prefersReduced ? 1 : 0.72 + 0.28 * Math.sin(t * 0.0008 + p.phase);
      ctx.globalAlpha = pulse;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!prefersReduced) {
      rafId = window.requestAnimationFrame(drawFrame);
    }
  };

  resize();
  drawFrame(0);

  let resizeTimer;
  window.addEventListener("resize", () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      resize();
      if (prefersReduced) drawFrame(0);
    }, 180);
  });

  document.addEventListener("visibilitychange", () => {
    if (prefersReduced) return;
    if (document.hidden && rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = null;
    } else if (!document.hidden && !rafId) {
      rafId = window.requestAnimationFrame(drawFrame);
    }
  });
}

export function getInitials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "?";
  return clean.charAt(0).toUpperCase();
}
