---
version: 1
slug: "app-shell"
primary_target: "app-shell"
related_targets: ["src/App.tsx","src/pages/Dashboard.tsx","src/pages/RoadmapView.tsx","src/pages/ModuleView.tsx"]
---

# Surface brief: app shell (dashboard, roadmap, module, login, landing, settings, admin)

## Scope and visitor mode
Whole app UI. Operate mode for the signed-in surfaces, Persuade for the landing page (secondary). Owner pinned the world on 2026-12-19: look like a Google app, specifically Google Classroom (Material 3), attractive and easy to read. The earlier white-and-blue edtech shell is replaced, not polished.

## Audience, job, action
A learner managing their roadmaps: create one, open it, study a module (guide, video, courses), pass the check, mark progress. Every visit starts at "what do I learn next?". An admin also reads the console for usage and recent roadmaps.

## Direction contract
THESIS: FOKUS as a Google Workspace app. The shell, controls and density are Material 3 at Classroom's craft level, and the per-module colours do the one expressive job as banners, chips and track nodes. It refuses the edtech dashboard of white cards on a cool canvas with a blue accent.
OWN-WORLD: Google grey canvas #f0f4f9 under white cards with 1px outline-variant and 12px corners. Navigation drawer with pill active indicator in #d3e3fd. Google blue #0b57d0 for filled buttons and the FAB, #c2e7ff secondary-container for tonal chips and the continue card. Figtree for titles, Roboto for everything else. Module banners in saturated Google hues with white text (amber takes dark text), tonal chips from the matching container pairs.
STORY: top bar names the page and shows the account. The drawer lists My roadmaps, Settings and every roadmap with its hue dot. The dashboard leads with the next module to continue, then the Classroom-style roadmap cards with their banner, next module and progress, the create field beside them, and an activity card. A roadmap opens to the vertical track of coloured nodes and lesson cards. A module opens as a reading page with the Watch, Read and Check sections. Progress is visible everywhere and survives refreshes.
FIRST VIEWPORT (1440px): 64px top bar, 256px drawer, canvas of white cards on #f0f4f9. Main column: title "My roadmaps" in the top bar, a tonal continue card, then roadmap cards in an auto-fill grid of 280px minimum, each with a 96px hue banner carrying the title and a progress chip, a next-module line and a 4px linear track. Right column 320px: the create card with the filled text field, assist chips and a filled "New roadmap" button, and the activity card with a labelled 35-day grid. On phones the drawer becomes a modal bottom sheet, cards stack, and a FAB labelled New roadmap sits bottom right.
FORM: canon Google Classroom (owner-pinned), position 1 of 1; seed: none (unavailable).
FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance.

## Constraints
- Light theme only (owner-confirmed). Keep the per-module colours (owner-confirmed).
- Playwright hooks stay: .roadmap-card, .cell-name, .row-state, .course-toggle, .section-card, .worked-steps, .quiz-question, .quiz-opt, .quiz-score, .gate-chip, the alertdialog named topic check, the textbox named Topic to learn, the New roadmap button, the Sign out control, the Watch Read Check headings.
- No emoji, no middle dots, no fake content, no explainer captions, no count labels beside filterable surfaces. Body text 14 to 16px, nothing under 12px.

## Unresolved decisions
- A Calendar-style view of activity is deferred until it has a real function beyond the grid.
