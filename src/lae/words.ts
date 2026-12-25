// src/lae/words.ts
// Every word on the screen, in English and Danish. A star on a number means: worked out, not measured.

export type Lang = 'en' | 'da';

const en = {
  title: 'Læ: sun and shelter in Copenhagen', name: 'Læ', gloss: 'Danish for shelter from the wind',
  ask: 'Where is it warmest to stand outside?', lead: 'The coloured streets show how warm each pavement feels*, from the sun on it and the wind along it.',
  near: 'Near me', finding: 'Finding you', orTap: 'or tap a street on the map', again: 'Start somewhere else',
  denied: 'Your position is not available. Tap a street on the map, or start from Nørreport.', outside: 'There are no measured pavements within 5 minutes’ walk of here. Tap a coloured street, or start from Nørreport.', fromNorreport: 'Start from Nørreport',
  you: 'You', start: 'Start', within: (n: number, a: string, b: string) => `Warmest ${a ? `from ${a} to ${b}` : 'for the next hour'}, of ${n} pavement spots within 5 minutes’ walk*`, typical: (t: string) => `An ordinary one feels like ${t}*`, close: (d: string) => `Little to choose between them right now: the best is only ${d} warmer*.`,
  sides: ['north side', 'north-east side', 'east side', 'south-east side', 'south side', 'south-west side', 'west side', 'north-west side'],
  walk: (m: number) => `${m} min walk*`, feels: 'feels like', wind: 'Wind', calm: (v: string) => `Wind under ${v} m/s*`, unnamed: 'Unnamed street',
  sunUntil: (t: string) => `Sun until ${t}*`, sunFrom: (t: string) => `Sun from ${t}*`, noSun: 'No sun here for the rest of the day*', clearUntil: (t: string) => `Cloud now. Roofs leave the sun free until ${t}*`, clearFrom: (t: string) => `Cloud now. Roofs leave the sun free from ${t}*`,
  strip: 'The roofs seen from this spot, and the sun’s path over them today', now: 'Now', today: 'Today', tomorrow: 'Tomorrow', example: 'Example', time: 'Time of day',
  sunShare: (p: string) => `The sun reaches ${p} of these pavements*`, noneYet: 'The sun has not reached any of these pavements*', greyShare: 'Cloud covers the sun, so shelter from the wind decides',
  from: ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'], windFrom: (v: string, d: string) => `wind ${v} m/s from the ${d}*`, rain: 'rain', snow: 'snow', sky: { clear: 'clear', partly: 'some cloud', cloud: 'cloudy' }, open: 'feels like, sun and wind included*',
  noForecast: 'The forecast cannot be reached. This is example weather, not today’s.', exampleOn: 'Example weather for 14 May. Not a forecast.', back: 'Back to today', seeMay: 'See an example day in May', loading: 'Loading the city', failed: 'The 3D city needs WebGL, which this browser has switched off.', dataFailed: 'The pavements could not be loaded. Check the connection and reload the page.',
  star: '* Estimated, not measured.', sure: 'How sure is this?',
  sureList: ['Measured: the height of every roof and tree, by laser from the air, and where the sun stands.', 'Worked out*: when the shade comes and how far you walk. Awnings, scaffolding and new buildings are not in it.', 'Least sure*: the wind. It comes from a street formula that nobody has checked in a real street. Two streets can differ less than the formula is wrong.', 'Feels like* is UTCI, the weather services’ index of sun, wind, air and damp, for someone walking slowly. Sitting still feels colder.', 'Most of the difference between two pavements is the sun.'],
  credit: 'Streets © OpenStreetMap contributors. Photo: GeoDanmark. Heights: Klimadatastyrelsen. Forecast: MET Norway.', close_: 'Close',
};
export type Words = typeof en;

const da: Words = {
  title: 'Læ: sol og læ i København', name: 'Læ', gloss: 'hvor vinden ikke når',
  ask: 'Hvor er det varmest at stå udenfor?', lead: 'De farvede gader viser, hvor varmt hvert fortov føles*, ud fra solen på det og vinden langs det.',
  near: 'Nær mig', finding: 'Finder dig', orTap: 'eller tryk på en gade på kortet', again: 'Start et andet sted',
  denied: 'Din position er ikke tilgængelig. Tryk på en gade på kortet, eller start fra Nørreport.', outside: 'Der er ingen målte fortove inden for 5 minutters gang herfra. Tryk på en farvet gade, eller start fra Nørreport.', fromNorreport: 'Start fra Nørreport',
  you: 'Dig', start: 'Start', within: (n, a, b) => `Varmest ${a ? `fra kl. ${a} til ${b}` : 'den næste time'}, af ${n} steder inden for 5 minutters gang*`, typical: (t) => `Et almindeligt fortov føles som ${t}*`, close: (d) => `Der er næsten ingen forskel lige nu: det bedste er kun ${d} varmere*.`,
  sides: ['nordsiden', 'nordøstsiden', 'østsiden', 'sydøstsiden', 'sydsiden', 'sydvestsiden', 'vestsiden', 'nordvestsiden'],
  walk: (m) => `${m} min. gang*`, feels: 'føles som', wind: 'Vind', calm: (v) => `Vind under ${v} m/s*`, unnamed: 'Gade uden navn',
  sunUntil: (t) => `Sol til kl. ${t}*`, sunFrom: (t) => `Sol fra kl. ${t}*`, noSun: 'Ingen sol her resten af dagen*', clearUntil: (t) => `Skyet nu. Tagene giver fri til solen til kl. ${t}*`, clearFrom: (t) => `Skyet nu. Tagene giver fri til solen fra kl. ${t}*`,
  strip: 'Tagene set herfra, og solens vej over dem i dag', now: 'Nu', today: 'I dag', tomorrow: 'I morgen', example: 'Eksempel', time: 'Tid på dagen',
  sunShare: (p) => `Solen når ${p} af disse fortove*`, noneYet: 'Solen når endnu ingen af disse fortove*', greyShare: 'Skyerne dækker solen, så det er læ for vinden, der afgør det',
  from: ['nord', 'nordøst', 'øst', 'sydøst', 'syd', 'sydvest', 'vest', 'nordvest'], windFrom: (v, d) => `vind ${v} m/s fra ${d}*`, rain: 'regn', snow: 'sne', sky: { clear: 'klart', partly: 'lidt skyer', cloud: 'skyet' }, open: 'føles som, med sol og vind*',
  noForecast: 'Vejrudsigten kan ikke hentes. Dette er eksempelvejr, ikke dagens.', exampleOn: 'Eksempelvejr for 14. maj. Ikke en udsigt.', back: 'Tilbage til i dag', seeMay: 'Se en eksempeldag i maj', loading: 'Henter byen', failed: '3D-byen kræver WebGL, som er slået fra i denne browser.', dataFailed: 'Fortovene kunne ikke hentes. Tjek forbindelsen, og genindlæs siden.',
  star: '* Beregnet, ikke målt.', sure: 'Hvor sikkert er det?',
  sureList: ['Målt: højden på hvert tag og træ, med laser fra luften, og hvor solen står.', 'Beregnet*: hvornår skyggen kommer, og hvor langt du går. Markiser, stilladser og nye huse er ikke med.', 'Mindst sikkert*: vinden. Den kommer fra en gadeformel, som ingen har kontrolleret i en rigtig gade. Forskellen på to gader kan være mindre end formlens fejl.', 'Føles som* er UTCI, vejrtjenesternes indeks for sol, vind, luft og fugt, for en der går langsomt. Sidder du stille, føles det koldere.', 'Det meste af forskellen på to fortove er solen.'],
  credit: 'Gader © OpenStreetMap-bidragydere. Foto: GeoDanmark. Højder: Klimadatastyrelsen. Vejr: MET Norge.', close_: 'Luk',
};

export const WORDS: Record<Lang, Words> = { en, da };
export const eighth = (deg: number) => Math.round((((deg % 360) + 360) % 360) / 45) % 8;
export const num = (v: number, digits: number, l: Lang) => { const s = v.toFixed(digits); return (/^-0(\.0+)?$/.test(s) ? s.slice(1) : s).replace('.', l === 'da' ? ',' : '.').replace('-', '−'); };
const fmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen', hourCycle: 'h23' });
export const clock = (ms: number, l: Lang) => fmt.format(new Date(ms)).replace(':', l === 'da' ? '.' : ':');
