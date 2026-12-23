// Geometry shared by the asset build and (through manifest.json) the page.
export const RADIUS = 1737.4 // km, SLDEM2015 / CGI Moon Kit reference sphere
export const SUN = { lon: 59, lat: 0 } // subsolar point for the flight: sunrise terminator falls near 31 W
export const REGION = { lon0: -45, lon1: 0, lat1: 30, lat0: -20 } // SLDEM window, 512 px/deg
export const FAR = { lon0: -45, lon1: 0, lat1: 30, lat0: -20, ppd: 128, tw: 1920, th: 1600 }
export const NEAR = { lon0: -34, lon1: -4, lat1: 18, lat0: 3, ppd: 512, tw: 1920, th: 1920 }
export const FACE = { lon0: -80, lon1: 80, lat1: 70, lat0: -70, ppd: 48, tw: 1920, th: 1680 }
