# Changelog

## 5.1.0

- Added a dedicated **Retired hurt** scorer action that does not consume a ball or add a wicket.
- Preserved each retired batter's runs, balls, boundaries, and not-out status.
- Allowed a retired-hurt batter to return as the incoming batter whenever a wicket falls or another batter retires.
- Updated all-out detection so a returnable retired-hurt batter keeps the innings alive.
- Prevented the generic player-change control from returning a retired-hurt batter outside an allowed wicket/retirement event.
- Added regression tests for return after a wicket, return after another retirement, delayed all-out, score preservation, and Firebase-compatible v5 state.

## 5.0.0

- Rebuilt the project as one consistent file set so old and new versions cannot be mixed.
- Added Firebase Email/Password scorer sign-in.
- Added public read-only and authenticated-write Firestore rules.
- Removed silent local fallback after a Firebase permissions or connection error.
- Added complete two-team and four-team competition creation.
- Added round-robin match ordering, points, NRR, top-two qualification, and final creation.
- Added toss, opening-player selection, player changes, wickets, extras, innings transitions, results, and undo.
- Preserved automatic strike rotation after odd runs and at the end of every over.
- Added live and full public scorecards, schedule, standings, and player records.
- Added match awards and tournament MVP.
- Added automated scoring-engine tests and a complete deployment guide.
