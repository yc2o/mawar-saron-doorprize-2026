# Doorprize Natal GPdI Mawar Saron 2026

A raffle website that draws door prize numbers at a Christmas event. It is plain HTML, CSS and JavaScript, with no build step and no dependencies.

Live address, served by GitHub Pages: https://yc2o.github.io/mawar-saron-doorprize-2026/

## Features

- A number range from 0 to 999999 (1 to 180 by default).
- The winner is drawn with `crypto.getRandomValues` and rejection sampling, so every eligible number has the same chance (`js/numbers.js`). Stop timing, spin time and design do not influence the number.
- Excluded numbers are typed as single numbers and ranges. Overlapping and adjacent entries are merged.
- The draw stops by itself after 3 to 30 seconds (8 by default). In manual mode it spins until Stop is pressed.
- A drawn number stays in the draw unless "Exclude this number" is pressed in the winner popup.
- A history of drawn numbers with their time and status.
- Ten designs: Stained glass, Plain, Falling Star, Capsule Machine, Christmas Gifts, Station Board, Snow Globe, Christmas Tree, Candlelight and Advent Calendar.
- One design, or a random design for each draw, opened with an animated change.
- Eight colour palettes, or your own colours.
- An event title of up to 3 lines, and six fonts for the title and digits.
- Celebration effects: confetti, fireworks, rose petals, snow and stars.
- Spin sounds, celebration music and sound effects generated in the browser with the Web Audio API.
- Indonesian (default) and English interface.

## Running it

Open `index.html` directly in the browser, or serve the folder with any static server. It works without an internet connection, because all scripts, styles and fonts are in the folder.

It was tested with current Chrome.

To draw, press the Spin button, or press Space or Enter. In manual mode, press it again to stop. The buttons on the page mute the sound, switch to full screen and open the settings.

## Before an event

| Step | Reason |
| --- | --- |
| Use one tab only. | All tabs share one set of saved data. A tab that falls behind locks and offers only Reload, and a tab opened at the moment of a draw can overwrite the history, so that number is missing from it. |
| Run one trial draw with sound. | It confirms that the speakers work and that the volume suits the room. Browsers start sound only after a click or key press. |
| Connect the projector, then click every design once in the settings (with "One design" selected). | The first appearance of Station Board and Christmas Gifts can wait a few seconds while the graphics card prepares them. |
| Check the range and the excluded numbers. | The settings show how many numbers are in the draw. |
| Clear the history after the trial draw, and check that the trial number was not excluded. | The history then lists only real winners. Clearing the history does not remove exclusions. |
| With Falling Star, prefer a dark palette. | The design is a night sky. |

Settings, exclusions and history are stored in `localStorage`, which belongs to one browser and one address. The local file and the GitHub Pages site therefore do not share them. Set up and run the event from the same one.

## Exclusion format

Separate entries with commas, semicolons, spaces or new lines. A range uses a dash.

| Typed | Excluded |
| --- | --- |
| `7, 12, 25` | 7, 12 and 25 |
| `1-10, 15` | 1 to 10, and 15 |
| `50 - 40; 45-60`, then `61` on a new line | 40 to 61 (a reversed range is accepted, and the entries are merged) |

If an entry cannot be read, such as `abc`, the settings name it and the draw stays locked until it is corrected.

## Deploying to GitHub Pages

1. Push the folder to a GitHub repository.
2. Open **Settings > Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**.
4. Select the branch `main` and the folder `/ (root)`, then save.

The empty `.nojekyll` file makes GitHub Pages serve the files as they are.

## Project structure

```
index.html          the page, and the order in which scripts load
favicon.svg         tab icon
css/                page styles, and design styles in css/designs/
js/app.js           the draw, the stage and the controls
js/numbers.js       range, exclusions and the random draw
js/store.js         saving and reading settings and history
js/presets.js       effect and sound choices
js/themes.js        colour palettes
js/designs/         the designs and their registry
js/sounds/          generated music, effects and spin sounds
js/i18n/            Indonesian and English texts
js/                 also: reels, settings panel, audio, celebration and helpers
fonts/              font files and their licence texts
licenses/           licence of the interface icons
tests/              tests for Node
.nojekyll           turns off Jekyll on GitHub Pages
```

## Adding a design

Put the design in `js/designs/<name>.js`. It registers itself (see `js/designs/registry.js`):

```js
Doorprize.designs.register({ id, create, drawThumbnail, usesReels, soundLevel });
```

- `create({ stage, layer, blocks, emit })` returns an object with `rebuild`, `rest`, `begin`, `settleSeconds`, `settle`, `frame`, `win`, `popupBox`, `cues` and `dispose`. `js/app.js` and `js/soundboard.js` call them, and `js/designs/reel-show.js` is a working example.
- `drawThumbnail(context, width, height, tokens)` draws the picture in the settings.
- `usesReels` (default `false`) keeps the panel with the digit reels visible.
- `soundLevel` (default `1`) balances the design's sound against the other spin sounds.

In `index.html`, add the script tag after `js/designs/registry.js` and before `js/app.js`, next to the other designs. If the design has its own style sheet, add its link next to the other `css/designs/` links. Add the design's name to `designNames` in `js/i18n/id.js` and `js/i18n/en.js`.

## Tests

```
node --test
```

Run with Node 24.

## Licence

- Code: MIT License, see [LICENSE](LICENSE).
- Fonts: SIL Open Font License 1.1, with the texts in [fonts/](fonts/).
- Interface icons: from Lucide, ISC License (MIT License for the icons derived from Feather), see [licenses/lucide.txt](licenses/lucide.txt).
- The carols are in the public domain.
