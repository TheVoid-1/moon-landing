# Sixthweight: the Moon is open

A scroll flight to the Moon, in real time, on NASA colour and elevation data. Portfolio piece. **Sixthweight is a fictional company**; the page sells nothing and sends nothing.

## Run it

Needs Node 20.19 or newer.

```sh
npm install
npm run dev      # local development
npm run build    # writes dist/
npm run preview  # serves dist/
```

Everything the site needs is in the repository. `dist/` is a plain static site: build command `npm run build`, output directory `dist`.

## How it works

- `src/moon.js` draws the Moon: a sphere with NASA colour and surface slopes, and an elevation mesh with precomputed sunlight and shadows along the flight path.
- `src/main.js` maps scroll to a camera path and runs the site picker and ticket.
- `src/tiles.js` uploads map tiles as one-byte-per-pixel textures.
- Three detail levels are chosen from screen size, memory and the GPU's texture limit. Force one with `?detail=light`, `middle` or `full`.
- A 2048 px Moon shows first; sharper maps replace it as they arrive.
- The canvas redraws only when something moves. Its resolution never drops during movement. Maps load in small pieces, the ones on screen first.
- Add `?fps=1` for a readout of frame time, resolution, detail level and graphics card.
- Reduced motion swaps the flight for still views. Without WebGL the page uses stills rendered from the same scene.

## Rebuild the images

`npm run assets` downloads about 3.5 GB of NASA originals into `.cache` and regenerates `public/moon` and `public/photo`. You do not need it to build the site. `scripts/stills.mjs` renders the no-WebGL stills and the icon; it needs Playwright.

Sources and licences: [CREDITS.md](CREDITS.md).
