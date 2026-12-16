// De rekenregels van voeding op één plaats (10/12/2026, API-laag fase 2).
//
// Waarom: het totaal van een dag, de doelen en de stand tegenover die doelen werden op meerdere
// plaatsen apart uitgerekend (voedingspagina, beginscherm, datapaneel, server). Een smartphone-app
// zou dat nog eens moeten nabouwen. Dit bestand is de enige plaats waar die regels staan. De server
// rekent ermee (lib/server/log-handler.mjs, actie voeding-dag) en de web-app ook, zodat de dag ook
// zonder verbinding klopt en beide altijd hetzelfde getal tonen.
//
// Zuivere functies: geen databank, geen scherm, geen taal, geen imports.

export const MACROS = ['kcal', 'eiwit', 'kh', 'vet', 'vezels'];
export const MAALTIJDEN = ['ontbijt', 'lunch', 'diner', 'snack'];

// Een getal uit wat bewaard is: een getal, of tekst met een punt of een komma. Al de rest is null.
export function getal(waarde) {
  if (waarde === null || waarde === undefined || waarde === '' || typeof waarde === 'boolean') return null;
  const n = Number(String(waarde).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
const rond = n => Math.round(n);
const rond1 = n => Math.round(n * 10) / 10;

export const itemsVan = rij => Array.isArray(rij?.data?.items) ? rij.data.items : [];
// De maaltijd van een rij. Onbekend of leeg telt als snack, zoals de voedingspagina dat altijd deed.
export const maaltijdVan = rij => MAALTIJDEN.includes(rij?.data?.maaltijd) ? rij.data.maaltijd : 'snack';

// De som van een lijst items, niet afgerond. Een veld zonder bruikbaar getal telt als 0.
export function somVan(items) {
  const som = { kcal: 0, eiwit: 0, kh: 0, vet: 0, vezels: 0 };
  for (const item of Array.isArray(items) ? items : []) for (const veld of MACROS) som[veld] += getal(item?.[veld]) || 0;
  return som;
}
// De som van alle items van een reeks rijen (nutrition_logs), niet afgerond.
export const somVanRijen = rijen => somVan((Array.isArray(rijen) ? rijen : []).flatMap(itemsVan));
// Zoals het totaal getoond wordt: kcal zonder decimalen, grammen op één decimaal.
export const afgerond = som => ({ kcal: rond(som.kcal), eiwit: rond1(som.eiwit), kh: rond1(som.kh), vet: rond1(som.vet), vezels: rond1(som.vezels) });

// De doelen uit een doelenrij (targets.data). Alleen een getal boven 0 is een doel; al de rest is
// "geen doel" (null). Er wordt nooit een doel verzonnen.
export function doelenVan(data) {
  const doel = waarde => { const n = getal(waarde); return n !== null && n > 0 ? n : null; };
  return {
    kcal: doel(data?.target_kcal),
    eiwit: doel(data?.target_eiwit_g ?? data?.target_eiwit),
    kh: doel(data?.target_kh_g ?? data?.target_kh),
    vet: doel(data?.target_vet_g ?? data?.target_vet),
    vezels: doel(data?.target_vezels_g),
  };
}

// De stand van de dag tegenover de doelen.
//   kcal:   gegeten en doel als hele getallen; rest = doel - gegeten (onder 0 = te veel);
//           deel = hoe vol de ring staat (0 tot 1); toon = neutraal (geen doel), accent of over.
//   macro:  gegeten op één decimaal, doel als heel getal, procent van 0 tot 100;
//           toon = neutraal, accent, over (boven het doel) of groen (vezels op of boven het doel:
//           meer vezels is goed).
export function dagStand(som, doelen) {
  const s = som || somVan([]), d = doelen || doelenVan(null);
  const gegeten = rond(s.kcal);
  const kcal = d.kcal === null
    ? { gegeten, doel: null, rest: null, deel: 0, toon: 'neutraal' }
    : { gegeten, doel: rond(d.kcal), rest: rond(d.kcal) - gegeten, deel: Math.min(1, Math.max(0, s.kcal) / d.kcal), toon: rond(d.kcal) - gegeten >= 0 ? 'accent' : 'over' };
  const uit = { kcal };
  for (const veld of ['eiwit', 'kh', 'vet', 'vezels']) {
    const doel = d[veld];
    uit[veld] = doel === null
      ? { gegeten: rond1(s[veld]), doel: null, procent: 0, toon: 'neutraal' }
      : {
        gegeten: rond1(s[veld]), doel: rond(doel), procent: Math.round(Math.min(1, s[veld] / doel) * 100),
        toon: veld === 'vezels' ? (s[veld] >= doel ? 'groen' : 'accent') : (s[veld] > doel ? 'over' : 'accent'),
      };
  }
  return uit;
}

// De dag per maaltijd, in de vaste volgorde. Elke maaltijd staat erin, ook als ze leeg is.
export function perMaaltijd(rijen) {
  const groepen = Object.fromEntries(MAALTIJDEN.map(m => [m, []]));
  for (const rij of Array.isArray(rijen) ? rijen : []) groepen[maaltijdVan(rij)].push(...itemsVan(rij));
  return MAALTIJDEN.map(maaltijd => ({ maaltijd, aantal: groepen[maaltijd].length, totaal: afgerond(somVan(groepen[maaltijd])) }));
}

// Alles wat een scherm over één dag nodig heeft, uit de rijen van die dag en de doelenrij.
export function dagOverzicht(rijen, doelenData) {
  const som = somVanRijen(rijen), doelen = doelenVan(doelenData);
  return { totaal: afgerond(som), doelen, stand: dagStand(som, doelen), maaltijden: perMaaltijd(rijen) };
}

// --- porties -----------------------------------------------------------------
export const PORTIE_MIN = 1, PORTIE_MAX = 2000;
// De waarden per 100 gram (of ml) van een product uit de lijst. Een merkproduct geeft ze zelf mee;
// anders volgen ze uit de standaardportie.
export function per100Van(item) {
  if (item?.per100) return { ...item.per100, vezels: item.per100.vezels || 0 };
  const basis = getal(item?.portie?.grams) || 100, m = item?.macros || {};
  const per = veld => ((getal(m[veld]) || 0) / basis) * 100;
  return { kcal: per('kcal'), eiwit: per('eiwit'), vet: per('vet'), kh: per('kh'), vezels: per('vezels') };
}
// Een gewicht binnen de grenzen: een heel getal van 1 tot 2000.
export const portieGram = gram => Math.max(PORTIE_MIN, Math.min(PORTIE_MAX, Math.round(getal(gram) ?? NaN) || PORTIE_MIN));
// Wat een portie van zoveel gram bevat: kcal zonder decimalen, grammen op één decimaal.
export function portieVan(per100, gram) {
  const grams = portieGram(gram), f = grams / 100;
  return { grams, kcal: rond(per100.kcal * f), eiwit: rond1(per100.eiwit * f), vet: rond1(per100.vet * f), kh: rond1(per100.kh * f), vezels: rond1(per100.vezels * f) };
}
