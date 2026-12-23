// src/app/i18n.ts
// Every word of the app, in Danish and English. The browser's language decides; the choice made in the app wins.

export type Lang = 'da' | 'en';
/** What the app is called, everywhere. The logo draws it with the wind through its i. */
export const NAME = 'Medvind';

const da = {
  tagline: 'Find vej med vinden', where: 'Hvor skal du hen?', from: 'Fra', to: 'Til', fromHint: 'Startsted', toHint: 'Adresse eller sted', here: 'Min position', swap: 'Byt om', clear: 'Ryd', noHits: 'Ingen steder fundet', searchDown: 'Søgningen svarer ikke. Tryk på kortet i stedet.',
  tapHint: 'eller tryk på kortet', startHere: 'Start her', goHere: 'Kør hertil', recent: 'Seneste ture', tryOne: 'Prøv en tur', home: 'Hjem', work: 'Arbejde', saveHome: 'Gem som hjem', saveWork: 'Gem som arbejde',
  now: 'Kør nu', at: (h: string) => `Kør kl. ${h}`, today: 'i dag', tomorrow: 'i morgen', windCosts: (m: string) => `Vinden koster ${m}`, windSaves: (m: string) => `Vinden sparer dig ${m}`, windEven: 'Vinden gør ingen forskel', better: (h: string, m: string) => `Kl. ${h} er du ${m} hurtigere fremme`, hours: 'Afgang time for time', rain: 'regn', snow: 'sne',
  via: 'via', lightest: 'lettest', shortest: 'korteste', head: 'modvind', tail: 'medvind', calm: 'skiftende vind', longerFaster: (km: string, m: string) => `${km} længere, men ${m} hurtigere end den korteste vej`, noRoute: 'Der er ingen vej mellem de to steder.', planning: 'Finder veje', streetsLoading: 'Henter gaderne', failed: 'Gaderne kunne ikke hentes.', again: 'Prøv igen', outside: 'Stedet ligger uden for kortet, som dækker København og omegn.',
  go: 'Kør med', goGps: 'Kør med GPS', preview: 'Se turen', share: 'Del', copied: 'Link kopieret', back: 'I ryggen', against: 'Imod', wind: 'Vind', windFrom: (ms: string, d: string) => `${ms} m/s fra ${d}`, gusts: (ms: string) => `stød ${ms}`, arrows: 'Pilene viser vinden i gaden', sheltered: 'læ', windy: 'blæst',
  turn: { left: 'Til venstre', right: 'Til højre', 'slight-left': 'Hold til venstre', 'slight-right': 'Hold til højre', 'sharp-left': 'Skarpt til venstre', 'sharp-right': 'Skarpt til højre', straight: 'Ligeud', arrive: 'Fremme' }, in: (d: string) => `om ${d}`, straightFor: (d: string) => `Ligeud i ${d}`, unnamed: 'Sti uden navn', then: 'Derefter',
  speed: 'din fart', behindYou: 'i ryggen', againstYou: 'imod', cross: 'fra siden', still: 'næsten stille', arrival: 'fremme', left: 'tilbage', pause: 'Pause', resume: 'Fortsæt', end: 'Afslut', faster: 'Hastighed', there: 'Du er fremme', gpsWait: 'Finder din position', gpsNo: 'Telefonen vil ikke dele din position.', offRoute: 'Finder ny vej', farOff: 'Du er langt fra startstedet. Vælg "Min position" som start.', camera: 'Træk for at se dig omkring',
  map: 'Fladt kort', lang: 'English', about: 'Om vinden', aboutText: ['Pilene er beregnet for hver enkelt gade: byvinden bøjes og bremses af husene omkring den.', 'Tiderne regnes ud fra, at du træder med samme kraft hele vejen. Modvind gør dig langsommere, medvind hurtigere.', 'Hushøjder er målt med laser fra luften i den indre by og anslået længere ude. Stød kan være kraftigere end tallene her. Brug øjnene i trafikken.', 'Foto og højder indeholder data fra GeoDanmark (ortofoto forår 2026) og Klimadatastyrelsen (Danmarks Højdemodel), hentet december 2026 og bearbejdet, CC BY 4.0.'], close: 'Luk', bike: 'Cykel', bikes: { city: 'Bycykel', commuter: 'Hverdagscykel', road: 'Racercykel', ebike: 'Elcykel' },
  noWind: 'Vejrudsigten svarer ikke. Her er et eksempel: 6 m/s fra sydvest.', loadingWind: 'Læser vinden', no3d: 'Din browser kan ikke tegne byen i 3D.', openMap: 'Åbn det flade kort', credit: 'Kort © OpenStreetMap, foto GeoDanmark, højder Klimadatastyrelsen, vind MET Norway',
  sky: { clear: 'klart', fair: 'let skyet', cloud: 'skyet', rain: 'regn', snow: 'sne', fog: 'tåge', sleet: 'slud' }, dirs: ['nord', 'nordøst', 'øst', 'sydøst', 'syd', 'sydvest', 'vest', 'nordvest'], kmh: 'km/t', city: 'København',
};
const en: typeof da = {
  tagline: 'Find your way with the wind', where: 'Where to?', from: 'From', to: 'To', fromHint: 'Starting point', toHint: 'Address or place', here: 'My location', swap: 'Swap', clear: 'Clear', noHits: 'No places found', searchDown: 'Search is not answering. Tap the map instead.',
  tapHint: 'or tap the map', startHere: 'Start here', goHere: 'Ride here', recent: 'Recent trips', tryOne: 'Try a trip', home: 'Home', work: 'Work', saveHome: 'Save as home', saveWork: 'Save as work',
  now: 'Leave now', at: (h) => `Leave at ${h}`, today: 'today', tomorrow: 'tomorrow', windCosts: (m) => `The wind costs ${m}`, windSaves: (m) => `The wind saves you ${m}`, windEven: 'The wind makes no difference', better: (h, m) => `Leave at ${h} and arrive ${m} faster`, hours: 'Departure hour by hour', rain: 'rain', snow: 'snow',
  via: 'via', lightest: 'easiest', shortest: 'shortest', head: 'headwind', tail: 'tailwind', calm: 'mixed wind', longerFaster: (km, m) => `${km} longer, yet ${m} faster than the shortest way`, noRoute: 'There is no way between these two places.', planning: 'Finding ways', streetsLoading: 'Loading the streets', failed: 'The streets could not be loaded.', again: 'Try again', outside: 'That place is off the map, which covers Copenhagen and its surroundings.',
  go: 'Ride along', goGps: 'Ride along with GPS', preview: 'See the ride', share: 'Share', copied: 'Link copied', back: 'Behind you', against: 'Against you', wind: 'Wind', windFrom: (ms, d) => `${ms} m/s from the ${d}`, gusts: (ms) => `gusts ${ms}`, arrows: 'Arrows show the wind in the street', sheltered: 'sheltered', windy: 'windy',
  turn: { left: 'Turn left', right: 'Turn right', 'slight-left': 'Keep left', 'slight-right': 'Keep right', 'sharp-left': 'Sharp left', 'sharp-right': 'Sharp right', straight: 'Straight on', arrive: 'Arrive' }, in: (d) => `in ${d}`, straightFor: (d) => `Straight on for ${d}`, unnamed: 'Unnamed path', then: 'Then',
  speed: 'your speed', behindYou: 'behind you', againstYou: 'against you', cross: 'from the side', still: 'almost calm', arrival: 'arrival', left: 'to go', pause: 'Pause', resume: 'Continue', end: 'End', faster: 'Speed', there: 'You are there', gpsWait: 'Finding your position', gpsNo: 'Your phone does not share its position.', offRoute: 'Finding a new way', farOff: 'You are far from the start. Choose "My location" as the start.', camera: 'Drag to look around',
  map: 'Flat map', lang: 'Dansk', about: 'About the wind', aboutText: ['Arrows are worked out for every single street: the houses around it bend and slow the city wind.', 'Times assume you push with the same power all the way. Headwind slows you down, tailwind speeds you up.', 'Building heights are laser-measured from the air in the inner city and estimated further out. Gusts can be stronger than the numbers here. Keep your eyes on the traffic.', 'Photo and heights contain data from GeoDanmark (aerial photo, spring 2026) and Klimadatastyrelsen (Danish height model), fetched December 2026 and processed, CC BY 4.0.'], close: 'Close', bike: 'Bike', bikes: { city: 'City bike', commuter: 'Everyday bike', road: 'Road bike', ebike: 'E-bike' },
  noWind: 'The forecast is not answering. This is an example: 6 m/s from the southwest.', loadingWind: 'Reading the wind', no3d: 'Your browser cannot draw the city in 3D.', openMap: 'Open the flat map', credit: 'Map © OpenStreetMap, photo GeoDanmark, heights Klimadatastyrelsen, wind MET Norway',
  sky: { clear: 'clear', fair: 'partly cloudy', cloud: 'cloudy', rain: 'rain', snow: 'snow', fog: 'fog', sleet: 'sleet' }, dirs: ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'], kmh: 'km/h', city: 'Copenhagen',
};
export type Words = typeof da;
export const WORDS: Record<Lang, Words> = { da, en };

export const firstLang = (saved: string | null, browser: readonly string[]): Lang => (saved === 'da' || saved === 'en' ? saved : browser.some((l) => /^(da|nb|nn|no|sv|fo)\b/i.test(l)) ? 'da' : 'en');

/** Numbers the way each language writes them. */
export const num = (v: number, digits: number, l: Lang) => v.toFixed(digits).replace('.', l === 'da' ? ',' : '.');
export const metres = (m: number, l: Lang) => (m >= 950 ? `${num(m / 1000, 1, l)} km` : `${Math.max(10, Math.round(m / 10) * 10)} m`);
/** 40 s, 3 min. */
export const spell = (s: number) => { const a = Math.abs(s); return a < 50 ? `${Math.max(5, Math.round(a / 5) * 5)} s` : `${Math.max(1, Math.round(a / 60))} min`; };
const clockFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Copenhagen', hourCycle: 'h23' });
export const clock = (d: Date, l: Lang) => clockFmt.format(d).replace(':', l === 'da' ? '.' : ':');
export const hourOf = (d: Date) => +clockFmt.format(d).slice(0, 2);
export const compass = (deg: number, w: Words) => w.dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
export const skyWord = (code: string | undefined, w: Words) => (!code ? '' : /snow/.test(code) ? w.sky.snow : /sleet/.test(code) ? w.sky.sleet : /rain/.test(code) ? w.sky.rain : /fog/.test(code) ? w.sky.fog : /clearsky/.test(code) ? w.sky.clear : /fair|partly/.test(code) ? w.sky.fair : w.sky.cloud);
