/**
 * Keepsake Experience & Exporters
 * Generates:
 *   - Formatted on-screen digital keepsake (all 7 chapters, 14 questions, final thoughts)
 *   - Clean downloadable TXT file
 *   - Beautiful printable editorial PDF (browser Print -> Save as PDF, zero dependencies)
 *   - High-resolution shareable PNG Summary Card rendered on HTML5 Canvas
 */

import { CHAPTERS } from "./questions.js";
import { getParticipantInfo, hasBothFinalSubmitted } from "./sync.js";
import { escapeHtml, formatDateLong, openModal, showToast } from "./utils.js";

function getAnswerDisplay(ans) {
  if (!ans) return { text: "Not answered yet.", empty: true };
  if (ans.skipped || !String(ans.text || "").trim()) {
    return { text: "Skipped for now.", empty: true };
  }
  return { text: String(ans.text).trim(), empty: false };
}

export function renderKeepsakeMarkup(state, finalDraft = "") {
  const personA = getParticipantInfo(state, "A");
  const personB = getParticipantInfo(state, "B");
  const dateStr = formatDateLong(state.meta?.completedAt || state.meta?.createdAt || Date.now());

  const mySlot = state.mySlot;
  const partnerSlot = state.partnerSlot;
  const myFinalSub = Boolean(state.finalSubmissions?.[mySlot]?.submitted);
  const partnerFinalSub = Boolean(state.finalSubmissions?.[partnerSlot]?.submitted);
  const bothFinal = hasBothFinalSubmitted(state);

  const finalSectionHtml = () => {
    if (bothFinal) {
      const fA = getAnswerDisplay(state.finalThoughts?.A);
      const fB = getAnswerDisplay(state.finalThoughts?.B);
      return `
        <div class="keepsake-final-box enter-fade-up">
          <p class="eyebrow" style="text-align:center;">One Thing To Remember From Today</p>
          <div class="keepsake-q__pair">
            <div class="keepsake-q__item">
              <div class="keepsake-q__author">${escapeHtml(personA.name)}</div>
              <p class="keepsake-q__text ${fA.empty ? "answer-card__skipped" : ""}">${escapeHtml(fA.text)}</p>
            </div>
            <div class="keepsake-q__item keepsake-q__item--b">
              <div class="keepsake-q__author">${escapeHtml(personB.name)}</div>
              <p class="keepsake-q__text ${fB.empty ? "answer-card__skipped" : ""}">${escapeHtml(fB.text)}</p>
            </div>
          </div>
        </div>
      `;
    }

    if (myFinalSub && !partnerFinalSub) {
      const partner = getParticipantInfo(state, partnerSlot);
      const mine = getAnswerDisplay(state.finalThoughts?.[mySlot]);
      return `
        <div class="keepsake-final-box">
          <p class="eyebrow" style="text-align:center;">Final Thought Locked</p>
          <div class="waiting-panel" style="padding:18px 8px 6px;">
            <div class="waiting-pulse">
              <div class="waiting-pulse__ring"></div>
              <div class="waiting-pulse__ring"></div>
              <div class="waiting-pulse__dot"></div>
            </div>
            <p class="waiting-panel__quote">Waiting for ${escapeHtml(partner.name)}'s final note...</p>
            <p class="muted-note">Both final thoughts will reveal together.</p>
          </div>
          <div class="my-locked-preview">
            <div class="my-locked-preview__label">Your note</div>
            <p class="my-locked-preview__text">${escapeHtml(mine.text)}</p>
          </div>
        </div>
      `;
    }

    return `
      <div class="keepsake-final-box">
        <p class="eyebrow">Before you close this page</p>
        <h2 class="section-title" style="font-size:1.45rem;margin-bottom:8px;">One thing I want to remember from today...</h2>
        <p class="muted-note" style="margin-bottom:16px;">Your note stays private until you've both written or skipped.</p>
        <textarea
          id="final-thought-input"
          class="textarea textarea--compact"
          maxlength="1200"
          placeholder="A line, a laugh, a feeling worth keeping..."
        >${escapeHtml(finalDraft)}</textarea>
        <div class="form-error" id="final-thought-error" style="display:none;"></div>
        <div class="form-actions" style="margin-top:16px;">
          <button type="button" class="btn btn--ghost btn--small" id="skip-final-btn">Leave blank</button>
          <button type="button" class="btn btn--champagne btn--small" id="submit-final-btn">Seal Final Thought</button>
        </div>
      </div>
    `;
  };

  const chaptersHtml = CHAPTERS.map((ch) => {
    const questionsHtml = ch.questions
      .map((q) => {
        const a = getAnswerDisplay(state.answers?.[q.id]?.A);
        const b = getAnswerDisplay(state.answers?.[q.id]?.B);
        return `
          <div class="keepsake-q">
            <p class="keepsake-q__prompt">${escapeHtml(q.text)}</p>
            <div class="keepsake-q__pair">
              <div class="keepsake-q__item">
                <div class="keepsake-q__author">${escapeHtml(personA.name)}</div>
                <p class="keepsake-q__text ${a.empty ? "answer-card__skipped" : ""}">${escapeHtml(a.text)}</p>
              </div>
              <div class="keepsake-q__item keepsake-q__item--b">
                <div class="keepsake-q__author">${escapeHtml(personB.name)}</div>
                <p class="keepsake-q__text ${b.empty ? "answer-card__skipped" : ""}">${escapeHtml(b.text)}</p>
              </div>
            </div>
          </div>
        `;
      })
      .join("");

    return `
      <article class="keepsake-chapter">
        <header class="keepsake-chapter__head">
          <h2 class="keepsake-chapter__title">${escapeHtml(ch.title)}</h2>
          <span class="keepsake-chapter__num">Chapter ${escapeHtml(ch.number)}</span>
        </header>
        ${questionsHtml}
      </article>
    `;
  }).join("");

  return `
    <section class="view view--wide" data-view-key="keepsake">
      <div class="keepsake-hero enter-fade-up">
        <p class="eyebrow">The Keepsake &middot; ${escapeHtml(personA.name)} &amp; ${escapeHtml(personB.name)}</p>
        <h1 class="section-title" style="font-size:clamp(2rem,5vw,3rem);">Some stories aren't written by one person.</h1>
        <p class="subtitle" style="max-width:560px;margin:16px auto 0;">
          They live somewhere between two memories, two perspectives, and all the little things that make a connection what it is.
        </p>
        <p class="muted-note" style="margin-top:14px;">${escapeHtml(dateStr)}</p>
      </div>

      <div id="keepsake-final-region">
        ${finalSectionHtml()}
      </div>

      <div class="keepsake-actions">
        <button type="button" class="btn btn--primary" id="download-pdf-btn">Download as PDF</button>
        <button type="button" class="btn btn--secondary" id="download-txt-btn">Download as TXT</button>
        <button type="button" class="btn btn--secondary" id="share-card-btn">Summary Card</button>
      </div>

      <div class="keepsake-chapters">
        ${chaptersHtml}
      </div>

      <div class="room-meta-footer">
        <p style="margin:0 0 8px;">Saved privately in your browser session. Nothing here is published publicly.</p>
        <button type="button" id="keepsake-home-btn">Return to opening page</button>
      </div>
    </section>
  `;
}

/** Builds clean plain-text keepsake and downloads it. */
export function downloadKeepsakeTxt(state) {
  const personA = getParticipantInfo(state, "A");
  const personB = getParticipantInfo(state, "B");
  const dateStr = formatDateLong(state.meta?.completedAt || state.meta?.createdAt || Date.now());
  const divider = "=".repeat(56);
  const subDivider = "-".repeat(44);

  const lines = [
    "THE IN-BETWEEN",
    "Two Perspectives. One Shared Story.",
    divider,
    `Participants: ${personA.name} & ${personB.name}`,
    `Date: ${dateStr}`,
    `Room: ${state.roomCode}`,
    divider,
    "",
    "Some stories aren't written by one person.",
    "They live somewhere between two memories, two perspectives,",
    "and all the little things that make a connection what it is.",
    ""
  ];

  CHAPTERS.forEach((ch) => {
    lines.push("");
    lines.push(`CHAPTER ${ch.number} — ${ch.title.toUpperCase()}`);
    lines.push(ch.theme);
    lines.push(subDivider);

    ch.questions.forEach((q, idx) => {
      const a = getAnswerDisplay(state.answers?.[q.id]?.A);
      const b = getAnswerDisplay(state.answers?.[q.id]?.B);
      lines.push("");
      lines.push(`${idx + 1}. ${q.text}`);
      lines.push(`   ${personA.name}: ${a.text}`);
      lines.push(`   ${personB.name}: ${b.text}`);
      if (state.answers?.[q.id]?.A?.prediction) {
        lines.push(`   (${personA.name}'s prediction: "${state.answers[q.id].A.prediction}")`);
      }
      if (state.answers?.[q.id]?.B?.prediction) {
        lines.push(`   (${personB.name}'s prediction: "${state.answers[q.id].B.prediction}")`);
      }
    });
  });

  if (hasBothFinalSubmitted(state)) {
    const fA = getAnswerDisplay(state.finalThoughts?.A);
    const fB = getAnswerDisplay(state.finalThoughts?.B);
    lines.push("");
    lines.push(divider);
    lines.push("ONE THING I WANT TO REMEMBER FROM TODAY...");
    lines.push(subDivider);
    lines.push(`${personA.name}: ${fA.text}`);
    lines.push(`${personB.name}: ${fB.text}`);
  }

  lines.push("");
  lines.push(divider);
  lines.push("Kept privately from The In-Between.");

  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safeA = personA.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const safeB = personB.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  a.href = url;
  a.download = `the-in-between-${safeA}-${safeB}.txt`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast("TXT keepsake downloaded.");
}

/**
 * Generates a beautifully typeset editorial HTML document and triggers
 * the browser's Print / Save as PDF dialog for crisp vector output.
 */
export function downloadKeepsakePdf(state) {
  const personA = getParticipantInfo(state, "A");
  const personB = getParticipantInfo(state, "B");
  const dateStr = formatDateLong(state.meta?.completedAt || state.meta?.createdAt || Date.now());

  const chaptersHtml = CHAPTERS.map((ch) => {
    const qBlocks = ch.questions
      .map((q) => {
        const a = getAnswerDisplay(state.answers?.[q.id]?.A);
        const b = getAnswerDisplay(state.answers?.[q.id]?.B);
        return `
          <div class="q-block">
            <p class="q-prompt">${escapeHtml(q.text)}</p>
            <div class="pair">
              <div class="ans ans-a">
                <div class="author">${escapeHtml(personA.name)}</div>
                <p class="${a.empty ? "muted" : ""}">${escapeHtml(a.text)}</p>
              </div>
              <div class="ans ans-b">
                <div class="author">${escapeHtml(personB.name)}</div>
                <p class="${b.empty ? "muted" : ""}">${escapeHtml(b.text)}</p>
              </div>
            </div>
          </div>
        `;
      })
      .join("");
    return `
      <section class="chapter">
        <div class="ch-head">
          <span class="ch-num">Chapter ${escapeHtml(ch.number)}</span>
          <h2>${escapeHtml(ch.title)}</h2>
          <p class="ch-theme">${escapeHtml(ch.theme)}</p>
        </div>
        ${qBlocks}
      </section>
    `;
  }).join("");

  const finalHtml = hasBothFinalSubmitted(state)
    ? (() => {
        const fA = getAnswerDisplay(state.finalThoughts?.A);
        const fB = getAnswerDisplay(state.finalThoughts?.B);
        return `
          <section class="final-note">
            <span class="ch-num">One Thing To Remember From Today</span>
            <div class="pair" style="margin-top:16px;">
              <div class="ans ans-a">
                <div class="author">${escapeHtml(personA.name)}</div>
                <p class="${fA.empty ? "muted" : ""}">${escapeHtml(fA.text)}</p>
              </div>
              <div class="ans ans-b">
                <div class="author">${escapeHtml(personB.name)}</div>
                <p class="${fB.empty ? "muted" : ""}">${escapeHtml(fB.text)}</p>
              </div>
            </div>
          </section>
        `;
      })()
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>The In-Between — ${escapeHtml(personA.name)} & ${escapeHtml(personB.name)}</title>
<link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500&family=Playfair+Display:ital,wght@0,400;0,500;1,400&display=swap" rel="stylesheet" />
<style>
  @page { size: A4; margin: 20mm 18mm; }
  * { box-sizing: border-box; }
  body {
    font-family: "DM Sans", -apple-system, sans-serif;
    color: #211A2B;
    background: #FFFFFF;
    margin: 0;
    line-height: 1.62;
  }
  .cover {
    text-align: center;
    padding: 46px 24px 36px;
    border-bottom: 1px solid #E5DDE8;
    margin-bottom: 28px;
    page-break-after: avoid;
  }
  .eyebrow {
    font-size: 10px;
    letter-spacing: 0.24em;
    text-transform: uppercase;
    color: #9A6E7B;
  }
  h1 {
    font-family: "Playfair Display", Georgia, serif;
    font-weight: 500;
    font-size: 38px;
    letter-spacing: 0.05em;
    margin: 14px 0 8px;
    color: #1A1426;
  }
  .names {
    font-family: "Playfair Display", Georgia, serif;
    font-style: italic;
    font-size: 20px;
    color: #5C4E6E;
    margin: 8px 0 18px;
  }
  .intro {
    max-width: 460px;
    margin: 0 auto;
    font-family: "Playfair Display", Georgia, serif;
    font-style: italic;
    font-size: 13px;
    color: #6B6275;
  }
  .date {
    margin-top: 18px;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #8A8194;
  }
  .chapter {
    margin-bottom: 26px;
    break-inside: avoid;
  }
  .ch-head {
    margin-bottom: 14px;
    padding-bottom: 8px;
    border-bottom: 1px solid #EAE2EC;
  }
  .ch-num {
    font-size: 10px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    color: #9A6E7B;
  }
  h2 {
    font-family: "Playfair Display", Georgia, serif;
    font-weight: 500;
    font-size: 22px;
    margin: 4px 0 2px;
    color: #1A1426;
  }
  .ch-theme {
    margin: 0;
    font-size: 12px;
    font-style: italic;
    color: #776D82;
  }
  .q-block {
    margin-bottom: 16px;
    break-inside: avoid;
  }
  .q-prompt {
    font-family: "Playfair Display", Georgia, serif;
    font-size: 14.5px;
    margin: 0 0 9px;
    color: #211A2B;
  }
  .pair {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
  }
  .ans {
    background: #FAF8F6;
    border: 1px solid #ECE5EC;
    border-left: 3px solid #D99AA8;
    border-radius: 6px;
    padding: 11px 13px;
  }
  .ans-b {
    border-left-color: #9D8EC2;
    background: #F8F7FA;
  }
  .author {
    font-size: 9.5px;
    font-weight: 500;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: #8E5B6B;
    margin-bottom: 5px;
  }
  .ans-b .author {
    color: #5C5082;
  }
  .ans p {
    margin: 0;
    font-size: 12.5px;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .muted {
    font-style: italic;
    color: #8E8696;
  }
  .final-note {
    margin-top: 28px;
    padding: 20px;
    border: 1px solid #DFD4C4;
    border-radius: 8px;
    background: #FCF9F4;
    break-inside: avoid;
  }
  .print-tip {
    text-align: center;
    font-size: 12px;
    color: #776D82;
    padding: 10px;
    background: #F5F0EA;
    margin-bottom: 18px;
    border-radius: 6px;
  }
  @media print {
    .print-tip { display: none; }
  }
</style>
</head>
<body>
  <div class="print-tip">Use your browser's Print dialog and choose <strong>Save as PDF</strong> to keep this copy.</div>
  <header class="cover">
    <div class="eyebrow">Two Perspectives &middot; One Shared Story</div>
    <h1>THE IN-BETWEEN</h1>
    <div class="names">${escapeHtml(personA.name)} &amp; ${escapeHtml(personB.name)}</div>
    <p class="intro">"Some stories aren't written by one person. They live somewhere between two memories, two perspectives, and all the little things that make a connection what it is."</p>
    <div class="date">${escapeHtml(dateStr)}</div>
  </header>
  ${chaptersHtml}
  ${finalHtml}
  <script>
    window.addEventListener("load", function() {
      setTimeout(function() { window.print(); }, 450);
    });
  </script>
</body>
</html>`;

  const popup = window.open("", "_blank", "noopener,noreferrer");
  if (!popup) {
    // Fallback to in-page print if popup blocker prevented new tab
    showToast("Opening print dialog — choose 'Save as PDF'.");
    window.print();
    return;
  }
  popup.document.open();
  popup.document.write(html);
  popup.document.close();
}

/**
 * Generates an editorial PNG summary card on Canvas 2D and opens a preview modal
 * with Download and Share options.
 */
export function openSummaryCardModal(state) {
  const personA = getParticipantInfo(state, "A");
  const personB = getParticipantInfo(state, "B");
  const dateStr = formatDateLong(state.meta?.completedAt || state.meta?.createdAt || Date.now());

  const titleA = state.answers?.q_5_1?.A?.skipped ? "" : state.answers?.q_5_1?.A?.text || "";
  const titleB = state.answers?.q_5_1?.B?.skipped ? "" : state.answers?.q_5_1?.B?.text || "";

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const ctx = canvas.getContext("2d");

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 1080, 1350);
  bg.addColorStop(0, "#11111F");
  bg.addColorStop(0.55, "#211A2B");
  bg.addColorStop(1, "#393047");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1080, 1350);

  // Soft ambient glow circles
  const drawGlow = (x, y, r, color) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 1080, 1350);
  };
  drawGlow(880, 220, 480, "rgba(217, 154, 168, 0.24)");
  drawGlow(200, 1140, 520, "rgba(183, 168, 213, 0.2)");

  // Editorial frame border
  ctx.strokeStyle = "rgba(232, 212, 182, 0.28)";
  ctx.lineWidth = 2;
  ctx.strokeRect(56, 56, 968, 1238);

  // Overlapping emblem rings
  ctx.save();
  ctx.strokeStyle = "rgba(233, 185, 181, 0.85)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(510, 240, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "rgba(183, 168, 213, 0.85)";
  ctx.beginPath();
  ctx.arc(570, 240, 44, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#F5F0EA";
  ctx.beginPath();
  ctx.arc(540, 240, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Title
  ctx.textAlign = "center";
  ctx.fillStyle = "#E8D4B6";
  ctx.font = '500 22px "DM Sans", sans-serif';
  ctx.fillText("TWO PERSPECTIVES  •  ONE SHARED STORY", 540, 355);

  ctx.fillStyle = "#F5F0EA";
  ctx.font = '500 76px "Playfair Display", Georgia, serif';
  ctx.fillText("THE IN-BETWEEN", 540, 455);

  // Participants
  ctx.fillStyle = "#E9B9B5";
  ctx.font = 'italic 44px "Playfair Display", Georgia, serif';
  ctx.fillText(`${personA.name}  &  ${personB.name}`, 540, 545);

  // Hairline divider
  ctx.strokeStyle = "rgba(232, 212, 182, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(420, 610);
  ctx.lineTo(660, 610);
  ctx.stroke();

  // Quote
  const wrapText = (text, x, y, maxWidth, lineHeight) => {
    const words = String(text).split(/\s+/);
    let line = "";
    let curY = y;
    for (let i = 0; i < words.length; i++) {
      const test = line + words[i] + " ";
      if (ctx.measureText(test).width > maxWidth && i > 0) {
        ctx.fillText(line.trim(), x, curY);
        line = words[i] + " ";
        curY += lineHeight;
      } else {
        line = test;
      }
    }
    if (line.trim()) ctx.fillText(line.trim(), x, curY);
    return curY;
  };

  ctx.fillStyle = "rgba(245, 240, 234, 0.88)";
  ctx.font = 'italic 32px "Playfair Display", Georgia, serif';
  wrapText(
    "“Some stories aren't written by one person. They live somewhere between two memories and two perspectives.”",
    540,
    700,
    760,
    50
  );

  // Include current chapter titles if answered
  let yCursor = 910;
  if (titleA || titleB) {
    ctx.fillStyle = "#B9B2BE";
    ctx.font = '500 18px "DM Sans", sans-serif';
    ctx.fillText("WHAT WE CALLED THIS CHAPTER", 540, yCursor);
    yCursor += 52;
    ctx.font = 'italic 30px "Playfair Display", Georgia, serif';
    if (titleA) {
      ctx.fillStyle = "#E9B9B5";
      yCursor = wrapText(`“${titleA.slice(0, 90)}”  — ${personA.name}`, 540, yCursor, 780, 42) + 42;
    }
    if (titleB) {
      ctx.fillStyle = "#B7A8D5";
      wrapText(`“${titleB.slice(0, 90)}”  — ${personB.name}`, 540, yCursor, 780, 42);
    }
  } else {
    ctx.fillStyle = "#B9B2BE";
    ctx.font = '400 24px "DM Sans", sans-serif';
    ctx.fillText("Seven chapters completed together", 540, 980);
  }

  // Footer date
  ctx.fillStyle = "#E8D4B6";
  ctx.font = '500 22px "DM Sans", sans-serif';
  ctx.fillText(dateStr.toUpperCase(), 540, 1210);

  const dataUrl = canvas.toDataURL("image/png");

  openModal({
    title: "Your Summary Card",
    htmlBody: `
      <p class="modal-card__body" style="margin-bottom:8px;">A quiet keepsake image you can save privately or share.</p>
      <img src="${dataUrl}" alt="The In-Between summary card" class="summary-canvas-preview" />
    `,
    actions: [
      {
        label: "Close",
        className: "btn--ghost"
      },
      {
        label: "Download PNG",
        className: "btn--primary",
        onClick: () => {
          const a = document.createElement("a");
          a.href = dataUrl;
          a.download = `the-in-between-card.png`;
          a.click();
          showToast("Summary card saved.");
        }
      },
      {
        label: "Share",
        className: "btn--secondary",
        onClick: async () => {
          try {
            const blob = await (await fetch(dataUrl)).blob();
            const file = new File([blob], "the-in-between-card.png", { type: "image/png" });
            if (navigator.canShare && navigator.canShare({ files: [file] })) {
              await navigator.share({ files: [file], title: "The In-Between" });
              return;
            }
          } catch {
            // Fall through
          }
          showToast("Direct sharing isn't available here — tap Download PNG instead.");
        }
      }
    ]
  });
}
