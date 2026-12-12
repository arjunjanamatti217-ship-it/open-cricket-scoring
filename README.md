# Boundary Board Cricket Scoreboard v5.1

A clean, no-build HTML/CSS/JavaScript cricket scoring app. `admin.html` is the authenticated scorer interface. `index.html` is the public, read-only live scoreboard. Firebase Cloud Firestore carries the score between devices in real time.

## Start fresh: keep exactly this file list

```text
boundary-board-cricket-v5.1/
├── .gitignore
├── CHANGELOG.md
├── README.md
├── admin.html
├── firebase-config.js
├── firebase.json
├── firestore.rules
├── index.html
├── package.json
├── styles.css
├── js/
│   ├── admin.js
│   ├── public.js
│   ├── scoring-engine.js
│   └── storage.js
└── tests/
    └── scoring-engine.test.js
```

Delete old copies before copying this folder. Do not mix files from earlier releases with v5.1.

## Access roles

- **Spectator:** no sign-in; can read `index.html` and receive live score updates.
- **Scorer:** signs in with a Firebase Email/Password account; can use `admin.html` and write the live state.

There is deliberately no hard-coded default username or password. Create the scorer account in Firebase Console so credentials are not published in GitHub.

## Firebase setup

The supplied `firebase-config.js` already contains the web configuration for the Firebase project `boundary-board-cricket`.

1. Open [Firebase Console](https://console.firebase.google.com/) and select **boundary-board-cricket**.
2. Go to **Build → Authentication → Get started → Sign-in method**.
3. Enable **Email/Password**.
4. Open **Authentication → Users → Add user** and create the scorer email/password.
5. Open **Build → Firestore Database → Rules**.
6. Replace the editor contents with the complete contents of `firestore.rules`.
7. Click **Publish**. The publish timestamp should update.
8. Open `admin.html` through a local web server, sign in, and create a test competition.
9. Check **Firestore Database → Data**. The app writes exactly one document: `boundaryBoard/state`.
10. Open `index.html` in a different browser/device. It should show **Firebase Live** and update after each delivery.

The Firebase web API key is an application identifier, not an administrator password. Security is enforced by Firebase Authentication and `firestore.rules`.

## Run locally

Do not double-click the HTML files. Serve the folder over HTTP:

```bash
cd boundary-board-cricket-v5.1
python3 -m http.server 8000
```

Open:

- Scorer: <http://localhost:8000/admin.html>
- Public scoreboard: <http://localhost:8000/index.html>

If an older version was previously opened, use **Ctrl+Shift+R** (or clear site data) after replacing the files.

## Validation

Node.js is needed only for validation, not to run the website:

```bash
npm test
npm run check
```

## GitHub Pages deployment

1. Create a new GitHub repository.
2. Upload the **contents** of this folder to the repository root, preserving the `js/` and `tests/` folders.
3. In GitHub, open **Settings → Pages**.
4. Under **Build and deployment**, choose **Deploy from a branch**.
5. Select branch `main` and folder `/ (root)`, then save.
6. Open:
   - `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/index.html`
   - `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/admin.html`
7. Sign in on `admin.html`; open `index.html` on another device; score one delivery and confirm the live update.

GitHub Pages is HTTPS, so Firebase Authentication and Firestore work without extra hosting code. If you later use an OAuth provider, add the GitHub Pages domain under **Authentication → Settings → Authorized domains**. Email/Password sign-in normally needs no redirect setup.

## Main features

- Two-team single match or four-team round robin plus final.
- Six league fixtures; each team plays three matches.
- Adjustable match order before fixtures start.
- Only one live match at a time.
- Automatic points, NRR, top-two qualification, and final creation.
- Toss with bat/bowl decision.
- Admin-selected opening and replacement batters and bowler.
- Runs, wides, no-balls, byes, leg-byes, wickets, fielders, and one-delivery undo.
- **Retired hurt (Option A):** retirement is not a wicket or delivery; the batter keeps the same runs, balls, fours, and sixes.
- A retired-hurt batter may be selected again when a wicket falls or another batter retires, including when that return prevents an early all-out.
- Incoming batter lists exclude the current pair and dismissed players; returnable retired-hurt batters are clearly labelled.
- Automatic strike change after odd completed runs and every sixth legal delivery.
- Wides and no-balls do not consume a legal ball.
- First/second innings transitions, target, result, live score, full scorecard, and ball history.
- Match awards: Player of the Match, best batter, best bowler, and best fielder.
- Tournament MVP.
- Reusable player profiles and derived career records from completed matches.
- Browser JSON backup export.
- Local Demo Mode only when Firebase configuration is intentionally absent; Firebase errors do not silently fall back to local scoring.

## Data model

For a small tournament, all state is kept in one compact Firestore document:

```text
boundaryBoard/state
  competition
  matches
  activeMatchId
  playerProfiles
  updatedAt
```

This keeps a spectator to one real-time document listener. Firestore documents have a size limit; for a large league or long-term production system, split tournaments, matches, deliveries, and players into separate collections.

## Troubleshooting

### `Missing or insufficient permissions`

- Confirm the complete `firestore.rules` file was pasted and **published**.
- Confirm Email/Password sign-in is enabled.
- Confirm a scorer user exists under Authentication → Users.
- Sign in on `admin.html` before creating or changing a competition.
- Confirm the app's project ID is `boundary-board-cricket`.

### Header says `Firebase error`

Open the browser developer console. The app disables scoring instead of writing to local storage when Firebase is configured but unavailable. Fix the displayed Firebase error, then refresh.

### Firestore Data tab is empty

The initial public page performs only a read. The document is created after a signed-in scorer successfully creates the first competition.

### Score does not update on another device

Both pages must say **Firebase Mode/Firebase Live**, not Local Demo. Confirm both devices have internet access and are opening the same deployed URL.

## Firebase references

- [Add Firebase to a JavaScript project](https://firebase.google.com/docs/web/setup)
- [Email/password authentication](https://firebase.google.com/docs/auth/web/password-auth)
- [Firestore Security Rules conditions](https://firebase.google.com/docs/firestore/security/rules-conditions)
