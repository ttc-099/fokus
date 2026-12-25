# DESIGN.md for FOKUS

A Google app for studying. The look is Material 3 in the Google theme, as in Google Classroom and Keep, with one expressive job given to colour. Each module takes a hue that follows it from the roadmap into the module page and the quiz.

## World

- Reference points. Google Classroom for the course cards and the drawer navigation, Google Keep for the search bar and the tonal cards, Material 3 for every control and for the state layers.
- Light theme is fixed. There are no dark tokens and no colour scheme switch, study time is daylight.
- One accent and eight module hues. The accent is Google blue and does navigation, primary actions and links. The hues paint only the roadmap banners, the chips and the track nodes, so colour always means a module.
- Surfaces are flat. Cards sit on a pale canvas with a hairline border and no shadow until they lift.

## Tokens

All tokens are CSS custom properties at the top of `src/index.css`, named after the Material 3 roles.

- Colour. `--primary` #0b57d0 with its container pair, `--secondary-container` #c2e7ff, `--tertiary-container` for the offline banner, `--error`, `--success` and their containers, `--surface` #ffffff, `--surface-low` #f8fafd as the canvas, `--surface-high`, `--surface-variant` for tonal rows, `--on-surface` #1f1f1f, `--on-surface-variant` #444746, `--outline` #747775 and `--outline-variant` #c4c7c5, `--state-hover` and `--state-press` as the state layers, `--scrim` for the phone sheet.
- Type. The system font stack for titles (`--font-title`) and for body and controls (`--font-body`), so San Francisco on Apple devices, Segoe UI on Windows and the platform face on Android. No font file ships with the app and none is downloaded. The scale is display 36, headline 24, title 20, title-small 16, body 14, label 12 with the Material line heights.
- Shape. `--r-xs` 4, `--r-sm` 8, `--r-md` 12 for cards and dialogs, `--r-lg` 16 for the continue card and the module hero, `--r-full` for chips and the search bar.
- Elevation. `--e1`, `--e2` and `--e3` are the three Google shadow levels, used by the top bar, the lifted card and the phone sheet. `--ease` is the Material emphasized decelerate curve, cubic bezier 0.2, 0, 0, 1, and every transition uses it for 120 to 400 ms.
- Layout. `--bar-h` 64 is the top bar, `--drawer-w` 256 is the navigation drawer, 860 px is the one breakpoint where the drawer becomes a bottom sheet.

## Shell

A 64 px top bar carries the brand, the roadmap search and the account menu. Below it a 256 px navigation drawer lists Home, the roadmaps with their hue dots, Settings and the admin console, with a pill indicator on the active row. Under 860 px the drawer hides behind the menu button and opens as a modal bottom sheet that traps focus and closes on Escape or on the scrim. One offline banner sits under the top bar and is the only offline notice in the app.

## Surfaces

- Landing. A Google style hero with the brand, one sentence of what the app does, two buttons, and a live path demo drawn as tonal rows. No marketing sections below the fold.
- Sign in. A centred card with segmented Sign in and Create buttons, outlined fields with floating labels, and an inline error under the form.
- Dashboard. A tonal continue card leads with the activity calendar beside it. Roadmap cards carry the module hue as a banner with the title, a progress chip and the next module. The create card sits beside the grid with assist chips for a faster start. On phones the create card comes straight after the continue card, so there is no FAB. A new learner sees only the create card, because there is nothing to continue or count yet.
- Roadmap. A Material head with the title, the progress ring and the meta, then the module track. Each node is a pill in the module hue and the current module has a tonal ring. The course outline below is a navigation list with a two line description and a clamp.
- Module. A hero in the module hue with the title and the count, the Watch, Read and Check steps as segmented chips, and the content in section cards. The check shows one question at a time with the reason after each answer, and the options are real radio inputs inside a fieldset with a legend. On phones one bar under the top bar carries the way back, the topic, the module number and the outline.
- Daily review. The same questions as in a module, with the module and topic shown above each question, and a result that links to the guides for missed questions. A card on the dashboard and a count in the drawer appear only when questions are ready.
- Settings and admin. Key and value tables, Google style data tables with hairline rows, segmented buttons for the windows, a tonal bar chart for usage, and chips for new, active and quiet users.

## Components

Buttons come in filled, tonal and outlined at 40 px. Chips are assist and filter chips at 32 px on desktop and 40 px on phones. Cards are 12 px radius with a hairline border and a state layer on hover. Fields are outlined with a floating label and a 44 px height on phones. Dialogs are 12 px radius with a scrim. Every control shows a 2 px focus ring in `--primary`.

## Motion

Cards lift with the state layer, the drawer slides with `--e2`, the phone sheet with `--e3`. Nothing animates for decoration. Reduced motion removes every transition.

## States

Empty states say what to do next in one sentence and offer the button. Load failures show an error and a Retry button instead of a spinner. Unknown routes show a Not found page with a link back. The activity grid and the progress ring are the only places that show counts, and both read their numbers from the server.
