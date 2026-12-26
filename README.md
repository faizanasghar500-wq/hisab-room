# Hisab Room

A web app for flatmates who share costs. It shows who paid, who owes, and who has to pay whom. "Hisab" is the Urdu word for an account.

The interface is in English, Urdu (right to left) and Hindi.

![Hisab Room with sample data](screenshot.png)

## Try it

```
python -m http.server 8000
```

Then open <http://localhost:8000> and choose "Try the demo". The demo has a sample room and needs no account. Nothing is saved.

## What it does

- Adds expenses for everyone, or only for some of the flatmates
- Counts only the people who lived in the flat on that day, so a new flatmate does not pay for old bills
- Splits every amount to the last paisa and works out who pays whom
- Accepts sums such as `160+50`, and digits in Urdu and Hindi
- Lets members ask for a correction, which the admin of the room approves
- Has a group chat and private chats, a calendar, a log, printing and CSV export

## Run the tests

```
npm test
```

42 tests cover the money calculations. A second script checks that all the code loads. Only Node is needed, no packages.

## Files

| File | What it does |
|---|---|
| `index.html` | The app: texts in three languages, screens, and saving to Firestore |
| `lib/money.js` | All money calculations, in whole paisa |
| `test/` | Tests |
| `demo.js` | Sample room, used only when the address ends in `?demo` |
| `firestore.rules` | Who may read and write what in the database |
| `sw.js`, `manifest.webmanifest` | Make the app installable on a phone |

## Use it with your own Firebase project

1. Create a Firebase project with Google sign-in and Firestore.
2. Copy `config.example.js` to `config.js` and fill in the values of your web app.
3. Publish `firestore.rules`.
4. Replace `[YOUR EMAIL HERE]` in `privacy.html` and `delete-account.html`.

## Status and known gaps

This is a prototype and not ready for real use.

- The Firestore rules check who writes, but not every value. A member could store a wrong amount or a false log entry.
- The rules have not been tested with the Firebase emulator, and this version has not been run with a live Firebase project.
- Offline use has not been tested.
- If deleting an account fails, the app still signs the user out.
- When a member leaves and comes back, the app forgets the first stay.

## About

Built by Faizan Asghar in October 2026 with the help of AI coding assistants. The demo and the tests for the balances were added in December 2026.
