import type { NotesText } from '../shared/Notes';
export const notes: NotesText = {
  problem: 'Summers in the south of Europe are getting too hot for a pleasant holiday, and the best known places are full in the same eight weeks. People want somewhere cooler and calmer but mostly know the names everyone knows.',
  evidence: [
    { say: '52 % of Europeans planning a trip mean to pick less touristy places. 16 % look for milder temperatures and 15 % avoid places with extreme heat (6,076 people, May 2026).', from: 'European Travel Commission, wave 25', href: 'https://etc-corporate.org/uploads/2026/07/MSIET-W25-Report-Summer-Autumn-2026.pdf' },
  ],
  others: 'Polarsteps has a “Summer Heat Escape Index”. It is a list of 25 countries for August, with no map and no crowds. Booking sites show weather and prices, but one place at a time. I found none that puts normal heat and actual guest numbers for every region and month on one map.',
  helps: 'It narrows 294 regions down to a handful in seconds, and it shows that moving a trip from August to June or September often does more than changing the country. It cannot tell you whether you will like the place, what it costs, or how to get there.',
  limits: ['The usual high is the average of the daily highs from 2016 to 2025, on a weather grid with cells of about 50 km. Coasts and mountains inside a region can be several degrees off, and one summer differs from the next.', 'A rain day has at least 3 mm.', 'Guests are nights spent in hotels, holiday homes, campsites and hostels, divided by the days in the month, on average for 2024 and 2025. Day visitors and most private rentals are missing.', 'Guests are spread evenly over a region on the map. In reality they gather on beaches and in towns.', 'Grey regions have no monthly count. The United Kingdom no longer reports to Eurostat.'],
  credit: <>Guests, population and regions: Eurostat, © EuroGeographics for the boundaries. Weather: NASA Langley Research Center POWER project, MERRA-2.</>,
};
