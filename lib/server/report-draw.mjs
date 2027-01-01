// Tekengereedschap voor het voortgangsrapport, overgezet uit het goedgekeurde ontwerp
// (build_mdk_report_premium.py). A4 is in pdfkit exact even groot als in reportlab
// (595,28 x 841,89 pt), dus alle maten uit dat ontwerp gelden hier een op een.
//
// Twee dingen wijken bewust af van de bron:
//  1. De ronde badge met "04 WEKEN" is afgekeurd en zit hier niet in. De periode staat
//     als rustige tekstregel: "Periode: <van> - <tot>".
//  2. De metaalglans op de grote titels gaat via glyphvormen in plaats van via
//     tekstrendermodus 7. pdfkit zet zijn eigen q...Q om tekst heen en dat herstel
//     gooit een knippad uit de tekst meteen weg; met vectorvormen kan het verloop wel.

export const KLEUR = {
  bg: '#0a0b0b',
  panel: '#111313',
  wit: '#f5f2e9',
  gedempt: '#aaa9a2',
  vaag: '#73766f',
  goud: '#c8aa67',
  geel: '#f1d15b',
  rand: '#35332a',
};

export const BLAD = { breedte: 595.28, hoogte: 841.89, marge: 35 };
export const KOLOM = BLAD.breedte - BLAD.marge * 2;

const MAANDEN = ['jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec'];

/** 2026-09-17 wordt "17 sep". Met jaar erbij wanneer dat nodig is om verwarring te vermijden. */
export function datumKort(datum, { jaar = false } = {}) {
  if (typeof datum !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(datum)) return '';
  const [j, m, d] = datum.split('-');
  return `${Number(d)} ${MAANDEN[Number(m) - 1]}${jaar ? ' ' + j : ''}`;
}

/** Een periode zoals ze in de kop staat. Het jaar staat één keer achteraan, of twee keer
 *  wanneer de periode over een jaargrens loopt. */
export function periodeTekst(van, tot) {
  if (!van || !tot) return '';
  const zelfdeJaar = van.slice(0, 4) === tot.slice(0, 4);
  return zelfdeJaar ? `${datumKort(van)} - ${datumKort(tot, { jaar: true })}` : `${datumKort(van, { jaar: true })} - ${datumKort(tot, { jaar: true })}`;
}

/** Nederlandse notatie: komma als decimaalteken. */
export const getal = (waarde, decimalen = 1) =>
  typeof waarde === 'number' && Number.isFinite(waarde)
    ? String(Number(waarde.toFixed(decimalen))).replace('.', ',')
    : '';

/** Bereik voor een as. Houdt de lijn van de rand af en werkt ook wanneer alle waarden
 *  gelijk zijn: dan zou een berekend bereik nul breed worden en de lijn buiten beeld vallen. */
export function asBereik(waarden, { stappen = 4, vanaNul = false } = {}) {
  const echte = waarden.filter(w => typeof w === 'number' && Number.isFinite(w));
  if (!echte.length) return { onder: 0, boven: 1, ticks: [0, 1] };
  let min = Math.min(...echte), max = Math.max(...echte);
  if (vanaNul) min = Math.min(0, min);
  if (min === max) { const marge = Math.abs(min) * 0.05 || 1; min -= marge; max += marge; }
  const ruwe = (max - min) / (stappen - 1);
  const grootte = Math.pow(10, Math.floor(Math.log10(ruwe)));
  const stap = [1, 2, 2.5, 5, 10].map(f => f * grootte).find(s => s >= ruwe) || grootte * 10;
  const onder = Math.floor(min / stap) * stap;
  const boven = Math.ceil(max / stap) * stap;
  const ticks = [];
  for (let t = onder; t <= boven + stap / 1000; t += stap) ticks.push(Number(t.toFixed(6)));
  return { onder, boven, ticks };
}

/** Tekent tekst als vectorvormen. Nodig voor alles wat een verloop moet dragen, en meteen
 *  het scherpste resultaat. Geeft de breedte terug zodat de oproeper kan uitlijnen. */
export function vormTekst(doc, tekst, x, basislijn, grootte, fontnaam, { spatiering = 0 } = {}) {
  doc.font(fontnaam);
  const font = doc._font.font, schaal = grootte / font.unitsPerEm;
  const run = font.layout(String(tekst));
  let pen = x;
  run.glyphs.forEach((glyph, i) => {
    const pos = run.positions[i];
    const gx = pen + (pos.xOffset || 0) * schaal, gy = basislijn - (pos.yOffset || 0) * schaal;
    for (const cmd of glyph.path.commands) {
      const a = cmd.args;
      if (cmd.command === 'moveTo') doc.moveTo(gx + a[0] * schaal, gy - a[1] * schaal);
      else if (cmd.command === 'lineTo') doc.lineTo(gx + a[0] * schaal, gy - a[1] * schaal);
      else if (cmd.command === 'quadraticCurveTo') doc.quadraticCurveTo(gx + a[0] * schaal, gy - a[1] * schaal, gx + a[2] * schaal, gy - a[3] * schaal);
      else if (cmd.command === 'bezierCurveTo') doc.bezierCurveTo(gx + a[0] * schaal, gy - a[1] * schaal, gx + a[2] * schaal, gy - a[3] * schaal, gx + a[4] * schaal, gy - a[5] * schaal);
      else if (cmd.command === 'closePath') doc.closePath();
    }
    pen += pos.xAdvance * schaal + spatiering;
  });
  return pen - x - (run.glyphs.length ? spatiering : 0);
}

/** Breedte van een vectortekst zonder hem te tekenen, voor uitlijnen rechts of gecentreerd. */
export function vormBreedte(doc, tekst, grootte, fontnaam, { spatiering = 0 } = {}) {
  doc.font(fontnaam);
  const font = doc._font.font, schaal = grootte / font.unitsPerEm;
  const run = font.layout(String(tekst));
  const som = run.positions.reduce((n, pos) => n + pos.xAdvance * schaal, 0);
  return som + Math.max(0, run.glyphs.length - 1) * spatiering;
}

/** Displaytekst in één kleur, uitgelijnd. Gebruikt vectorvormen zodat spatiering en
 *  uitlijning overal op dezelfde manier werken als bij de titels met verloop. */
export function displayTekst(doc, tekst, x, basislijn, grootte, kleur, { uitlijning = 'links', spatiering = 0, font = 'Display' } = {}) {
  let start = x;
  if (uitlijning !== 'links') {
    const breedte = vormBreedte(doc, tekst, grootte, font, { spatiering });
    start = uitlijning === 'rechts' ? x - breedte : x - breedte / 2;
  }
  vormTekst(doc, tekst, start, basislijn, grootte, font, { spatiering });
  doc.fillColor(kleur).fill('even-odd');
  return start;
}

/** De zilveren glans van de grote koppen: wit naar grijs naar wit, over de letterhoogte. */
export function metaalTekst(doc, tekst, x, basislijn, grootte) {
  const verloop = doc.linearGradient(0, basislijn - grootte, 0, basislijn);
  verloop.stop(0, '#a3a69f').stop(0.55, '#faf8f0').stop(1, '#f9f7ef');
  vormTekst(doc, tekst, x, basislijn, grootte, 'Display');
  doc.fill(verloop, 'even-odd');
}

/** Gewone tekst. pdfkit rekent vanaf de bovenkant van de regel; het ontwerp rekent vanaf de
 *  basislijn, dus we trekken de hoogte van de letter eraf om dezelfde coördinaten te kunnen
 *  overnemen. */
export function tekst(doc, waarde, x, basislijn, { grootte = 10, font = 'Body', kleur = KLEUR.wit, uitlijning = 'links', spatiering = 0 } = {}) {
  doc.font(font).fontSize(grootte).fillColor(kleur);
  const breedte = doc.widthOfString(String(waarde), { characterSpacing: spatiering });
  const start = uitlijning === 'rechts' ? x - breedte : uitlijning === 'midden' ? x - breedte / 2 : x;
  doc.text(String(waarde), start, basislijn - doc.currentLineHeight() * 0.78, { lineBreak: false, characterSpacing: spatiering });
  return breedte;
}

/** Tekst die over meerdere regels loopt. Geeft de basislijn onder de laatste regel terug,
 *  zodat wat erna komt niet over de tekst heen valt. Kapt nooit stilzwijgend af. */
/** Breekt tekst in regels. Een lege regel in de brontekst scheidt alinea's; die blijft staan,
 *  zodat de klant leest wat de coach schreef en niet één aaneengesloten blok. */
function breekAf(doc, waarde, breedte, grootte, font) {
  doc.font(font).fontSize(grootte);
  const regels = [];
  const alineas = String(waarde || '').split(/\n{2,}/).map(deel => deel.trim()).filter(Boolean);
  alineas.forEach((alinea, index) => {
    if (index > 0) regels.push('');
    let huidig = '';
    for (const woord of alinea.split(/\s+/).filter(Boolean)) {
      const kandidaat = huidig ? `${huidig} ${woord}` : woord;
      if (doc.widthOfString(kandidaat) > breedte && huidig) { regels.push(huidig); huidig = woord; } else huidig = kandidaat;
    }
    if (huidig) regels.push(huidig);
  });
  return regels;
}

export function loopTekst(doc, waarde, x, basislijn, breedte, { grootte = 10.1, regelhoogte = 15, kleur = KLEUR.wit, font = 'Body', maxRegels = null } = {}) {
  const regels = breekAf(doc, waarde, breedte, grootte, font);
  const teTonen = maxRegels ? regels.slice(0, maxRegels) : regels;
  let y = basislijn;
  for (const regel of teTonen) { if (regel) tekst(doc, regel, x, y, { grootte, font, kleur }); y += regelhoogte; }
  return { basislijn: y - regelhoogte, regels: teTonen.length, rest: regels.slice(teTonen.length) };
}

/** Hoeveel regels een tekst inneemt, zonder te tekenen. Voor de paginaplanning. */
export function regelAantal(doc, waarde, breedte, { grootte = 10.1, font = 'Body' } = {}) {
  // Exact dezelfde telling als loopTekst, inclusief de lege regel tussen alinea's, anders
  // klopt de hoogte van de kaart niet meer met wat erin getekend wordt.
  return breekAf(doc, waarde, breedte, grootte, font).length;
}

/** De achtergrond: warm zwart, een zachte gloed rechtsboven, stromende gouden lijnen en
 *  het gouden randje links. Staat op elke pagina zodat het rapport één geheel blijft. */
export function achtergrond(doc) {
  const { breedte: W, hoogte: H, marge: M } = BLAD;
  doc.rect(0, 0, W, H).fill(KLEUR.bg);
  doc.save();
  for (let straal = 350; straal > 15; straal -= 10) {
    doc.fillOpacity(0.004).circle(W + 85, 128, straal).fill('#bb893b');
  }
  doc.restore();
  doc.save().strokeOpacity(0.13).lineWidth(0.42).strokeColor(KLEUR.goud);
  for (let i = 0; i < 18; i += 1) {
    doc.moveTo(W + 20, 69 + i * 7)
      .bezierCurveTo(W - 180, 84 + i * 6, W - 7, 186 + i * 4, W - 207, 244 + i * 4)
      .stroke();
  }
  doc.restore();
  doc.rect(0, 0, 4, H).fill('#6b552c');
  doc.rect(0, 0, 4, 265).fill(KLEUR.goud);
  return M;
}

/** Breekt de naam van een zaak in regels die binnen de breedte blijven, desnoods midden in een lang woord. */
function naamRegels(doc, naam, breedte, spatiering) {
  const past = regel => doc.widthOfString(regel, { characterSpacing: spatiering }) <= breedte;
  const regels = [];
  let huidig = '';
  for (const woord of naam.split(' ')) {
    const kandidaat = huidig ? `${huidig} ${woord}` : woord;
    if (past(kandidaat)) { huidig = kandidaat; continue; }
    if (huidig) regels.push(huidig);
    huidig = '';
    for (const teken of woord) {
      if (huidig && !past(huidig + teken)) { regels.push(huidig); huidig = ''; }
      huidig += teken;
    }
  }
  if (huidig) regels.push(huidig);
  return regels;
}

/** Links in de kop bij een andere zaak: haar naam, zonder logo, met de naam van de app eronder. Een lange naam gaat over
 *  meer regels en zo nodig kleiner, en blijft weg van wat rechts staat (`bezet` is die breedte). */
function zaakKop(doc, zaak, bezet) {
  const { breedte: W, marge: M } = BLAD;
  const breedte = Math.max(200, W - 2 * M - bezet - 16);
  let grootte, spatiering, regels;
  for (grootte of [9.4, 8.4, 7.4]) {
    spatiering = 1.1 * grootte / 9.4;
    doc.font('Bold').fontSize(grootte);
    regels = naamRegels(doc, zaak.toUpperCase(), breedte, spatiering);
    if (regels.length <= 2) break;
  }
  // Met één regel staat alles op dezelfde hoogte als bij MDK; elke regel meer schuift het blok half omhoog en omlaag.
  const eerste = 43 - (regels.length - 1) * 6;
  regels.forEach((regel, i) => tekst(doc, regel, M, eerste + i * 11, { grootte, font: 'Bold', spatiering }));
  tekst(doc, 'MEER DAN KRACHTTRAINING', M, eerste + (regels.length - 1) * 11 + 14, { grootte: 6.4, kleur: KLEUR.gedempt, spatiering: 1.05 });
}

/** De merkbalk bovenaan, met logo, naam en de aanduiding rechts. Voor een andere zaak: enkel haar naam, zie zaakKop. */
export function kop(doc, { logo, zaak = null, rechtsboven, rechtsonder }) {
  const { breedte: W, marge: M } = BLAD;
  if (zaak) {
    const meet = (waarde, grootte, spatiering) => (waarde ? doc.font('Body').fontSize(grootte).widthOfString(waarde, { characterSpacing: spatiering }) : 0);
    zaakKop(doc, zaak, Math.max(meet(rechtsboven, 7.2, 1), meet(rechtsonder, 6.1, 0.5)));
  } else {
    if (logo) doc.image(logo, M, 23, { fit: [63, 44] });
    tekst(doc, 'MDK COACHING', M + 78, 43, { grootte: 9.4, font: 'Bold', spatiering: 1.1 });
    tekst(doc, 'MEER DAN KRACHTTRAINING', M + 78, 57, { grootte: 6.4, kleur: KLEUR.gedempt, spatiering: 1.05 });
  }
  tekst(doc, rechtsboven, W - M, 40, { grootte: 7.2, kleur: KLEUR.goud, uitlijning: 'rechts', spatiering: 1 });
  if (rechtsonder) tekst(doc, rechtsonder, W - M, 54, { grootte: 6.1, kleur: KLEUR.gedempt, uitlijning: 'rechts', spatiering: 0.5 });
  doc.save().lineWidth(0.55).strokeColor('#6a5938').moveTo(M, 82).lineTo(W - M, 82).stroke().restore();
  doc.rect(M, 81, 50, 2).fill(KLEUR.geel);
}

/** De voet, met paginanummer. */
export function voet(doc, { pagina, totaal, notitie, zaak = null }) {
  const { breedte: W, marge: M } = BLAD;
  displayTekst(doc, 'MEER DAN KRACHTTRAINING.', M, 814, 12.2, '#b5ac96');
  tekst(doc, `${zaak ? '' : 'MDK / '}${String(pagina).padStart(2, '0')}${totaal > 1 ? ` VAN ${String(totaal).padStart(2, '0')}` : ''}`, W - M, 813, { grootte: 7, font: 'Bold', kleur: KLEUR.goud, uitlijning: 'rechts', spatiering: 0.6 });
  // De notitie mag over twee regels, anders valt het einde van de zin buiten het blad.
  if (notitie) {
    const regels = [];
    doc.font('Body').fontSize(6.3);
    let huidig = '';
    for (const woord of String(notitie).split(/\s+/).filter(Boolean)) {
      const kandidaat = huidig ? `${huidig} ${woord}` : woord;
      if (doc.widthOfString(kandidaat) > W - 2 * M && huidig) { regels.push(huidig); huidig = woord; } else huidig = kandidaat;
    }
    if (huidig) regels.push(huidig);
    const tweeRegels = regels.slice(0, 2);
    tweeRegels.forEach((regel, i) => tekst(doc, regel, M, 829 + i * 8, { grootte: 6.3, kleur: KLEUR.vaag }));
  }
}

/** De doorlopende gouden balk met de kerncijfers. Blijft korter wanneer er minder dan drie
 *  betrouwbare cijfers zijn; een leeg vakje opvullen zou het rapport oneerlijk maken. */
export function kernBalk(doc, cijfers, top, { hoogte = 72 } = {}) {
  const { marge: M } = BLAD;
  if (!cijfers.length) return top;
  doc.save();
  doc.roundedRect(M, top, KOLOM, hoogte, 11).clip();
  const verloop = doc.linearGradient(M, 0, M + KOLOM, 0);
  verloop.stop(0, '#a78648').stop(0.53, '#edcf82').stop(1, '#c5a465');
  doc.rect(M, top, KOLOM, hoogte).fill(verloop);
  doc.restore();
  const kolom = KOLOM / cijfers.length;
  for (let i = 1; i < cijfers.length; i += 1) {
    doc.save().strokeOpacity(0.5).lineWidth(0.55).strokeColor('#6b5229')
      .moveTo(M + kolom * i, top + 14).lineTo(M + kolom * i, top + hoogte - 14).stroke().restore();
  }
  cijfers.forEach((cijfer, i) => {
    const midden = M + kolom * (i + 0.5);
    displayTekst(doc, cijfer.getal, midden, top + 41, 32, '#11130e', { uitlijning: 'midden' });
    tekst(doc, cijfer.bijschrift, midden, top + 58, { grootte: 6.6, font: 'Bold', kleur: '#393220', uitlijning: 'midden', spatiering: 0.35 });
  });
  return top + hoogte;
}
