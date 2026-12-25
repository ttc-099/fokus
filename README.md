# FOKUS

FOKUS turns any topic into a learning roadmap of 5 to 12 modules and takes you through it one module at a time. Each module has a short study guide grounded in Wikipedia research, verified YouTube videos and course links, a worked example and a quiz. You mark modules done as you go, and the dashboard keeps your place.

## Start here

| | |
|---|---|
| Live app | [gateway-hermes.tail62f36e.ts.net/fokus](https://gateway-hermes.tail62f36e.ts.net/fokus), sign in with the demo learner `learner1` / `fokus123` or create your own account |
| Android app | [Download the APK](https://github.com/ttc-099/fokus/releases/latest/download/fokus.apk), a Capacitor shell around the live web app, built by GitHub Actions on every app change |
| Pitch deck | [fokus-pitch-deck.pdf](docs/pitch/fokus-pitch-deck.pdf) in this repo, or the [original Canva deck](https://www.canva.com/design/DAGvq1zD1Iw/HU_JbNEXYYWzOLt2WvFHTg/edit?utm_content=DAGvq1zD1Iw&utm_campaign=designshare&utm_medium=link2&utm_source=sharebutton) |
| Built with | React 19, TypeScript, Vite 7, a Python standard-library backend, SQLite, the Groq API (gpt-oss-20b), Wikipedia and YouTube |

![Dashboard](docs/screenshots/1-dashboard.png)

## What it does

1. Type a topic and press **New roadmap**. The model researches the topic on Wikipedia and writes a roadmap whose length follows the topic's real scope, so a narrow skill gets 5 modules and a broad field gets 12. The **Try** chips fill the box with example topics. Selecting **Cancel** stops a roadmap while it is being written, and the server saves nothing.
2. Reject topics that cannot be taught. A nonsense scorer and a Wikipedia check stop keyboard mash, and a small model judge stops real words that are not subjects, such as banana. Both refusals come back with did-you-mean suggestions.
3. Open a module and get a guide. The guide is 150 to 220 words of tutor-style prose plus a worked example with numbered steps, written from two Wikipedia extracts on the module's title. The sources are listed under the guide. A line above every guide states that AI wrote it and that it can be wrong.
4. Watch and read further. Each module carries three YouTube videos found by search, ranked by title overlap with the module and checked for existence through oEmbed, plus five course search links to Coursera, Udemy, Khan Academy, freeCodeCamp and YouTube. No title is invented by the model.
5. Take the check. **Start the check** writes three to five questions from the saved guide and the video titles, with recall, apply and trap questions. They come one at a time with the reason after each answer, and only the missed ones come round again. A score of two thirds marks the module as done and offers the next one. A check that is left keeps its answers on the device and continues at the same question until it is passed or the learner signs out.
6. Track progress. The roadmap shows a progress bar, Done and Up next chips, and a button to start or continue with the next module. The roadmap studied last is the one the dashboard offers to resume. The dashboard has a five-week activity calendar in the learner's own time zone and a count of modules done this week.
7. Remember it. **Daily review** brings back the questions from a finished module the next day, and then after 3, 7, 14, 30 and 60 days as long as they are answered correctly. A question answered wrong comes back the next day. One sitting has at most ten questions and uses no model calls.
8. Set the appearance of a roadmap. Each topic receives a 3D icon matched to its words and one of eight colours. The pencil on the roadmap banner opens a picker with 123 icons, a search box and the colours. The selection is saved with the account, so it appears on every device.
9. Save a copy on the phone. **Save offline** stores a roadmap in the browser and writes every missing guide one after another so each module can be read without a connection. If the limit on AI calls is reached, the page shows how many guides are saved, and **Save the rest** resumes later. A service worker precaches the app shell, and the APK wraps the same pages for Android. Videos and new checks require a connection.
10. Recover an account without the password. A new account receives a recovery code, which is shown once and stored only as a hash. **Forgot your password?** on the sign-in page accepts the code and a new password, issues a new code and signs out every other device. An account created before recovery codes existed can generate one in Settings with its password.
11. Run an instance. Admin accounts get a read-only console with users, roadmaps, tokens used, estimated spend and gate rejections. Admins never see the learner pages, and the backend refuses roadmap creation for them.

## The screens

| | |
|---|---|
| ![Dashboard](docs/screenshots/1-dashboard.png) **Dashboard.** The continue-learning card picks the started roadmap and its next module, **Resume** opens it, the create box turns a topic into a roadmap with **New roadmap**, and the cards below show each roadmap's progress and next module. | ![Roadmap](docs/screenshots/2-roadmap.png) **Roadmap.** One row per module on a progress rail. **Done** and **Up next** chips sit in the header, the open module lists its videos and its check, and **Continue with module N** jumps to the next one. |
| ![Module](docs/screenshots/3-module.png) **Module.** A three-step page. **Watch** embeds the verified videos, **Read** shows the guide and its worked example, and **Check** asks a few questions, and passing them marks the module done. | ![Phone](docs/screenshots/4-phone.png) **Phone.** Tabs at the bottom lead to Home, Review, New and Roadmaps. Questions take the whole screen and give the reason after each answer. |

## How it works

The backend is one Python file with no framework. It stores users, sessions and roadmaps in SQLite, and each roadmap row holds its modules as JSON with the generated guide, videos and quiz, so every model call happens once and is served from the database afterwards.

A roadmap is one model call with Wikipedia research on the topic. A guide is one call with Wikipedia research on the topic and the module title, a video list is scraped from YouTube search and verified, and a quiz is one call from the saved guide and the video titles. Nothing reads inside a video, so the grounding is by title, not by transcript.

Accounts use scrypt password hashes and HttpOnly session cookies. The AI endpoints are rate limited per IP, and the topic gate counts every rejection for the admin console.

## Repository layout

- `src/` is the React app, with the dashboard, roadmap, module, settings and admin pages under `src/pages/` and the API client in `src/services/api.ts`. The icons are Fluent Emoji by Microsoft under the MIT licence, and the licence notice is stored in `public/icon-license.txt`. Google Sans is licensed under the SIL Open Font License, and the licence text is stored in `public/font-license.txt`.
- `server.py` at the root is the deployed backend, and `ARCHITECTURE.md` and `PRODUCT.md` describe the pipeline and the product decisions.
- `tests/` holds the backend tests, which replace the model, Wikipedia and YouTube with fakes, and `e2e/` holds the browser tests. Both run on every push through `.github/workflows/app.yml`.
- `docs/pitch/` holds the rebuilt pitch deck with its slides and the script that renders them, and `docs/screenshots/` holds the images on this page.
- `.github/workflows/android.yml` builds the APK and attaches it to the rolling `android-latest` release.
- `multimodal_rag/` is the multimodal slide search package with its own README, tests, sample deck and CI workflow.

## Multimodal slide search

`multimodal_rag/` is a companion experiment that lets a study question find the right lecture slide even when the slide is a diagram with no selectable text. It reads every page of a PDF two ways, as overlapping text chunks embedded with `all-MiniLM-L6-v2` and as a rendered picture embedded with CLIP, stores both in ChromaDB and fuses the two rankings. On a 20-question benchmark over a 10-slide sample deck the fused search ranks the right slide first for 18 questions, against 16 for CLIP alone and 10 for text alone. The architecture, the benchmark and the plain-language notes are in [multimodal_rag/README.md](multimodal_rag/README.md).

## Honest limits

The live URL is a personal Tailscale funnel on a home gateway, so it can be slow or briefly down, and it is not a public-beta host. The free model tier caps generation at 20 AI calls per 10 minutes per address and 300 per day for the whole instance, so a busy testing session will hit a wait. Roadmaps are private to their owner, there is no sharing, and the activity calendar only started recording when the feature shipped.

Questions or feedback, write to sherianne.sactt@gmail.com.
