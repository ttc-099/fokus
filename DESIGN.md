# DESIGN.md for FOKUS

A Google app for studying. The look is Material 3 in the Google theme, as in Google Classroom and Keep, with one expressive job given to colour. Each roadmap takes a hue that follows it from the dashboard into its module pages.

## World

- Reference points. Google Classroom for the course cards and the drawer navigation, Google Keep for the search bar and the tonal cards, Material 3 for every control and for the state layers.
- Light theme is fixed. There are no dark tokens and no colour scheme switch, study time is daylight.
- The system uses one accent and eight hues. Google blue is the accent for navigation, primary actions and links. Each roadmap has one hue, chosen by the learner or assigned by the app, which colours its continue card and its banners, including the banner of a module page. Modules have no hue of their own. On the track, in the outline and on number badges, only a state has a colour, green for done and blue for the module that is current or up next. Every other module is white or grey with an outline.
- Topic banners use the flat pale tone of their hue with near black text and one glossy 3D icon with a shadow in the same hue, with no gradient behind the icon. The text is always on the left and the icon on the right, as the owner requested. Both the roadmap page and the picker preview use this same banner. A title keeps its size until its longest word does not fit the line, then shrinks to that word, down to 17 px. On a phone, the icon also becomes smaller when a topic has a very long word. A banner never holds more than one icon. Banner icons are Fluent Emoji, and no other icon style is mixed into a banner.
- Surfaces are flat. Cards sit on a pale canvas with a hairline border and no shadow until they lift.

## Tokens

All tokens are CSS custom properties at the top of `src/index.css`, named after the Material 3 roles.

- Colour. `--primary` #0b57d0 with its container pair, `--secondary-container` #c2e7ff, `--tertiary-container` for the offline banner, `--error`, `--success` and their containers, `--surface` #ffffff, `--surface-low` #f8fafd as the canvas, `--surface-high`, `--surface-variant` for tonal rows, `--on-surface` #1f1f1f, `--on-surface-variant` #444746, `--outline` #747775 and `--outline-variant` #c4c7c5, `--state-hover` and `--state-press` as the state layers, `--scrim` behind dialogs.
- Type. Google Sans is set for titles (`--font-title`) and for body and controls (`--font-body`) in weights 400 to 700. Two font files ship with the app, 36 KB for Latin and 22 KB for extended Latin, and nothing is fetched from another server. Other scripts, such as Chinese, use the system font of the device. Banner titles are bold with slightly tight letter spacing. The scale is display 36, headline 24, title 20, title-small 16, body 14, label 12 with the Material line heights.
- Shape. `--r-xs` 4, `--r-sm` 8, `--r-md` 12 for cards and dialogs, `--r-lg` 16 for the continue card and the module hero, `--r-full` for chips and the search bar.
- Elevation. `--e1`, `--e2` and `--e3` are the three Google shadow levels, used by the lifted card and the dialogs. `--ease` is the Material emphasized decelerate curve, cubic bezier 0.2, 0, 0, 1, and every transition uses it for 120 to 400 ms.
- Layout. `--bar-h` 64 is the top bar, `--drawer-w` 256 is the navigation drawer, 860 px is the one breakpoint where the drawer gives way to the tabs.

## Shell

On a wide screen, a 64 px top bar holds the brand and the account. Below it sits a 256 px navigation drawer with the sections, the roadmaps with their hue dots and the account, using a pill indicator on the active row. A phone has no top bar and no menu button. Four tabs at the bottom lead to Home, Review, New and Roadmaps. Each page starts with its own large title, and the account initials on Home open the settings. Inside a module, a single bar replaces the tabs and shows the way back, the topic, the module number and the outline. Quizlet and Material 3 are the references for the tabs. One offline banner sits above the page and is the only offline notice in the app.

## Surfaces

- Landing. A wide screen shows a Google style hero with the brand, one sentence stating what the app does, two buttons and a live path demo drawn as tonal rows. A phone fits everything on one screen without scrolling, with three topic cards, the same headline and the two buttons at the bottom.
- Sign in. A centred card with segmented Sign in and Create buttons, outlined fields with floating labels, and an inline error below the form. For a new account, the recovery code appears on a separate page before the app opens, in large monospace letters with a button to copy it.
- Dashboard. The continue card appears first in the hue of its roadmap, with the activity calendar beside it. Each roadmap card uses its own hue as a banner with the title, a progress chip and the next module. The create card sits beside the grid with assist chips for a faster start. While a roadmap is being written, a panel names the current step and includes a **Cancel** button. After cancelling, the topic remains in the box. On a phone, the continue card sits on top of a card stack, the other roadmaps appear as short rows, the activity calendar shows this week until five weeks are requested, and the create box has its own tab. A new learner sees only the create card, because there is nothing to continue or count yet.
- Roadmap. A Material head with the title, the progress bar, the date and the icon, then the module track. Each node is a circle that is white with an outline, solid blue for the module that is up next, and green with a check once done. The course outline below is a navigation list with a two line description and a clamp.
- Icon and colour. The picker opens as a bottom sheet on a phone and a dialog on a wide screen. The banner at the top previews the selection, icons matching the topic appear first and no changes apply until Save.
- Module. A hero in the roadmap hue with the title and the count, the Watch, Read and Check steps as segmented chips, and the content in section cards. A check that was left shows the question where the learner stopped, with **Continue the check** as the main button and **Start again** beside it, or below it on a phone. A small grey line above the guide states that AI wrote it and points to the sources when there are any.
- Questions. Module checks and daily reviews show one question at a time, with the reason shown after each answer. The options are real radio inputs inside a fieldset with a legend. On a phone, they fill the whole screen, with a cross to leave, the progress beside it, the question on a card, and a green or red panel at the bottom with the reason and the next step. The back button of the phone closes them. The result shows one small card for each question.
- Daily review. This covers questions from finished modules, with the module and topic shown above each one, and ends with a result that links to the guides for missed questions. A card on the dashboard and a count in the drawer or on the tab appear only when questions are ready. On a phone, the tab first shows how many questions are ready.
- Settings and admin. Key and value tables, Google style data tables with hairline rows, segmented buttons for the windows, a tonal bar chart for usage, and chips for new, active and quiet users.

## Components

Buttons come in filled, tonal and outlined at 40 px. Chips are assist and filter chips at 32 px on desktop and 40 px on phones. Cards are 12 px radius with a hairline border and a state layer on hover. Fields are outlined with a floating label and a 44 px height on phones. Dialogs are 12 px radius with a scrim. Every control shows a 2 px focus ring in `--primary`.

On a phone, buttons and the colours of the picker are at least 44 px high and wide, and chips are 40 px high. Text written by a learner or the model can contain a very long word, so every title and description may break inside a word before leaving its box.

A new page takes keyboard focus. A dialog keeps focus inside itself, closes with Escape, and cannot be closed while saving or deleting. The dialogs of a roadmap page also close with the phone's back button.

## Motion

Cards lift with the state layer. On a phone a pressed button shrinks a little, and the next question slides in from the right so that it reads as a new card. Nothing animates for decoration. Reduced motion removes every transition.

## States

Empty states say what to do next in one sentence and offer the button. Load failures show an error and a Retry button instead of a spinner. Unknown routes show a Not found page with a link back. The activity grid and the progress ring are the only places that show counts, and both read their numbers from the server.
