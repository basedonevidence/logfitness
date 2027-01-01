// Grafieken voor het voortgangsrapport. Lijnen voor trends, kolommen voor aantallen,
// precies zoals in het goedgekeurde ontwerp.
//
// Eén regel staat hier boven alles: een ontbrekende meting wordt niet overbrugd. Waar geen
// waarde is, breekt de lijn af en blijft het punt weg. Een doorlopende lijn door een leeg
// gat zou metingen suggereren die er niet zijn.

import { KLEUR, tekst, displayTekst, asBereik, getal, datumKort } from './report-draw.mjs';

const isGetal = waarde => typeof waarde === 'number' && Number.isFinite(waarde);

/** Zet punten om naar tekenbare coördinaten. Punten zonder waarde worden `null`, zodat de
 *  tekenlus weet waar de lijn moet onderbreken. */
function coordinaten(punten, x, top, breedte, hoogte, onder, boven, plaats = null) {
  const stap = punten.length > 1 ? breedte / (punten.length - 1) : 0;
  return punten.map((punt, i) => {
    const waarde = punt.waarde !== undefined ? punt.waarde : punt.value;
    if (!isGetal(waarde)) return null;
    return {
      x: plaats ? plaats(punt, i) : x + i * stap,
      y: top + hoogte * (1 - (waarde - onder) / (boven - onder)),
      waarde,
      index: i,
      gedeeltelijk: Boolean(punt.gedeeltelijk),
      metingen: punt.metingen,
    };
  });
}

/** Het label onder een punt: de weeknaam bij weekgemiddelden, anders de datum. */
const puntLabel = punt => {
  // De ster hoort bij de week, het aantal metingen erachter: W1* · 3×. Alleen weekgemiddelden
  // dragen dat aantal. Een week met één weging is iets anders dan een week met zes, en dat
  // hoort de klant te kunnen zien.
  const basis = (punt.label || datumKort(punt.van || punt.date || '')) + (punt.gedeeltelijk ? '*' : '');
  return Number.isInteger(punt.metingen) && punt.metingen > 0 ? `${basis} · ${punt.metingen}×` : basis;
};

/** Welke labels krijgen een plaats? Passen niet alle datums naast elkaar, dan blijft om de zoveel een label staan,
 *  altijd met de laatste erbij, in plaats van tekst over tekst. */
function plaatsVoorLabels(doc, labels, stap, labelFont) {
  const breedste = Math.max(1, ...labels.map(l => doc.font('Body').fontSize(labelFont).widthOfString(l)));
  const om = labels.length > 1 ? Math.max(1, Math.ceil((breedste + 8) / stap)) : 1;
  const laatste = labels.length - 1;
  return i => Boolean(labels[i]) && (i === laatste || (i % om === 0 && laatste - i >= om));
}

/**
 * Lijngrafiek met vlakvulling, zoals de hoofdgrafiek in het ontwerp.
 * `eindLabel` zet de waarde van het laatste punt in een gouden pil, en die van het eerste
 * punt als losse tekst, net als in de bron.
 */
export function lijnGrafiek(doc, punten, { x, top, breedte, hoogte, eenheid = '', eindLabel = false, tickFont = 7, labelFont = 7, gevuld = true, periode = null }) {
  const waarden = punten.map(p => (p.waarde !== undefined ? p.waarde : p.value)).filter(isGetal);
  const { onder, boven, ticks } = asBereik(waarden);
  // Metingen op losse datums horen op hun plek in de tijd te staan. Zet je ze op volgnummer,
  // dan ziet zes weken niets trainen er hetzelfde uit als twee dagen, en dat overbrugt een
  // ontbrekende periode alsof er gemeten is.
  const dag = waarde => Date.parse(`${waarde}T12:00:00Z`);
  const spanne = periode ? dag(periode.tot) - dag(periode.van) : 0;
  const opDatum = Boolean(periode) && spanne > 0 && punten.length > 1 && punten.every(punt => typeof (punt.date || punt.van) === 'string');
  const plaats = opDatum
    ? punt => x + breedte * Math.min(1, Math.max(0, (dag(punt.date || punt.van) - dag(periode.van)) / spanne))
    : null;
  const pts = coordinaten(punten, x, top, breedte, hoogte, onder, boven, plaats);
  const echte = pts.filter(Boolean);
  if (!echte.length) return;

  // Aaneengesloten stukken: elk gat in de metingen knipt de lijn door.
  const stukken = [];
  let huidig = [];
  for (const punt of pts) {
    if (punt) huidig.push(punt);
    else if (huidig.length) { stukken.push(huidig); huidig = []; }
  }
  if (huidig.length) stukken.push(huidig);

  if (gevuld) {
    for (const stuk of stukken.filter(s => s.length > 1)) {
      doc.save();
      doc.moveTo(stuk[0].x, top + hoogte);
      for (const punt of stuk) doc.lineTo(punt.x, punt.y);
      doc.lineTo(stuk.at(-1).x, top + hoogte).closePath().clip();
      const vulling = doc.linearGradient(0, top + hoogte, 0, top);
      vulling.stop(0, KLEUR.panel).stop(1, '#5d502c');
      doc.rect(x, top, breedte, hoogte).fill(vulling);
      doc.restore();
    }
  }

  for (const waarde of ticks) {
    const y = top + hoogte * (1 - (waarde - onder) / (boven - onder));
    doc.save().strokeOpacity(0.17).lineWidth(0.45).strokeColor('#a49a7e').moveTo(x, y).lineTo(x + breedte, y).stroke().restore();
    tekst(doc, getal(waarde, Number.isInteger(waarde) ? 0 : 1), x - 12, y + 2.5, { grootte: tickFont, kleur: KLEUR.gedempt, uitlijning: 'rechts' });
  }

  const stap = punten.length > 1 ? breedte / (punten.length - 1) : 0;
  const xVan = (punt, i) => (plaats ? plaats(punt, i) : x + i * stap);
  const labels = punten.map(punt => puntLabel(punt) || ''), toon = plaatsVoorLabels(doc, labels, stap, labelFont);
  punten.forEach((punt, i) => {
    const px = xVan(punt, i);
    doc.save().strokeOpacity(0.07).lineWidth(0.4).strokeColor('#aa9a74').moveTo(px, top).lineTo(px, top + hoogte).stroke().restore();
    if (toon(i)) tekst(doc, labels[i], px, top + hoogte + 15, { grootte: labelFont, kleur: KLEUR.gedempt, uitlijning: 'midden' });
  });

  doc.save().lineWidth(2.1).lineCap('round').lineJoin('round').strokeColor(KLEUR.geel);
  for (const stuk of stukken.filter(s => s.length > 1)) {
    doc.moveTo(stuk[0].x, stuk[0].y);
    for (const punt of stuk.slice(1)) doc.lineTo(punt.x, punt.y);
    doc.stroke();
  }
  doc.restore();

  for (const punt of echte) {
    doc.save().lineWidth(1.6).circle(punt.x, punt.y, 3.4).fillAndStroke(KLEUR.panel, KLEUR.geel).restore();
  }
  const laatste = echte.at(-1);
  doc.save().lineWidth(0.6).circle(laatste.x, laatste.y, 8).stroke('#6b5c32').restore();
  doc.circle(laatste.x, laatste.y, 3.5).fill(KLEUR.geel);

  if (eindLabel) {
    const eerste = echte[0];
    if (eerste !== laatste) tekst(doc, `${getal(eerste.waarde)} ${eenheid}`.trim(), eerste.x + 7, eerste.y - 10, { grootte: 9, font: 'Bold' });
    const pil = `${getal(laatste.waarde)} ${eenheid}`.trim();
    // Ligt het laatste punt hoog in het vlak, dan zou de pil tegen de tekst boven de grafiek
    // botsen. Hij gaat dan onder het punt staan in plaats van erboven.
    const hoog = (laatste.y - top) < hoogte * 0.3;
    const pilTop = hoog ? laatste.y + 11 : laatste.y - 29;
    doc.roundedRect(laatste.x - 30, pilTop, 60, 19, 9.5).fill(KLEUR.geel);
    tekst(doc, pil, laatste.x, pilTop + 12.7, { grootte: 7.4, font: 'Bold', kleur: KLEUR.bg, uitlijning: 'midden' });
  }
}

/** Kolomgrafiek voor aantallen, zoals de trainingen per week. Nul is hier een echte waarde:
 *  niet getraind is een waarneming, geen ontbrekende meting. */
export function kolomGrafiek(doc, punten, { x, top, breedte, hoogte, tickFont = 6.6, labelFont = 6.8, gepland = null, vorm = 'telling' }) {
  const waarden = punten.map(p => (p.waarde !== undefined ? p.waarde : p.value)).filter(isGetal);
  const max = Math.max(1, ...waarden, isGetal(gepland) ? gepland : 0);
  const stappen = Math.min(max, 4);
  for (let i = 0; i <= stappen; i += 1) {
    const waarde = Math.round((max / stappen) * i);
    const y = top + hoogte * (1 - waarde / max);
    doc.save().strokeOpacity(0.17).lineWidth(0.4).strokeColor('#7e755c').moveTo(x, y).lineTo(x + breedte, y).stroke().restore();
    tekst(doc, String(waarde), x - 9, y + 2.4, { grootte: tickFont, kleur: KLEUR.gedempt, uitlijning: 'rechts' });
  }
  // De geplande frequentie als stippellijn, alleen wanneer die echt is vastgelegd.
  if (isGetal(gepland) && gepland > 0) {
    const y = top + hoogte * (1 - gepland / max);
    doc.save().strokeOpacity(0.55).lineWidth(0.8).dash(3, { space: 3 }).strokeColor(KLEUR.goud)
      .moveTo(x, y).lineTo(x + breedte, y).stroke().undash().restore();
  }
  const breedtePerKolom = breedte / punten.length;
  const kolomBreedte = Math.min(25, breedtePerKolom * 0.62);
  const labels = punten.map(punt => puntLabel(punt) || ''), toon = plaatsVoorLabels(doc, labels, breedtePerKolom, labelFont);
  const inStaaf = waarde => getal(waarde, Math.abs(waarde) >= 100 || Number.isInteger(waarde) ? 0 : 1);
  // Past een van de getallen niet in zijn staaf, dan staat er in geen enkele een getal: de as en de regel eronder zeggen het dan.
  const metGetal = waarden.every(waarde => doc.font('Bold').fontSize(8).widthOfString(inStaaf(waarde)) <= kolomBreedte);
  punten.forEach((punt, i) => {
    const waarde = punt.waarde !== undefined ? punt.waarde : punt.value;
    const midden = x + (i + 0.5) * breedtePerKolom;
    doc.roundedRect(midden - kolomBreedte / 2, top, kolomBreedte, hoogte, 3).fill('#24241e');
    if (isGetal(waarde) && waarde > 0) {
      const kolomHoogte = hoogte * (waarde / max);
      doc.save();
      doc.roundedRect(midden - kolomBreedte / 2, top + hoogte - kolomHoogte, kolomBreedte, kolomHoogte, 3).clip();
      const vulling = doc.linearGradient(0, top + hoogte, 0, top);
      vulling.stop(0, '#b79b48').stop(1, KLEUR.geel);
      doc.rect(midden - kolomBreedte / 2, top, kolomBreedte, hoogte).fill(vulling);
      doc.restore();
      if (metGetal) tekst(doc, inStaaf(waarde), midden, top + hoogte - kolomHoogte + 11, { grootte: 8, font: 'Bold', kleur: '#15160f', uitlijning: 'midden' });
    } else if (vorm === 'telling' && waarde === 0) {
      // Niet getraind is een waarneming: die nul is echt en hoort er te staan.
      tekst(doc, '0', midden, top + hoogte - 4, { grootte: 7.4, font: 'Bold', kleur: KLEUR.vaag, uitlijning: 'midden' });
    } else {
      // Een week zonder enkele meting is geen nul. Het lege spoor blijft staan met een streepje,
      // zodat zichtbaar is dat er niets gemeten is in plaats van dat het nul zou zijn.
      tekst(doc, '–', midden, top + hoogte - 4, { grootte: 7.4, kleur: KLEUR.vaag, uitlijning: 'midden' });
    }
    if (toon(i)) tekst(doc, labels[i], midden, top + hoogte + 15, { grootte: labelFont, kleur: KLEUR.gedempt, uitlijning: 'midden' });
  });
}

/** Tekent één grafiek met kop en toelichting. Geeft de onderkant terug, zodat de oproeper
 *  weet waar de volgende mag beginnen en grafiek en uitleg altijd op dezelfde pagina blijven. */
export function grafiekBlok(doc, grafiek, { x, top, breedte, hoogte, groot = false, gepland = null, periode = null }) {
  const { marge: M } = { marge: x };
  // 92 en niet 82: de regel onder de grote grafiek staat op hoogte + 87 en viel anders onder het kader.
  const paneelHoogte = hoogte + (groot ? 92 : 56);
  if (groot) doc.roundedRect(x, top, breedte, paneelHoogte, 12).fillAndStroke(KLEUR.panel, '#37342a');

  const binnenX = groot ? x + 49 : x + 29;
  const binnenBreedte = breedte - (groot ? 83 : 45);
  const kopY = top + (groot ? 25 : 18);

  if (groot) {
    displayTekst(doc, grafiek.volgnummer, x + 17, kopY, 10, KLEUR.goud);
    displayTekst(doc, grafiek.titel.toUpperCase(), x + 39, kopY + 2, 21, KLEUR.wit);
    if (grafiek.detail) tekst(doc, grafiek.detail, x + breedte - 17, kopY - 1, { grootte: 6.7, kleur: KLEUR.gedempt, uitlijning: 'rechts', spatiering: 0.4 });
  } else {
    tekst(doc, `${grafiek.volgnummer} / ${grafiek.kop}`, x, kopY - 12, { grootte: 7.2, kleur: KLEUR.goud, spatiering: 1 });
    displayTekst(doc, grafiek.titel.toUpperCase(), x, kopY + 11, 20, KLEUR.wit);
  }

  const grafiekTop = top + (groot ? 50 : 45);
  const punten = grafiek.punten || [];
  if (grafiek.soort === 'kolom') {
    kolomGrafiek(doc, punten, { x: binnenX, top: grafiekTop, breedte: binnenBreedte, hoogte, gepland: gepland ?? grafiek.gepland ?? null, vorm: grafiek.vorm });
  } else {
    lijnGrafiek(doc, punten, { x: binnenX, top: grafiekTop, breedte: binnenBreedte, hoogte, eenheid: grafiek.eenheid, eindLabel: groot, labelFont: groot ? 7.2 : 6.8, periode: grafiek.vorm === 'weekgemiddelde' ? null : periode });
  }

  let onder = grafiekTop + hoogte + 22;
  if (groot) {
    // De regel onder de grafiek: de toelichting van de coach, of anders de feitelijke
    // samenvatting. Nooit een losse stip zonder tekst.
    const regel = grafiek.toelichting || samenvattingsRegel(grafiek);
    doc.save().lineWidth(0.5).strokeColor('#33332a').moveTo(x + 18, onder).lineTo(x + breedte - 18, onder).stroke().restore();
    if (regel) {
      doc.circle(x + 21, onder + 13, 2.2).fill(KLEUR.geel);
      tekst(doc, regel, x + 30, onder + 15, { grootte: 7.4, kleur: '#c2bdaa' });
    }
    if (grafiek.detail) tekst(doc, methodeNotitie(grafiek), x + breedte - 17, onder + 15, { grootte: 6.7, kleur: KLEUR.vaag, uitlijning: 'rechts' });
    onder += 22;
  } else {
    const regel = grafiek.toelichting || samenvattingsRegel(grafiek);
    if (regel) tekst(doc, regel, x, onder + 6, { grootte: 7.2, kleur: KLEUR.gedempt });
    onder += 14;
  }
  return onder;
}

/** De feitelijke regel onder een kleine grafiek wanneer de coach zelf niets schreef.
 *  Beschrijft wat er gemeten is, nooit wat het zou betekenen. */
export function samenvattingsRegel(grafiek) {
  const v = grafiek.vergelijking;
  if (grafiek.key === 'sessies') {
    const totaal = (grafiek.punten || []).reduce((som, punt) => som + (punt.waarde ?? punt.value ?? 0), 0);
    return `${totaal} afgewerkte ${totaal === 1 ? 'training' : 'trainingen'} in deze periode`;
  }
  if (!v?.betrouwbaar) return v?.reden || null;
  const eenheid = grafiek.eenheid ? ` ${grafiek.eenheid}` : '';
  const basis = `${getal(v.start.waarde)} naar ${getal(v.eind.waarde)}${eenheid}`;
  return grafiek.vorm === 'weekgemiddelde' ? `${basis} / weekgemiddelden` : basis;
}

/** De methodenotitie rechtsonder bij de grote grafiek. */
function methodeNotitie(grafiek) {
  // Meer gewicht bij minder herhalingen is geen krachttoename. Staat het aantal herhalingen
  // niet vast, dan zegt de notitie dat ook in plaats van "zelfde uitvoering" te beweren.
  if (grafiek.key === 'strength' && grafiek.eenheid === 'herhalingen') return 'Zelfde oefening, zonder gewicht';
  if (grafiek.key === 'strength') return grafiek.detail && / \/ \d+ HERH\./.test(grafiek.detail)
    ? 'Zelfde oefening, zelfde herhalingen'
    : 'Zelfde oefening, wisselende herhalingen';
  if (grafiek.key === 'e1rm') return 'Schatting (Epley), geen gemeten maximum';
  if (grafiek.vorm === 'weekgemiddelde') return 'Weekgemiddelden';
  return '';
}
