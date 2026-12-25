# FOKUS end-to-end tests

Playwright drives the real backend with a copy of the built frontend and an empty database, so nothing here touches a live instance. Each run copies `server.py` and `dist/` into a folder for its port in `e2e/.instance/`, patches the port and starts a second server on 127.0.0.1:8799.

## Run

```
npm install
npx playwright install chromium
npx playwright test                 # api, desktop ui, mobile, about a minute, no model calls
GENERATION=1 npx playwright test    # adds the real generation flows, spends Groq calls
```

Set `FOKUS_TEST_PORT` to move the instance port and `FOKUS_TEST_ADMIN` to change the admin username (default `demoiro`). Each port has its own server folder, so parts of the suite can run side by side with a different `FOKUS_TEST_PORT` for each one. The instance gets its own settings file with that name in it, so the admin tests run on any machine and never read the live settings. The generation tests take the model key from `GROQ_API_KEY`, or from `/opt/data/.env` on the gateway.

GitHub Actions runs the backend tests in `tests/`, lint, the build and the default suite on every push to `main` and on every pull request.

## What is covered

- `api.auth` register validation, cookie flags, duplicate names, wrong passwords, logout invalidation, the 401 wall on every protected route, validate-topic previews.
- `api.roadmap` topic validation and gate rejection with suggestions, admin 403, owner-only access from other accounts, toggle round trip with timestamps, activity counts, delete, learner lockout from admin endpoints, admin aggregates and trace visibility.
- `api.generation` (opt in) module count 5 to 12 with unique titles, guide structure (v3, sources on wikipedia.org, worked example 2 to 5 steps), idempotent regeneration, three oEmbed checked videos, five course deep links, quiz shape and pass mark, banana rejection by the judge.
- `ui` landing links, auth tabs and server errors shown inline, protected routes redirecting to the form with the destination remembered (and a crafted next kept inside the app), the not found page, sign in to dashboard, sign out clearing the session, roadmap cards with progress, the gate's message in the create box.
- `ui.learning` a check from the first question to a saved pass, missed questions coming round again, a pass the server did not save, practising a finished module, the finished roadmap, the order of the dashboard, a check left and resumed at the same question, starting it again, a pass kept until it is saved, colours that only show a state, the line that says AI wrote the guide.
- `ui.review` a full review from the dashboard to the last answer, a wrong answer leading back to its guide, answers the server did not save, a second sitting, and nothing to review.
- `ui.look` the icon that a topic brings, picking an icon and a colour, the same look on every page, leaving without saving, and a look the server did not save.
- `ui.steady` a double tap on an answer, a check written after the learner has left, signing out without a connection, the back button on the icon picker and the delete dialog, the one field at fault turning red, and a home page whose cards do not move while it loads, and cancelling a roadmap that takes long.
- `ui.keep` covers the recovery code for a new account, setting a new password with it, generating a new code in the settings, saving every guide for offline use and reading it without a connection, and saving the rest after the limit is reached.
- `ui.recovery` the delete dialog, Retry after a failed load, a saved copy without a connection, an ended session, sign out clearing the device, page titles.
- `ui.generation` (opt in) one learner journey, dashboard to roadmap to module, guide and worked example render, quiz answered from the stored keys, pass, complete and continue, Done and Up next chips back on the roadmap.
- `mobile` 390 px width, no horizontal overflow on any page, every tab, the bar inside a module, closing a daily review with the back button, the icon picker inside the screen, every question on screen with its explanation, and how to continue after leaving a passed check.

Roadmaps that need no model are inserted straight into the instance database by the tests, which is why `node:sqlite` appears in the fixtures.
