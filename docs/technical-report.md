# FOKUS technical report

## Summary

FOKUS is a web application that turns a topic into a learning roadmap with study guides, worked examples, videos and comprehension checks. A learner types a topic and the server checks that it is real. A small open weight language model then writes between five and twelve modules grounded in Wikipedia research [3], and each module gets a guide, a worked example and a quiz the first time it is opened. The whole backend is the Python standard library and one SQLite file. The frontend is a React single page application that also installs as an Android app. The report reviews the related work, describes the architecture and every engineering decision behind it, shows the interface, explains how the system was tested, and states where it stops.

## Problem and scope

A student who wants to learn a new subject has to piece the path together from search results. One to one tutoring produces far better outcomes than classroom instruction [14], and a tutor is not available to most learners. FOKUS gives the path in one request and then fills each step with material sized to a single sitting. The product constraints shaped the engineering more than the features did. The server runs on a single small gateway machine with no package manager access, so the backend uses only the standard library. The model budget is the free tier of one hosted provider, so every call is counted, retried and traced. The app is used on a phone as often as on a laptop, so every surface has a phone layout and an installable build.

## Literature review

Large language models entered education research first as a subject of caution. Kasneci and colleagues catalogued the opportunities and the risks for teaching and assessment and concluded that the risks need engineering rather than prohibition [1]. Yan and colleagues reviewed the practical and ethical challenges systematically and found that grounding, transparency of limits and human oversight recur in every deployed system [2]. FOKUS takes the three findings as requirements. Every model call is grounded in retrieved text, every limit is stated in the interface, and the learner decides what to study next.

Retrieval augmented generation supplies the grounding. Lewis and colleagues showed that a model performs far better on knowledge intensive tasks when the relevant documents are placed in the prompt than when it relies on its parameters alone [3]. FOKUS uses the Wikipedia API as the retriever and inlines three intro extracts into the module builder and two into every guide. The amount is kept small on purpose. Liu and colleagues found that language models use information at the start and the end of a long context far better than information in the middle [4], so a short research block is more useful than a long one.

Hallucinated structure is the second failure mode. Chain of thought prompting improved reasoning on multi step problems [11], and later work showed that a model asked to verify its own output catches many of its own errors [5]. FOKUS applies the idea at the structural level only. A validator stage checks the module count and repairs the roadmap once when the model stopped short, and the quiz validator drops any question that misses a field. Claims inside the prose are not verified, which the limits section records.

The learning design follows three results from instructional research. Worked examples reduce cognitive load for beginners compared with problem solving from the start [15], so every guide carries a worked example with steps and a warning about a common mistake. A taxonomy of educational objectives separates recall from application [9], so every quiz labels its questions as recall, apply or trap and asks for at least one of each kind. Self regulated learning improves when a learner can see progress and choose the next step [10], so the dashboard shows the next module of every roadmap and keeps the roadmap open for the learner to pick.

On the engineering side, the authentication follows the OWASP session management guidance [13] with an opaque token in an HttpOnly cookie and scrypt as the key derivation function [7]. The interface follows the Web Content Accessibility Guidelines at level 2.2 [8], with focus visibility, target sizes and reduced motion. The tests follow the practice of end to end browser automation against an isolated instance [12].

:::wide
| Line of work | Finding that shaped FOKUS | Where it appears |
|---|---|---|
| Language models in education [1], [2] | Grounding, stated limits and learner control | Research block, retry states, open roadmap |
| Retrieval augmented generation [3], context use [4] | Retrieved text in the prompt, kept short | Wikipedia researcher stage |
| Self verification [5], reasoning prompts [11] | Structural validation and one repair | Validator stage, quiz validator |
| Worked examples [15], objectives [9], self regulation [10] | Example per guide, question kinds, visible progress | Module page and dashboard |
| Session management [13], key derivation [7] | Opaque cookie tokens, scrypt | Accounts |
| Accessibility [8], end to end testing [12] | Focus rings and targets, isolated instance | Frontend and Playwright suite |
:::

## System architecture

The browser runs a React 19 single page application built with Vite. It talks to one Python process over a small JSON API. That process owns a SQLite database and makes three kinds of outbound requests, to the Groq inference API, to the Wikipedia API and to YouTube. There is no other service, queue or cache.

:::wide
![The browser talks to one Python process over a JSON API. The process owns SQLite and makes three kinds of outbound request.](figures/fokus-architecture.png){w=170}

| Component | Technology | Responsibility |
|---|---|---|
| Frontend | React 19, React Router 7, TypeScript, Vite | Seven pages, one shared stylesheet set, offline copies in localStorage |
| Backend | Python 3 standard library `http.server` | Accounts, rate limits, generation pipeline, static file serving with a single page fallback |
| Database | SQLite through the `sqlite3` module | Users, sessions, roadmaps with module and trace JSON, counters |
| Model | `openai/gpt-oss-20b` on Groq, a 21 billion parameter open weight model with a reasoning budget [6] | Topic judgement, module writing, study guides, quizzes |
| Research | Wikipedia `action=query` API | Search and intro extracts that ground every model call |
| Video | YouTube results page scrape plus oEmbed verification | Three real videos per module with no API key |
:::

The server opens one SQLite connection per request. The standard library driver serialises writers at the file level, and the request rate is low enough that this is simpler and safer than a connection pool. The static file handler subclasses `SimpleHTTPRequestHandler` so that unknown paths without a file extension return `index.html`. That one rule lets deep links like `/fokus/roadmap/13/m/2` survive a refresh behind a subpath mount.

:::wide
| Method and path | Purpose |
|---|---|
| `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout` | Accounts and sessions |
| `GET /api/me` | The signed in user and the admin flag |
| `POST /api/validate-topic` | The topic gate with suggestions |
| `POST /api/roadmaps` | Generate a roadmap |
| `GET /api/roadmaps`, `GET /api/roadmaps/:id` | List roadmaps, load one with its trace |
| `POST /api/roadmaps/:id/detail`, `/quiz`, `/resources`, `/toggle` | Guide, quiz, videos and completion on demand |
| `GET /api/activity`, `GET /api/metrics`, `GET /api/admin/stats` | Activity calendar, model metrics, admin overview |
:::

## Accounts, sessions and limits

Passwords are hashed with scrypt using a 16 byte random salt and the parameters n 16384, r 8, p 1 [7], and the stored form is the salt and the digest joined by a dollar sign. Verification recomputes the digest and compares it with `hmac.compare_digest`. A session is an opaque token of 32 random bytes generated with `secrets.token_urlsafe`, stored in an HttpOnly cookie and in a `sessions` row that expires after 30 days. Every request looks the token up with a join to the user row, so a deleted user loses access at once.

Three rate limits protect the free model budget and the sign in form. Each source address may start 20 generations in 10 minutes, the whole deployment may start 300 in a day, and each address may attempt 15 sign ins or registrations in an hour. The limits are sliding windows kept in memory as deques per key. The address comes from `X-Forwarded-For` because the funnel proxy terminates the connection. An in memory window resets when the process restarts, which the tests work around by starting a fresh server.

Two names listed in the `FOKUS_ADMIN` environment variable receive the admin flag at start up, and the schema migration that added the flag column still runs so older databases upgrade in place. Admins see an overview with the generation trace of every roadmap and account wide metrics. They cannot create roadmaps, because the admin page replaces the dashboard for them.

## The topic gate

Keyboard spam and single everyday objects should never reach the model. The gate runs three checks in order and fails open at each one. The first check scores each token of the topic against five patterns. A total under three passes and a total of two or more goes to the second check.

| Pattern in a token | Points |
|---|---|
| A run of four characters along a keyboard row such as `asdf` | 3 |
| The same character four times in a row | 2 |
| A periodic repeat such as `abcabcabc` | 3 |
| Shannon entropy under 2.3 bits over six or more letters | 2 |
| Four or more letters with no vowel, unless the token is a known acronym such as `html` or `k8s` | 3 |

The second check asks Wikipedia whether any returned title shares a word with the topic. Real words have articles and key spam does not. If Wikipedia is unreachable the check returns true, so a network fault never blocks a real learner. When the topic fails, the gate searches Wikipedia with the most real looking token, or with prefixes of a long token when the spam is glued onto a real word such as `pythonsdfg`, and returns up to three suggestions the learner can pick instead.

The third check is a small model call that decides whether a real word is a learnable subject. Guitar passes and banana is refused with suggestions. This judge also fails open, and the whole gate answers in well under a second because the heuristic does most of the work.

## The generation pipeline

A roadmap is produced by three named stages that run in sequence inside one request. Each stage is timed and every model call it makes is recorded against it, so the stored trace is a list of stages that each own their calls.

:::wide
![A roadmap moves from the topic gate through the researcher, the builder and the validator into a stored roadmap. HTTP errors on the builder call retry with a growing sleep.](figures/fokus-pipeline.png){w=170}
:::

The researcher calls Wikipedia twice. The first request searches the topic and returns up to three titles, the second fetches the plain text intro of those titles in one request, and each extract is cut at 600 characters. This stage makes no model call and is the cheapest part of the pipeline.

The builder sends one request to the model. The system instruction demands strict JSON. The user instruction asks for between five and twelve modules sized to the real scope of the topic, each with a title of at most six words and two sentences of content. The research extracts are inlined into the prompt as a grounding block. The request uses `max_tokens` 4000 and no `response_format`, because the provider's JSON mode rejects the reasoning output of this model family intermittently.

The validator checks the module count. Between five and twelve passes through unchanged. Anything else appends a repair turn to the same conversation that states the count it produced and asks for the full roadmap again, and the model regenerates once. Titles are cut at 60 characters and content at 400 before storage.

Parsing the model output is defensive by design. Markdown fences are stripped, then the parser takes the substring from the first opening brace to the last closing brace and decodes that. If no brace pair exists the call raises, the wrapper appends a message that demands only a JSON object and retries. HTTP errors 429, 500, 502 and 503 are retried with a growing sleep of two, five and eight seconds. Any other status propagates at once.

The measurements below come from the three traced roadmaps in the live database. They are a small sample and they are reported as such.

| Stage | Wall time | Model calls |
|---|---|---|
| Researcher | 0.7 to 1.0 s | 0 |
| Builder | 2.2 to 2.6 s | 1 |
| Validator | 0 ms when the count is valid | 0, or 1 after a repair |

A single model call carries about 1,900 tokens of prompt and completion together. At the indicative prices in the code of 0.05 dollars per million prompt tokens and 0.10 per million completion tokens that is about 0.00018 dollars a call.

## Module content on demand

A module's material is generated the first time a learner opens it and stored on the roadmap row afterwards. Reopening a module serves the stored copy in about a millisecond, which a fix in December 2026 put in place after the detail action was found to regenerate the guide on every call.

The guide request asks for two or three paragraphs of 150 to 220 words with no lists or headings, plus a worked example with a setup line, three to five numbered steps, a result line and a warning about a common mistake. The prompt is grounded in two Wikipedia extracts found by searching the topic and the module title together. When that search returns nothing the server falls back to the topic alone, a fix that came out of the test suite when a module came back with an empty source list. Steps are stripped of any numbering the model adds because the interface numbers them, and a worked example with fewer than two steps is discarded.

The quiz request receives the guide text and the titles of the videos the learner watched, and asks for three to five questions that each target one concept. Each question carries a kind of recall, apply or trap, four options of under 90 characters, the index of the answer and a one sentence explanation. The server validates every question and drops any that misses a field. The pass mark is two thirds of the questions asked, rounded up, with a floor of two.

The frontend stores guides and quizzes in `localStorage` as they are generated. A learner who loses the connection can still open every module they have already visited, and the interface shows one offline banner under the top bar.

## Video and course discovery

Videos come from a scrape of the YouTube results page with a browser user agent, which needs no API key. The HTML is split on the literal `videoRenderer":{` marker and the fields are read from each chunk, because a lazy regular expression over the whole page matched nothing. Every candidate is then verified through the oEmbed endpoint, and a video that cannot be embedded or has been removed fails that check and is dropped. Three verified videos are stored per module. Course links are deterministic search deep links on Coursera, Udemy, Khan Academy, freeCodeCamp and YouTube, never invented course slugs. The approach follows one rule, only scraped and verified content is shown, because an invented identifier renders as a broken embed.

## Interface

The interface is seven pages served by one router. The dashboard lists roadmaps as cards with a coloured banner, a progress chip and the next module. The roadmap page shows the module track with a pill per module and a course outline. The module page has a hero in the module colour, three section cards for the video, the guide and the quiz, and a previous and next pair at the bottom. Settings and the admin overview complete the set.

:::wide
![The signed in dashboard with the continue card, the five week activity calendar, the roadmap cards and the create card with its suggestion chips.](figures/1-dashboard.png)

![The roadmap page with the module track. Finished modules carry a check, the current module a ring, and the course outline lists every module with its progress.](figures/2-roadmap.png)

![The module page with the hue hero, the Watch, Read and Check chips and the video section. The guide and the quiz follow below.](figures/3-module.png)
:::

:::wide
| Page | What the learner does there | Hooks the tests rely on |
|---|---|---|
| Landing | Reads what the app does and watches a labelled sample roadmap replay | `h1`, both sign in and create buttons |
| Sign in and create | Enters a name and a password, sees the server error inline | Segmented tabs, outlined fields, password toggle |
| Dashboard | Resumes a roadmap, starts a new one from a topic or a suggestion chip | `.roadmap-card`, the create form, the topic check alert dialog |
| Roadmap | Picks the next module, reads the track and the outline | `.cell-name`, `.row-state.next`, the course toggle on phones |
| Module | Watches, reads the guide and the worked example, takes the check | Section headings, `.quiz-opt` radios, the complete button |
| Settings | Reads the instance facts, clears progress, signs out | `.setting-card`, the delete button |
| Admin | Reads the usage chart, the user table and the generation traces | `.admin-table`, the trace toggle |
:::

The visual system was rebuilt twice. The first rebuild moved the app to Material 3 in the Google theme. A second pass in December 2026 fixed the layout problems that screenshots exposed. A menu button showed on desktop, the password toggle sat outside its box, the activity grid left a hole under the cards, and stacked page padding made every page start at a different edge. Type is the system font stack, no font file is loaded, and the only breakpoint is at 860 pixels where the navigation drawer becomes a modal bottom sheet with a focus trap.

![The phone dashboard at 393 pixels wide. The drawer gives way to a menu button, the create card follows the continue card and the suggestion chips scroll sideways.](figures/5-phone-dashboard.png){w=62}

Accessibility is part of the component contract [8]. Every control shows a two pixel focus ring. The quiz options are real radio inputs inside a fieldset with a legend. Progress bars carry `role` and aria value attributes, the topic check appears as an alert dialog, and generation progress is announced through a live region. Reduced motion removes every transition.

## Tracing and metrics

Every model call records the model name, wall time in milliseconds, prompt tokens, completion tokens and completion tokens per second. The stage wrapper drains the call list after each stage, so the stored trace attributes each call to the researcher, the builder or the validator. Totals roll the trace up to calls, tokens, milliseconds, tokens per second and an indicative cost in dollars. A roadmap response carries its own trace and totals for admins, and the metrics endpoint aggregates every stored trace for the account.

## Testing

The test suite is Playwright [12] with 29 checks in the default run and four more behind a `GENERATION` flag. Every check runs against an isolated instance, a copy of the built frontend and the server on its own port with an empty database, never the live deployment. Each test creates its own client through a cookie jar and sends a unique `X-Forwarded-For` value, so the per address sign in limit never trips during a run. The limit itself is covered once from one fixed address, where the sixteenth attempt must answer 429.

:::wide
| Spec | Checks | What it proves |
|---|---|---|
| `api.auth` | 10 | Registration, login, logout, sessions, the rate limit and its reset |
| `api.roadmap` | 9 | Generation, ownership, validation, completion and the stored guide |
| `ui` | 8 | Sign in, the redirect round trip, the not found page, every protected route |
| `mobile` | 2 | The bottom sheet, its focus trap and the phone layout |
| `api.generation`, `ui.generation` | 4, opt in | A real learner journey with model calls and the topic gate |
:::

Expectations are computed from the data at run time, never typed in from memory. The activity test reads the completion timestamps the server returns and asserts that the day keys map to the right counts. The topic test sends an 81 character topic and expects 422, because the server cuts at 80 characters and then judges what is left. The generation tests build a real roadmap, walk a learner through a module and check that a nonsense topic opens the suggestion panel.

The suite found four real defects. A module came back with no sources when Wikipedia search missed. The detail action regenerated the guide on every call. A phone layout overflowed by up to 35 pixels on a wide table. A sign out followed by an immediate navigation could race the session clear. Each was fixed and now has a check.

## Security and privacy

The session cookie is HttpOnly [13] and every password is scrypt hashed with a per user salt. All SQL is parameterised. Model output is rendered as text nodes by React, never as HTML, so a guide cannot inject markup. The model sees nothing except the topic, public Wikipedia extracts and the titles of videos a learner watched, and no personal data leaves the server. The model key and the admin list are read from a file outside the served tree, and the served directory is a build output rather than a checkout.

## Performance and limits

The three generation stages take three to four seconds on the free tier, and the builder call takes most of that time. Opening a new module costs one guide call and one quiz call, each with a 45 second timeout, and the free tier returns 429 on bursts, which the retry loop absorbs but cannot remove. A generation blocked by that limit surfaces as an error with a retry button rather than an endless spinner.

The model is small and its output varies. Guides are grounded in at most three Wikipedia extracts, so a topic with thin coverage gets a thinner guide. The validator checks structure and not the truth of the prose, so a confident error inside a guide would pass. The quiz pass mark is a comprehension check, not an assessment, and nothing about a learner's progress leaves their own account.

## Known limitations and next steps

Rate limits live in memory and reset on restart. A roadmap cannot be edited after generation, and a module cannot be reordered. The Android build is a Capacitor wrapper around the same web code, so it depends on the server and only caches visited modules. The next pieces of work follow from the limits. A claim check against the retrieved extracts, in the style of chain of verification [5], would catch a confident error inside a guide. A retrieval step over course material would let a learner bring their own notes. A spaced repetition schedule would reuse the quizzes that already exist.

## References

1. Kasneci, E., Sessler, K., Küchemann, S., Bannert, M., Dementieva, D., Fischer, F., Gasser, U., Groh, G., Günnemann, S., Hüllermeier, E., Krusche, S., Kutyniok, G., Michaeli, T., Nerdel, C., Pfeffer, J., Poquet, O., Sailer, M., Schmidt, A., Seidel, T., Stadler, M., Weller, J., Kuhn, J., Kasneci, G. (2023). ChatGPT for good? On opportunities and challenges of large language models for education. Learning and Individual Differences, 70, 102274.
2. Yan, L., Sha, L., Zhao, L., Li, Y., Martinez-Maldonado, R., Chen, G., Li, X., Jin, Y., Xiao, Y., Lu, J., Gašević, D. (2024). Practical and ethical challenges of large language models in education. A systematic scoping review. British Journal of Educational Technology, 55(1), 90–112.
3. Lewis, P., Perez, E., Piktus, A., Petroni, F., Karpukhin, V., Goyal, N., Küttler, H., Lewis, M., Yih, W., Rocktäschel, T., Riedel, S., Kiela, D. (2020). Retrieval-augmented generation for knowledge-intensive NLP tasks. Advances in Neural Information Processing Systems, 33, 9459–9474.
4. Liu, N. F., Lin, K., Hewitt, J., Paranjape, A., Bevilacqua, M., Petroni, F., Liang, P. (2024). Lost in the middle. How language models use long contexts. Transactions of the Association for Computational Linguistics, 12, 157–173.
5. Dhuliawala, S., Komeili, M., Xu, J., Raileanu, R., Li, X., Celikyilmaz, A., Weston, J. (2023). Chain-of-verification reduces hallucination in large language models. arXiv 2309.11495.
6. OpenAI (2025). gpt-oss-120b and gpt-oss-20b model card. OpenAI, August 2025.
7. Percival, C. (2009). Stronger key derivation via sequential memory-hard functions. Proceedings of BSDCan 2009.
8. W3C (2023). Web Content Accessibility Guidelines (WCAG) 2.2. W3C Recommendation, 5 October 2023.
9. Anderson, L. W., Krathwohl, D. R. (2001). A taxonomy for learning, teaching, and assessing. A revision of Bloom's taxonomy of educational objectives. Longman.
10. Azevedo, R. (2005). Using hypermedia as a metacognitive tool for enhancing student learning? The role of self-regulated learning. Educational Psychologist, 40(4), 199–211.
11. Wei, J., Wang, X., Schuurmans, D., Bosma, M., Ichter, B., Xia, F., Chi, E., Le, Q., Zhou, D. (2022). Chain-of-thought prompting elicits reasoning in large language models. Advances in Neural Information Processing Systems, 35, 24824–24837.
12. Microsoft (2020). Playwright. Fast and reliable end-to-end testing. https://playwright.dev.
13. OWASP Foundation (2024). Session Management Cheat Sheet. OWASP Cheat Sheet Series. https://cheatsheetseries.owasp.org.
14. Bloom, B. S. (1984). The 2 sigma problem. The search for methods of group instruction as effective as one-to-one tutoring. Educational Researcher, 13(6), 4–16.
15. Sweller, J., Cooper, G. A. (1985). The use of worked examples as a substitute for problem solving in learning algebra. Cognition and Instruction, 2(1), 59–89.

## Repository map

| Path | Contents |
|---|---|
| `server.py` | The backend, about 1,250 lines of standard library Python |
| `src/` | React pages, components, services and stylesheets |
| `e2e/` | Playwright suite, the isolated instance runner and the screenshot audit |
| `docs/` | Screenshots, figures and this report |
| `PRODUCT.md`, `DESIGN.md`, `ARCHITECTURE.md` | Product scope, design system and the short architecture note |
