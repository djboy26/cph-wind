import type { NotesText } from '../shared/Notes';
export const notes: NotesText = {
  problem: 'People who need a toilet often, or suddenly, plan their day around them. Many simply stay at home. Bladder and bowel illness, pregnancy, small children and age all shorten the time you have.',
  evidence: [
    { say: 'One in five people in the UK do not go out as often as they would like for lack of public toilets. Among people with a condition that needs frequent toilet use it is 43 %. 56 % drink less on purpose.', from: 'Royal Society for Public Health, 2019, survey of 2,089 adults', href: 'https://www.rsph.org.uk/static/uploaded/459f4802-ae43-40b8-b5a006f6ead373e6.pdf' },
    { say: 'In Copenhagen, over 40 % of those who skipped a public toilet they needed did not know where one was, or could not find it.', from: 'City of Copenhagen, answer of 24 June 2026', href: 'https://www.kk.dk/sites/default/files/2026-06/24.06.26%20-%20svar%20til%20Casper%20%C3%98hlers%20%28C%29%20om%20Toiletter%20og%20vandposter.pdf' },
  ],
  others: <>The city has <a href="https://kk.dk/toiletter" target="_blank" rel="noreferrer">its own toilet map</a>. It shows where toilets are. I found no planner that keeps a whole walk close to them.</>,
  helps: 'Tested on 673 random walks of 1 to 4 km across the inner city: with a limit of 8 minutes, the shortest way broke it in 53 % of them, and in 95 % of those another way kept it. The usual detour was 9 %. With a limit of 5 minutes only 62 % could be rescued, because the toilets are not there.',
  limits: ['Minutes assume an easy 4 km an hour and no waiting at crossings.', 'Toilets come from OpenStreetMap, which counts single units and also libraries and shops that let anyone in, so the number is higher than the city’s own 174. Some will be locked, broken or closed for the winter.', 'Opening hours are recorded for few of them, so the map cannot yet promise an open toilet at night.', 'Steps, kerbs and cobbles are not avoided, also not when you ask for wheelchair access.'],
  credit: <>Streets, water, parks and toilets © OpenStreetMap contributors, Open Database Licence. City boundary: Overture Maps Foundation. The toilets at Trianglen are left out: the city lists them as closed until 30 June 2027.</>,
};
