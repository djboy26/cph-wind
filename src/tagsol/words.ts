// src/tagsol/words.ts
// Every word on the screen, in English and Danish. A star on a number means: worked out, not measured.

export type Lang = 'en' | 'da';

const en = {
  title: 'Tagsol: solar panels for housing blocks in Copenhagen', name: 'Tagsol', gloss: 'Danish for sun on the roof',
  ask: 'Your block’s address', hint: 'Street and number', streets: 'Pick an address', noHit: 'No such address. Try the street name and a number.', loadingFind: 'Loading addresses …',
  example: 'Example. Type your address, or tap a roof.', block: (floors: number) => `${floors} floors`, unnamed: 'This block',
  none: (a: string) => `There is no worked-out roof at ${a}. The page covers housing blocks of three floors or more in inner Copenhagen.`, there: 'There is no worked-out roof there. The page covers housing blocks of three floors or more in inner Copenhagen.', tiny: 'Nothing on this roof is flat, free and sunny enough for panels*.',
  yes: (kr: string) => `Each home would earn about ${kr}\u00a0kr* a year.`, slow: (kr: string) => `Each home would earn about ${kr}\u00a0kr* a year, too little to borrow for.`, no: 'Panels would not pay on this roof.*',
  back: (y: string, share: string) => `Each pays ${share}\u00a0kr* once and has it back after ${y} years*. The panels last about 25*.`,
  never: (y: string, share: string) => `Each home would pay ${share}\u00a0kr* and need ${y} years* to get it back. The panels last about 25*.`, forever: 'The upkeep* would cost more than the power is worth*.',
  loan: (kr: string) => `Borrow it all at 5\u00a0% over 20 years, and ${kr}\u00a0kr* a year is left while you pay.`, loanShort: (kr: string) => `Borrow it all at 5\u00a0% over 20 years, and each home is ${kr}\u00a0kr* a year short until it is paid.`,
  panels: 'Panels', of: (n: string, most: string) => `${n} of ${most}`, best: 'Best size', output: (kw: string, kwh: string) => `${kw} kW, ${kwh} kWh a year*`, own: (p: string) => `${p}\u00a0%* used in the block, the rest sold`,
  meter: 'Counts on one shared electricity meter for the block.',
  homes: 'Homes', homesNote: 'Guessed from floors and area*', homesSet: 'Your number', fewer: 'One home fewer', more: 'One home more', price: 'Price, VAT included', priceNote: 'Typical of installers’ listed prices*', priceSet: 'Your offer', reset: 'Use the estimate',
  subsidy: 'With the state’s subsidy', subsidyNote: (kr: string) => `${kr}\u00a0kr* off. Opens 4 January 2027 at 10:00, first come, first served.`, subsidySmall: 'Only for plants from 15 kW. This one is smaller.', apply: 'Rules and application',
  scale: 'Yearly sun*', little: 'little', much: 'much', loading: 'Loading the city', failed: 'The 3D city needs WebGL, which this browser has switched off. The numbers still work.', dataFailed: 'The roofs could not be loaded. Check the connection and reload the page.',
  star: '* Estimated, not measured.', sure: 'What the numbers rest on',
  sureList: [
    'Measured: every roof and what stands around it, by laser from the air, one height per square metre. The city in the picture is simpler than the scan, so panels can look a little out of place. The sun: ten years of hourly readings, 2016 to 2025, from the weather institute’s station at Sjælsmark, 20 km north.',
    'Worked out*: the shade hour by hour, and what panels make of the sun. Against the output the city publishes for seven of these roofs, the middle gap was 6\u00a0% and the largest 16\u00a0%. Those figures are estimates too, not meter readings.',
    'What a kWh is worth*: electricity prices from 20 December 2025 to 19 December 2026, hour by hour, with Radius’ tariff, tax and VAT. A kWh used in the block saves about 1.14 kr, one sold brings 0.57 kr. Prices will change, and the low electricity tax is only certain through 2027.',
    'The block must buy its power together, through one main meter with a small meter in each home. What that costs to set up is not in the price.',
    'Not in the price either: a crane or scaffold beyond the usual, a new roof, the building permit, tax on power sold. Listed and protected buildings may be refused.',
    'Use per home*: 2,000 kWh a year, spread over the day as in measured homes. Upkeep*: 1\u00a0% of the price a year, with one new inverter. Panels fade 0.4\u00a0% a year*.',
  ],
  credit: 'Map © OpenStreetMap contributors. Photo: GeoDanmark. Heights: Klimadatastyrelsen. Sun: DMI. Prices: Energinet.',
};
export type Words = typeof en;

const da: Words = {
  title: 'Tagsol: solceller til etageejendomme i København', name: 'Tagsol', gloss: 'solen på jeres tag',
  ask: 'Jeres ejendoms adresse', hint: 'Vej og nummer', streets: 'Vælg en adresse', noHit: 'Adressen findes ikke. Prøv vejnavn og nummer.', loadingFind: 'Henter adresser …',
  example: 'Eksempel. Skriv jeres adresse, eller tryk på et tag.', block: (f) => `${f} etager`, unnamed: 'Denne ejendom',
  none: (a) => `Der er ikke beregnet et tag på ${a}. Siden dækker ejendomme på mindst tre etager i det indre København.`, there: 'Der er ikke beregnet et tag dér. Siden dækker ejendomme på mindst tre etager i det indre København.', tiny: 'Intet på dette tag er fladt, frit og solrigt nok til paneler*.',
  yes: (kr) => `Hver bolig ville tjene cirka ${kr}\u00a0kr.* om året.`, slow: (kr) => `Hver bolig ville tjene cirka ${kr}\u00a0kr.* om året, for lidt til at låne til det.`, no: 'Solceller kan ikke betale sig på dette tag.*',
  back: (y, s) => `Hver betaler ${s}\u00a0kr.* én gang og har dem igen efter ${y} år*. Panelerne holder cirka 25*.`,
  never: (y, s) => `Hver bolig skulle betale ${s}\u00a0kr.* og bruge ${y} år* på at få dem igen. Panelerne holder cirka 25*.`, forever: 'Driften* ville koste mere, end strømmen er værd*.',
  loan: (kr) => `Lån det hele til 5\u00a0% over 20 år, og der er ${kr}\u00a0kr.* tilbage om året, mens I betaler.`, loanShort: (kr) => `Lån det hele til 5\u00a0% over 20 år, og hver bolig mangler ${kr}\u00a0kr.* om året, til det er betalt.`,
  panels: 'Paneler', of: (n, m) => `${n} af ${m}`, best: 'Bedste størrelse', output: (kw, kwh) => `${kw} kW, ${kwh} kWh om året*`, own: (p) => `${p}\u00a0%* bruges i ejendommen, resten sælges`,
  meter: 'Forudsætter én fælles elmåler for ejendommen.',
  homes: 'Boliger', homesNote: 'Gættet ud fra etager og areal*', homesSet: 'Jeres tal', fewer: 'Én bolig færre', more: 'Én bolig mere', price: 'Pris med moms', priceNote: 'Typisk efter installatørers listepriser*', priceSet: 'Jeres tilbud', reset: 'Brug skønnet',
  subsidy: 'Med statens tilskud', subsidyNote: (kr) => `${kr}\u00a0kr.* mindre. Åbner 4. januar 2027 kl. 10.00, først til mølle.`, subsidySmall: 'Kun til anlæg fra 15 kW. Dette er mindre.', apply: 'Regler og ansøgning',
  scale: 'Årets sol*', little: 'lidt', much: 'meget', loading: 'Henter byen', failed: '3D-byen kræver WebGL, som er slået fra i denne browser. Tallene virker stadig.', dataFailed: 'Tagene kunne ikke hentes. Tjek forbindelsen, og genindlæs siden.',
  star: '* Beregnet, ikke målt.', sure: 'Hvad tallene bygger på',
  sureList: [
    'Målt: hvert tag og det, der står omkring det, med laser fra luften, én højde pr. kvadratmeter. Byen på billedet er enklere end målingen, så paneler kan se lidt forskudte ud. Solen: ti års timemålinger, 2016 til 2025, fra DMI’s station ved Sjælsmark, 20 km mod nord.',
    'Beregnet*: skyggen time for time, og hvad paneler får ud af solen. Over for den produktion, kommunen oplyser for syv af disse tage, var den midterste afvigelse 6\u00a0% og den største 16\u00a0%. De tal er også skøn, ikke måleraflæsninger.',
    'Hvad en kWh er værd*: elpriser fra 20. december 2025 til 19. december 2026, time for time, med Radius’ tarif, afgift og moms. En kWh brugt i ejendommen sparer cirka 1,14 kr., en solgt giver 0,57 kr. Priserne vil ændre sig, og den lave elafgift er kun sikker til og med 2027.',
    'Ejendommen skal købe strøm samlet gennem én hovedmåler med en bimåler i hver bolig. Hvad det koster at lave om, er ikke med i prisen.',
    'Heller ikke med i prisen: kran og stillads ud over det sædvanlige, nyt tag, byggetilladelse, skat af solgt strøm. Fredede og bevaringsværdige bygninger kan få nej.',
    'Forbrug pr. bolig*: 2.000 kWh om året, fordelt over døgnet som i målte boliger. Drift*: 1\u00a0% af prisen om året, med én ny inverter. Paneler taber 0,4\u00a0% om året*.',
  ],
  credit: 'Kort © OpenStreetMap-bidragydere. Foto: GeoDanmark. Højder: Klimadatastyrelsen. Sol: DMI. Priser: Energinet.',
};

export const WORDS: Record<Lang, Words> = { en, da };
/** Rounded to what the estimate can carry. */
export const round = (v: number) => { const a = Math.abs(v), s = a < 1000 ? 10 : a < 10_000 ? 50 : 10 ** (Math.floor(Math.log10(a)) - 2); return Math.round(v / s) * s; };
export const num = (v: number, l: Lang, digits = 0) => v.toLocaleString(l === 'da' ? 'da-DK' : 'en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits });
