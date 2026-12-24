# The In-Between

### Two Perspectives. One Shared Story.

A private, intimate, cinematic two-person web experience built with pure HTML5, CSS3, Vanilla ES6 modules, and Firebase (Anonymous Authentication + Realtime Database) on a zero-cost Spark-plan-first architecture.

Two people participate simultaneously from two separate devices. Neither person can see the other's answer until both have submitted — enforced both in the interface **and** server-side in Firebase Realtime Database security rules.

---

## Project Structure

```text
the-in-between/
├── index.html             # Single-page editorial shell
├── firebase-config.js     # Your Firebase project configuration (placeholders by default)
├── database.rules.json    # Strict Firebase Realtime Database security rules
├── README.md              # Setup, security, deployment, and testing guide
├── css/
│   ├── style.css          # Editorial design system, palette, layout, print styles
│   ├── animations.css     # Restrained motion, reveal choreography, reduced-motion support
│   └── responsive.css     # Mobile-first refinements
├── js/
│   ├── app.js             # Main screen & state controller
│   ├── firebase.js        # Lazy modular Firebase SDK loader & config validator
│   ├── room.js            # Room creation, invite-key joining, reconnect, presence
│   ├── sync.js            # Granular real-time listeners respecting server-side secrecy
│   ├── game.js            # Atomic answer/final-thought submission & synchronized advance
│   ├── questions.js       # 7 chapters, 14 questions, reactions, chapter reflections
│   ├── reveals.js         # Reveal choreography & reaction UI
│   ├── keepsake.js        # Closing keepsake, PDF print export, TXT export, PNG summary card
│   ├── audio.js           # Optional Web Audio ambient pad & delicate chimes (off by default)
│   └── utils.js           # Escaping, crypto room codes/keys, URL parsing, particles, modals
└── assets/
    ├── icons/favicon.svg  # Overlapping-rings brand emblem
    └── sounds/README.txt  # Audio note
```

---

## What Requires Firebase Configuration

Without Firebase credentials in `firebase-config.js`:
- The cinematic opening screen renders normally so you can preview the design and typography.
- Clicking **Create a Room** or **Join a Room** honestly displays a setup checklist instead of pretending to create a fake room.

Real-time two-device sync, anonymous authentication, private answer locking, presence indicators, and reconnection after refresh all require your own free Firebase project.

---

## Firebase Setup (Free Spark Plan)

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a new project (Spark / free plan).
2. **Enable Anonymous Authentication:**
   - Open **Authentication → Sign-in method**.
   - Enable **Anonymous** and click **Save**.
3. **Create a Realtime Database:**
   - Open **Build → Realtime Database → Create Database**.
   - Choose a nearby region and start in **locked mode**.
4. **Deploy Security Rules:**
   - In Realtime Database, open the **Rules** tab.
   - Replace the contents with the exact contents of `database.rules.json` from this project.
   - Click **Publish**.
5. **Register a Web App:**
   - Open **Project Settings → General → Your apps → Add app → Web (`</>`)**.
   - Copy the generated `firebaseConfig` object.
6. **Paste Config into `firebase-config.js`:**
   - Replace the placeholder values (`YOUR_API_KEY`, `YOUR_PROJECT_ID`, etc.) in `firebase-config.js`.
   - Do **not** remove `APP_CONFIG`.
7. *(Optional but recommended)* Restrict your API key in Google Cloud Console → **APIs & Services → Credentials** to your GitHub Pages domain (and `localhost` during local testing).

---

## Security & Privacy Architecture

This app does **not** rely on a guessable 6-character room code alone:

- **Anonymous Firebase Auth:** Every device receives a persistent anonymous `uid`. All reads and writes require `auth != null`.
- **No Room Enumeration:** `/rooms` has `.read: false` and `.write: false`. Nobody can list active rooms.
- **Cryptographic Invite Key (`joinKey`):** Creating a room generates both a 6-character room code and a random 16-character invite passcode. Invitation links place the passcode in the URL `#fragment` (`?room=CODE#key=PASSCODE`) so browsers never send the secret in HTTP requests or `Referer` headers.
- **Rule-Enforced Two-Person Limit:** Only `memberIndex/A` (creator) and `memberIndex/B` (first authenticated visitor presenting the matching `joinKey`) may join. Joining requires an atomic write validated against the unreadable `/rooms/{code}/joinKey` node.
- **True Server-Side Answer Secrecy Before Reveal:**
  - There is **no** `.read: true` on `/rooms/{code}` (preventing RTDB cascading reads).
  - Each answer lives at `/rooms/{code}/answers/{qid}/{slot}`.
  - Person B literally **cannot read** Person A's answer from Firebase's servers (even via DevTools or REST API) until both `submissions/{qid}/A/submitted` and `submissions/{qid}/B/submitted` are `true`.
  - Answers are write-once (`!data.exists()`), so nobody can peek and revise their answer.
  - The same server-side lock protects closing `finalThoughts`.
- **Honest Limitation (Zero-Server Spark Plan):**
  - Because outsiders cannot read `/rooms/{code}` to prevent room-code enumeration, when a join attempt is rejected by Firebase rules, the client intentionally cannot distinguish between *wrong code*, *wrong passcode*, *full room*, *closed room*, or *expired room* — it displays a single calm message covering those possibilities.
  - On the free Spark plan without Cloud Functions, expired rooms (`expiresAt`, default 7 days) are blocked immediately by security rules rather than physically deleted from storage. You can delete old rooms anytime in the Firebase Console or enable a scheduled cleanup job later if you upgrade.
  - Anonymous Auth ties reconnection to the same browser profile (`localStorage` / `IndexedDB`). Clearing browser site data generates a new `uid`, which cannot reclaim an old seat.

---

## Local Development

Because this project uses ES6 JavaScript modules (`<script type="module">`), open it through a local HTTP server (not `file://`):

```bash
# Option 1: Python
python -m http.server 8000

# Option 2: Node.js
npx serve .
```

Then open `http://localhost:8000`.

---

## Deploying to GitHub Pages (Free Hosting)

1. Create a GitHub repository and push all files in `the-in-between/` to the `main` branch (with `index.html` at the repository root).
2. In your GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, choose `main` and `/ (root)`, then click **Save**.
4. Wait ~1–2 minutes for GitHub Pages to publish your URL (e.g. `https://<username>.github.io/<repo>/`).
5. Add that domain to **Firebase Console → Authentication → Settings → Authorized domains**.
6. *(Optional)* Note that `firebase-config.js` will be publicly visible in a public GitHub repo — this is completely normal for Firebase Web Apps as long as `database.rules.json` is published and Anonymous Auth is properly configured.

---

## Testing Checklist

Test with two different browsers/devices (or one normal window + one Incognito/private window to get two distinct anonymous UIDs):

1. **Create Room:** Person A enters a name and creates a room. Verify 6-character code, invite passcode, and invite link appear.
2. **Join Room:** Person B opens the invitation link from another device (or pastes link / enters code + passcode). Verify both appear connected in the lobby.
3. **Start Experience:** Either participant taps **Begin Together**. Both transition into Chapter 01, Question 1 together.
4. **Private Answer Submission:** Person A submits an answer. Verify Person A sees the waiting screen, and Person B does **not** see Person A's answer (even in the browser Network tab).
5. **Simultaneous Reveal:** Person B submits. Verify both screens transition to the reveal with staggered card fade-in and whisper message.
6. **Reactions & Predictions:** Try adding an optional prediction before submitting on Chapter 01 Q1, and toggling reaction chips after reveal.
7. **Synchronized Continue:** Person A taps **Continue** alone — verify Person B stays on the reveal screen until Person B also taps **Continue**.
8. **Refresh Recovery:** During a question, waiting state, or reveal, refresh one browser tab. Return to the room and verify progress, locked answers, and names restore intact.
9. **Chapter Pause:** Complete Chapter 01 Q2 and verify the optional reflection pause appears before Chapter 02.
10. **Skip Flow:** Skip a question and verify it locks cleanly and appears as *"Skipped for now."* in the keepsake.
11. **Keepsake & Exports:** Finish all 7 chapters. Submit both private final thoughts and confirm they reveal together. Test **Download as PDF**, **Download as TXT**, and **Summary Card** (PNG download).
12. **Edge Cases:**
    - Invalid room code or wrong passcode shows a calm error.
    - A third device/incognito window trying to join a full room is rejected.
    - Empty answer (without clicking Skip) shows a gentle validation prompt.
    - Double-clicking Submit does not duplicate or error.
    - Toggling Wi-Fi off shows the reconnecting banner and recovers smoothly when back online.
    - Clicking **Leave room** informs the partner without deleting their ability to view/export the keepsake.
    - Sound toggle remains **off** by default and never autoplays.
