// src/faellestag/words.ts
// Every word on the screen, in English and Danish. A star on a number means: worked out, not measured.

import type { Lang } from '../tagsol/words';
import type { Site, Use } from './sites';

const en = {
  title: 'Fællestag: public roofs that could share solar power with homes in Copenhagen', name: 'Fællestag', gloss: 'Danish for a shared roof',
  ask: 'Your address', hint: 'Street and number', streets: 'Pick an address', noHit: 'No such address. Try the street name and a number.',
  example: 'Example. Type your address, or tap a pale roof.', none: (a: string) => `No big public roof reaches ${a}. The page covers inner Copenhagen, and roofs up to 400 m from the homes.`, there: 'No public roof or homes there that the page has worked out. Tap a pale roof.',
  use: { school: 'School', daycare: 'Kindergarten', office: 'Public office', sport: 'Sports hall', pool: 'Swimming pool', care: 'Care home', culture: 'Museum, stage or library', campus: 'College or university', hospital: 'Hospital' } as Record<Use, string>,
  owner: { city: 'municipal', region: 'regional', state: 'state or self-governing' } as Record<Site['owner'], string>, gives: { city: 'the municipality', region: 'the region', state: 'the owner' } as Record<Site['owner'], string>,
  yours: 'Public roofs near you', yoursNote: (n: string) => `You are in once ${n} homes share.`, away: (m: string) => `${m} m`, join: 'Count us in', crowded: (n: string) => `${n} homes stand nearer to this roof than yours, more than it has power for.`,
  yes: (n: string, kr: string) => `${n} homes could each save about ${kr}\u00a0kr* a year.`, one: (kr: string) => `One home could save about ${kr}\u00a0kr* a year.`, no: 'Almost nothing is left to share here.*',
  why: (p: string, who: string, kr: string) => `That covers ${p}\u00a0%* of what a flat uses, if ${who} gives the spare power away. Sold instead, the homes’ part would bring ${kr}\u00a0kr* a year.`,
  noWhy: (p: string) => `The building would use ${p}\u00a0%* of the power itself. That is the best use of it.`,
  law: 'Not possible today. The rules for sharing power over the public grid are a draft, planned to start on 1 January 2027.',
  made: (v: string) => `${v} kWh* a year from this roof`, own: 'The building itself', shared: 'Homes nearby', rest: 'Sold to the grid',
  homes: 'Homes sharing', of: (n: string, most: string) => `${n} of ${most}`, best: 'Good fit', slide: 'More homes use more of the power, and each saves less.',
  plant: 'Panels if all the roof is used', plantV: (n: string) => `${n}*`, plantNote: (kw: string, kr: string) => `${kw} kW*, about ${kr} kr* without VAT`, back: 'Owner’s money back', backNote: 'Spare power sold, or the homes’ part given away', years: (a: string, b: string) => `${a} or ${b} years*`, year: (a: string) => `${a} years*`,
  station: 'On the same transformer', stationNote: 'Homes nearest to the roof’s own station*. Such a group can get a cheaper grid tariff.', has: 'The map shows solar panels here already.',
  list: 'Roofs with most to share', city: 'Municipal', others: 'Region and state', all: (n: string) => `Show all ${n}`, fewer: 'Show fewer', save: (kr: string) => `${kr}\u00a0kr*`, listNote: 'Saved by the homes together, a year',
  loading: 'Loading the city', failed: 'The 3D city needs WebGL, which this browser has switched off. The numbers still work.', dataFailed: 'The roofs could not be loaded. Check the connection and reload the page.',
  sun: 'Yearly sun*', little: 'little', much: 'much', key: { on: 'Homes sharing', off: 'Homes in reach', mark: 'Other public roofs' },
  star: '* Estimated, not measured.', sure: 'What the numbers rest on',
  sureList: [
    'The rules. A law in force since 14 September 2026 lets municipalities and regions own solar plants on their buildings without a separate company. Sharing with homes over the public grid needs one more set of rules, sent out as a draft in September 2026 with a planned start on 1 January 2027. No sign that it was adopted was found on 30 December 2026. The common system for sharing is expected in 2028.',
    'What sharing saves is only the price of the power itself, with VAT. Grid tariffs and electricity tax are still paid. The gain comes mostly out of the owner’s pocket: for each 100 kr the homes save, the owner gives up 80 kr* it could have been paid.',
    'Which roofs are public: read from OpenStreetMap’s tags and names*, not from the land register. Some may be rented, and some listed buildings may not carry panels. If you know better, the map can be put right.',
    'Measured: every roof and what stands around it, by laser from the air. Worked out*: shade and panels, by the method of the page Tagsol. Against seven roofs with published figures the middle gap was 6\u00a0%, the largest 16\u00a0%. Every free spot is filled, so a real plant will often be smaller. The scan does not see what a roof is made of: glass or grass can count as free.',
    'What the building uses itself*: floor area times a typical use per m². Schools 19, kindergartens 29 and offices 42 kWh come from Danish municipal buildings (KORA, 2015). The other kinds are guesses. Schools are taken to rest in weekends and school holidays, when much sun is left over.',
    'Homes*: counted from floors and area, 2,000 kWh a year each. Sharing is counted hour by hour, with sun and prices from 20 December 2025 to 19 December 2026. Prices will change.',
    'Price of the plant*: installers’ listed prices without VAT, and 1\u00a0% of it a year for upkeep. Not in it: a stronger roof, a crane, a new grid connection, running the sharing.',
  ],
  credit: 'Map © OpenStreetMap contributors. Photo: GeoDanmark. Heights: Klimadatastyrelsen. Sun: DMI. Prices: Energinet.',
};
export type Words = typeof en;

const da: Words = {
  title: 'Fællestag: offentlige tage, der kunne dele solstrøm med boliger i København', name: 'Fællestag', gloss: 'et tag, man er fælles om',
  ask: 'Din adresse', hint: 'Vej og nummer', streets: 'Vælg en adresse', noHit: 'Adressen findes ikke. Prøv vejnavn og nummer.',
  example: 'Eksempel. Skriv din adresse, eller tryk på et lyst tag.', none: (a) => `Intet stort offentligt tag når ${a}. Siden dækker det indre København og tage op til 400 m fra boligerne.`, there: 'Der er hverken et offentligt tag eller boliger dér, som siden har regnet på. Tryk på et lyst tag.',
  use: { school: 'Skole', daycare: 'Daginstitution', office: 'Offentligt kontor', sport: 'Idrætshal', pool: 'Svømmehal', care: 'Plejehjem', culture: 'Museum, scene eller bibliotek', campus: 'Uddannelsessted', hospital: 'Hospital' },
  owner: { city: 'kommunal', region: 'regional', state: 'statslig eller selvejende' }, gives: { city: 'kommunen', region: 'regionen', state: 'ejeren' },
  yours: 'Offentlige tage nær dig', yoursNote: (n) => `Du er med, når ${n} boliger deler.`, away: (m) => `${m} m`, join: 'Tag os med', crowded: (n) => `${n} boliger ligger tættere på dette tag end din, flere end det har strøm til.`,
  yes: (n, kr) => `${n} boliger kunne hver spare cirka ${kr}\u00a0kr.* om året.`, one: (kr) => `Én bolig kunne spare cirka ${kr}\u00a0kr.* om året.`, no: 'Her er næsten intet tilovers at dele.*',
  why: (p, who, kr) => `Det dækker ${p}\u00a0%* af en lejligheds forbrug, hvis ${who} forærer den overskydende strøm væk. Solgt ville boligernes del indbringe ${kr}\u00a0kr.* om året.`,
  noWhy: (p) => `Bygningen ville selv bruge ${p}\u00a0%* af strømmen. Det er den bedste brug af den.`,
  law: 'Ikke muligt i dag. Reglerne for at dele strøm over det offentlige net er et udkast, planlagt til 1. januar 2027.',
  made: (v) => `${v} kWh* om året fra dette tag`, own: 'Bygningen selv', shared: 'Boliger i nærheden', rest: 'Solgt til nettet',
  homes: 'Boliger, der deler', of: (n, m) => `${n} af ${m}`, best: 'Passer godt', slide: 'Flere boliger bruger mere af strømmen, og hver sparer mindre.',
  plant: 'Paneler, hvis hele taget bruges', plantV: (n) => `${n}*`, plantNote: (kw, kr) => `${kw} kW*, cirka ${kr} kr.* uden moms`, back: 'Ejerens penge hjem', backNote: 'Overskuddet solgt, eller boligernes del foræret væk', years: (a, b) => `${a} eller ${b} år*`, year: (a) => `${a} år*`,
  station: 'På samme transformer', stationNote: 'Boliger nærmest tagets egen station*. Sådan en gruppe kan få en billigere nettarif.', has: 'Kortet viser, at her allerede er solceller.',
  list: 'Tage med mest at dele', city: 'Kommunale', others: 'Region og stat', all: (n) => `Vis alle ${n}`, fewer: 'Vis færre', save: (kr) => `${kr}\u00a0kr.*`, listNote: 'Sparet af boligerne tilsammen om året',
  loading: 'Henter byen', failed: '3D-byen kræver WebGL, som er slået fra i denne browser. Tallene virker stadig.', dataFailed: 'Tagene kunne ikke hentes. Tjek forbindelsen, og genindlæs siden.',
  sun: 'Årets sol*', little: 'lidt', much: 'meget', key: { on: 'Boliger, der deler', off: 'Boliger i nærheden', mark: 'Andre offentlige tage' },
  star: '* Beregnet, ikke målt.', sure: 'Hvad tallene bygger på',
  sureList: [
    'Reglerne. En lov i kraft siden 14. september 2026 lader kommuner og regioner eje solceller på deres bygninger uden et særskilt selskab. At dele med boliger over det offentlige net kræver endnu et sæt regler, sendt i høring i september 2026 med planlagt start 1. januar 2027. Den 30. december 2026 var der intet at finde om, at de er vedtaget. Det fælles system til deling ventes i 2028.',
    'Deling sparer kun prisen på selve strømmen med moms. Nettarif og elafgift skal stadig betales. Gevinsten kommer mest fra ejerens lomme: hver gang boligerne sparer 100 kr., giver ejeren afkald på 80 kr.*, den kunne have fået.',
    'Hvilke tage der er offentlige, er læst ud af OpenStreetMaps mærker og navne*, ikke tingbogen. Nogle kan være lejede, og nogle fredede bygninger må måske ikke bære paneler. Ved du bedre, kan kortet rettes.',
    'Målt: hvert tag og det, der står omkring det, med laser fra luften. Beregnet*: skygge og paneler, med metoden fra siden Tagsol. Over for syv tage med offentliggjorte tal var den midterste afvigelse 6\u00a0%, den største 16\u00a0%. Hver fri plet er fyldt, så et rigtigt anlæg bliver ofte mindre. Målingen ser ikke, hvad et tag er lavet af: glas eller græs kan tælle som frit.',
    'Hvad bygningen selv bruger*: etageareal gange et typisk forbrug pr. m². Skoler 19, daginstitutioner 29 og kontorer 42 kWh kommer fra danske kommunale bygninger (KORA, 2015). Resten er gæt. Skoler regnes for at hvile i weekender og skoleferier, hvor meget sol bliver tilovers.',
    'Boliger*: talt ud fra etager og areal, 2.000 kWh om året hver. Delingen er regnet time for time med sol og priser fra 20. december 2025 til 19. december 2026. Priserne vil ændre sig.',
    'Anlæggets pris*: installatørers listepriser uden moms, og 1\u00a0% af den om året til drift. Ikke med: et stærkere tag, kran, ny nettilslutning, driften af delingen.',
  ],
  credit: 'Kort © OpenStreetMap-bidragydere. Foto: GeoDanmark. Højder: Klimadatastyrelsen. Sol: DMI. Priser: Energinet.',
};
export const WORDS: Record<Lang, Words> = { en, da };
