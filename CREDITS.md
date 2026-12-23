# Credits

Sixthweight is a fictional company. NASA does not endorse this page and has no connection with it. No NASA logo is used.

## Moon

| Data | Source |
| --- | --- |
| Colour, whole Moon | `lroc_color_poles.tif`, CGI Moon Kit, NASA's Scientific Visualization Studio, from the LROC Wide Angle Camera. https://svs.gsfc.nasa.gov/4720/ |
| Elevation, whole Moon | `ldem_64_uint.tif`, CGI Moon Kit, from the LOLA altimeter on Lunar Reconnaissance Orbiter |
| Elevation, flight path | SLDEM2015, 59 metres per pixel, by the LOLA and Kaguya Terrain Camera teams (Barker et al., 2016). https://imbrium.mit.edu/DATA/SLDEM2015/ |

Nothing on the surface is modelled by hand. Sunlight and cast shadows are computed from these elevations. One-pixel north-south altimeter stripes were removed with a median of three.

## Photographs

| Photograph | Source |
| --- | --- |
| Earth beyond the lunar horizon, Artemis II, 6 April 2026 | NASA, art002e021278 |
| Buzz Aldrin at Tranquility Base, by Neil Armstrong, 20 July 1969 | NASA, AS11-40-5874 |

Changes: both are resized. The film scan's green cast is removed from the shadows of the Apollo photograph. The page hides and then uncovers parts of the Artemis photograph, and lowers its black level a little.

## Typeface

Federo by Olexa Volochay (Cyreal), SIL Open Font License 1.1. The licence is in `public/fonts/OFL-Federo.txt`.

## Code

three.js (MIT), GSAP (GreenSock standard licence), Lenis (MIT), Vite (MIT).
