export const SITES = [
  { id: 'tranquility', name: 'Tranquility Base', lat: 0.674, lon: 23.473, fact: 'Apollo 11 landed here in July 1969. The lower half of the lander is still there.' },
  { id: 'hadley', name: 'Hadley Rille', lat: 26.132, lon: 3.634, fact: 'A channel cut by lava, about 300 metres deep, at the foot of the Apennine mountains. Apollo 15 landed beside it.' },
  { id: 'taurus', name: 'Taurus–Littrow', lat: 20.191, lon: 30.772, fact: 'The mountain valley where Apollo 17 found orange soil in December 1972.' },
  { id: 'tycho', name: 'Tycho', lat: -43.31, lon: -11.36, fact: 'A crater 85 kilometres wide and about 108 million years old. Its bright rays reach across the near side.' },
  { id: 'shackleton', name: 'Shackleton', lat: -89.67, lon: 129.78, fact: 'At the south pole. Parts of the rim are in sunlight most of the year, and the floor never is.' },
  { id: 'tianhe', name: 'Statio Tianhe', lat: -45.444, lon: 177.599, fact: 'On the far side, where Chang’e 4 landed in 2019. Earth never rises here.' }
]
export const coords = (s) => `${Math.abs(s.lat).toFixed(2)}° ${s.lat < 0 ? 'south' : 'north'}, ${Math.abs(s.lon).toFixed(2)}° ${s.lon < 0 ? 'west' : 'east'}`
