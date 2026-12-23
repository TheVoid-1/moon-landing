# Flight to the Moon: working notes

Portfolio piece for a **fictional** lunar travel company, working name "Sixthweight" (you weigh about a sixth on the Moon). Paused on 23 December 2026 at the user's request.

## State

Done
- Asset pipeline: `npm run assets` (optional list, e.g. `npm run assets global,face`). Settings are in `scripts/config.mjs`. Downloads are cached in `.cache` (or `$MOON_CACHE`), about 3.5 GB.
- Assets in `public/moon` and `public/photo` from the first full run.
- Typeface chosen: Federo (`@fontsource/federo`), used alone.

Not started
- The page: no HTML, CSS or page JavaScript exists. Nothing has been rendered in 3D, tested in a browser as a page, or deployed.

Edited but not yet run
- `build-assets.mjs` now removes one-pixel north-south altimeter stripes from the corridor and uses lower WebP quality for slope maps. The committed images predate both changes. The rerun was stopped before it wrote any file.
- `public/moon/g8` and `public/moon/face` are ignored by git and must be regenerated.

## Data sources

- Colour: `lroc_color_poles.tif` (27360 px wide) and elevation `ldem_64_uint.tif` (23040 x 11520), CGI Moon Kit, https://svs.gsfc.nasa.gov/4720/. Originals: https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/ . The svs.gsfc.nasa.gov .tif links return small JPEG previews.
- Corridor elevation: SLDEM2015 (LOLA + Kaguya), 512 px/degree, 59 m/px, https://imbrium.mit.edu/DATA/SLDEM2015/ , fetched with byte ranges.
- Photos: art002e021278 (Artemis II, 6 April 2026) and AS11-40-5874 (Aldrin, 20 July 1969), https://images-assets.nasa.gov. NASA titles the first one an Earth**set**, so do not call it Earthrise.

## Asset layout

- `g2`, `g4`, `g8`: whole Moon at 2048, 4096, 8192 px, centred on 0 longitude. `a` = albedo, `x`/`y` = east/north normal components stored as `0.5 + 0.5*sign(n)*sqrt(|n|)`.
- `face`: near side, 48 px/degree, for 4K screens. `tint.webp`: colour at low resolution.
- `far1/2`, `near1/2/4`: flight corridor with sunlight and real cast shadows baked in, `sqrt(albedo * cos(incidence) * visibility * gain)`. Sun fixed at 59 E, terminator near 31 W.
- `corridor.bin` (Int16 metres, axes in `manifest.json`) and `globe.bin` (Int16 metres, 1025 x 513): elevation grids.
- Tile names are `<channel><column>-<row>.webp`, rows from the north.

## Next steps

1. Rerun `npm run assets` and check that the stripes are gone.
2. Build the page. Upload tiles into R8 textures (`texStorage2D` + `texSubImage2D`, then three's `ExternalTexture`). Draw the globe without depth writes, then the displaced corridor mesh over it with feathered edges.
3. Flight: Apennines, Eratosthenes, Copernicus, looking south-west at about 110 km altitude, across the terminator into black.
4. Earth: reveal the photo from behind a dark mask shaped like its own horizon, then bring up the ground. Horizon fit, x and y as fractions of width and height, highest power first: 0.034572, 0.000618, -0.072738, 0.364786, -0.199005, 0.562299 (within 43 px at full size).
5. Landing: pan down AS11-40-5874 from black sky to footprints. Then site picker, ticket, footer credits, CREDITS.md, reduced motion, phone tier, no-WebGL stills.
6. Screenshots at 3840x2160, 1440 and 390x844; improve at least twice. Real GPU speed cannot be tested in the container.
7. Vercel preview. Blocked on access: the connector returned `403 forbidden ... scope "me-3c69"` and says to run `authorize_team_access`, which the user must approve. No Vercel login exists in the container.
