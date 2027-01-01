// Bouwt het voortgangsrapport als echte PDF. Drie sjablemen op dezelfde huisstijl:
// Highlights (3 grafieken, 1 pagina), Verdieping (5, 2 pagina's) en Compleet (7, 2 tot 3).
//
// Dit draait op de server en nergens anders. De bytes die hier uit komen zijn dezelfde
// bytes die de coach in de voorvertoning ziet en die de klant als bijlage krijgt; dat is
// waar door hoe het gebouwd is, niet omdat het beloofd wordt.

import PDFDocument from 'pdfkit';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KLEUR, BLAD, KOLOM, achtergrond, kop, voet, kernBalk, tekst, displayTekst, metaalTekst, loopTekst, regelAantal, periodeTekst } from './report-draw.mjs';
import { grafiekBlok, samenvattingsRegel } from './report-charts.mjs';

const WORTEL = path.resolve(fileURLToPath(new URL('../..', import.meta.url)));
const PAD = {
  display: path.join(WORTEL, 'assets/fonts/bebas-neue.ttf'),
  logo: path.join(WORTEL, 'assets/icons/logo-mdk.png'),
};

// Arial staat op elke Mac en op de Vercel-runtime niet. Daarom zoeken we een lopende letter
// in een vaste volgorde en vallen we terug op de ingebouwde Helvetica van PDF, die geen
// bestand nodig heeft. Zonder deze val zou een rapport op de server niet te maken zijn.
const LOPEND = [
  '/System/Library/Fonts/Supplemental/Arial.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
];
const LOPEND_VET = [
  '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
];

async function eersteBestaande(paden) {
  for (const pad of paden) {
    try { await readFile(pad); return pad; } catch { /* volgende proberen */ }
  }
  return null;
}

const HOOGTE = { groot: 70, klein: 42 };

/** Verdeelt de grafieken over pagina's. De eerste grafiek staat altijd groot en alleen;
 *  daarna gaan ze twee per rij. Een grafiek en zijn toelichting blijven samen op één pagina. */
function paginaIndeling(grafieken, sjabloon) {
  const rest = grafieken.slice(1);
  const rijen = [];
  for (let i = 0; i < rest.length; i += 2) rijen.push(rest.slice(i, i + 2));
  if (sjabloon === 'highlights') return [{ groot: grafieken[0], rijen: rijen.slice(0, 1) }];
  const eerstePagina = { groot: grafieken[0], rijen: rijen.slice(0, 1) };
  const verder = rijen.slice(1);
  const paginas = [eerstePagina];
  for (let i = 0; i < verder.length; i += 2) paginas.push({ groot: null, rijen: verder.slice(i, i + 2) });
  return paginas;
}

/** Hoe hoog de coachkaart wordt met deze tekst. Nodig om hem te plaatsen voordat hij getekend is. */
function coachKaartHoogte(doc, rapport, breedte) {
  const regels = Math.max(1, regelAantal(doc, rapport.boodschap, breedte - 87, { grootte: 10.1 }));
  // De focus wordt net zo gemeten als de boodschap. Zonder dat liep een focus van meer dan
  // twee regels onder de rand van de kaart door, tot tegen de voettekst aan.
  const focusRegels = rapport.focus ? Math.max(1, regelAantal(doc, rapport.focus, breedte - 185, { grootte: 8.1 })) : 0;
  return Math.max(96, 58 + regels * 15 + (rapport.focus ? 18 + focusRegels * 12 : 0));
}

/** De persoonlijke kaart van de coach. Groeit mee met de tekst in plaats van af te kappen. */
function coachKaart(doc, rapport, top, breedte) {
  const { marge: M } = BLAD;
  const tekstBreedte = breedte - 87;
  const hoogte = coachKaartHoogte(doc, rapport, breedte);
  doc.roundedRect(M, top, breedte, hoogte, 12).fillAndStroke('#191912', '#50472e');
  doc.save().lineWidth(0.65).circle(M + 34, top + 33, 19).fillAndStroke('#2b291b', '#8a7345').restore();
  displayTekst(doc, rapport.coach.initiaal, M + 34, top + 44, 29, KLEUR.goud, { uitlijning: 'midden' });
  tekst(doc, `VAN ${rapport.coach.naam.toUpperCase()}, VOOR JOU`, M + 68, top + 20, { grootte: 7, font: 'Bold', kleur: KLEUR.goud, spatiering: 1 });
  const eind = loopTekst(doc, rapport.boodschap, M + 68, top + 40, tekstBreedte, { grootte: 10.1, regelhoogte: 15, kleur: '#e5e0d2' });
  if (rapport.focus) {
    const lijnY = eind.basislijn + 13;
    doc.save().lineWidth(0.55).strokeColor('#48412c').moveTo(M + 68, lijnY).lineTo(M + breedte - 18, lijnY).stroke().restore();
    tekst(doc, 'VOLGENDE FOCUS', M + 68, lijnY + 17, { grootte: 6.5, font: 'Bold', kleur: KLEUR.goud, spatiering: 0.45 });
    loopTekst(doc, rapport.focus, M + 166, lijnY + 17, breedte - 185, { grootte: 8.1, regelhoogte: 12, kleur: '#d1cbbc' });
  }
  return top + hoogte;
}

/** De methodenotitie onderaan. Vertelt hoe de cijfers tot stand kwamen, zonder jargon.
 *  Kort genoeg om op één regel te passen; de rest staat al bij de grafieken zelf. */
function methodeRegel(rapport) {
  const delen = [];
  if (rapport.grafieken.some(g => g.vorm === 'weekgemiddelde')) delen.push('weekgemiddelden');
  if (rapport.grafieken.some(g => g.gedeeltelijkeWeken > 0)) delen.push('een ster betekent een niet volledig gemeten week');
  delen.push('dagen zonder meting blijven leeg');
  const basis = `Gemeten waarden: ${delen.join(', ')}.`;
  // "Hoogtepunten" mag niet klinken alsof al het andere ook verbeterde. Staat er meer in het
  // logboek dan in dit rapport, dan zegt de voetnoot dat met zoveel woorden.
  const totaal = Number.isInteger(rapport.selectieVan) ? rapport.selectieVan : null;
  if (!totaal || totaal <= rapport.grafieken.length) return basis;
  return `${basis} Je coach koos ${rapport.grafieken.length} van de ${totaal} gemeten reeksen; over de andere zegt dit rapport niets.`;
}

/**
 * Maakt de PDF en geeft de bytes terug.
 * @param {object} rapport Uitkomst van bouwRapport() uit report-model.js
 * @param {{zaak?: string|null}} [opties] de zaak van de coach, als dat een andere is dan MDK: haar naam in plaats van
 *   MDK, en geen logo (een zaak heeft er geen)
 * @returns {Promise<{bytes: Buffer, paginas: number}>}
 */
export async function maakRapportPdf(rapport, { zaak = null } = {}) {
  if (!rapport?.grafieken?.length) throw new Error('Een rapport heeft minstens één grafiek nodig.');
  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  const stukken = [];
  doc.on('data', stuk => stukken.push(stuk));
  const klaar = new Promise(resolve => doc.on('end', resolve));

  doc.registerFont('Display', PAD.display);
  const lopend = await eersteBestaande(LOPEND), lopendVet = await eersteBestaande(LOPEND_VET);
  if (lopend) doc.registerFont('Body', lopend); else doc.registerFont('Body', 'Helvetica');
  if (lopendVet) doc.registerFont('Bold', lopendVet); else doc.registerFont('Bold', 'Helvetica-Bold');
  let logo = null;
  if (!zaak) try { logo = await readFile(PAD.logo); } catch { /* zonder logo blijft de kop leesbaar */ }

  const { breedte: W, marge: M } = BLAD;
  const periode = periodeTekst(rapport.periode.van, rapport.periode.tot);
  const paginas = paginaIndeling(rapport.grafieken, rapport.template);
  const totaal = paginas.length;
  let extraPagina = false;

  doc.info.Title = `Voortgangsrapport ${rapport.klant.naam} ${rapport.periode.van} tot ${rapport.periode.tot}`;
  doc.info.Author = zaak || 'MDK Personal Coaching';
  doc.info.Subject = `Persoonlijk voortgangsrapport, periode ${periode}`;

  paginas.forEach((pagina, index) => {
    doc.addPage();
    achtergrond(doc);
    kop(doc, {
      logo, zaak,
      rechtsboven: 'PERSOONLIJK RAPPORT',
      rechtsonder: index === 0 ? null : `${rapport.klant.naam.toUpperCase()} / VERVOLG`,
    });

    let y;
    if (index === 0) {
      tekst(doc, 'EEN MOMENT OM TERUG TE KIJKEN', M, 108, { grootte: 7, kleur: KLEUR.goud, spatiering: 1.7 });
      metaalTekst(doc, 'JOUW INZET.', M - 1, 157, 55);
      metaalTekst(doc, 'ZICHTBAAR.', M - 1, 205, 55);
      tekst(doc, `${rapport.klant.naam}, dit heb jij opgebouwd.`, M, 229, { grootte: 12.4, font: 'Bold' });
      // Geen ronde badge: de periode staat als rustige regel, zoals goedgekeurd.
      tekst(doc, 'PERIODE', W - M, 143, { grootte: 7, kleur: KLEUR.goud, uitlijning: 'rechts', spatiering: 1.4 });
      tekst(doc, periode, W - M, 164, { grootte: 11, uitlijning: 'rechts' });
      y = kernBalk(doc, rapport.kern, 267);
      y = Math.max(y, 339) + 17;
    } else {
      tekst(doc, 'VERVOLG', M, 108, { grootte: 7, kleur: KLEUR.goud, spatiering: 1.7 });
      displayTekst(doc, 'MEER VAN JE CIJFERS.', M - 1, 140, 34, KLEUR.wit);
      tekst(doc, `Periode: ${periode}`, W - M, 136, { grootte: 8.5, kleur: KLEUR.gedempt, uitlijning: 'rechts' });
      y = 168;
    }

    // Een vervolgpagina met maar één rij toont die grafieken groot, onder elkaar: twee kleine
    // vakken boven een lege pagina ogen onaf. De ruimte die daarna overblijft, gaat naar de
    // grafieken zelf (hogere assen), nooit naar opvulling of lege vakken.
    const laatstePagina = index === totaal - 1;
    const grote = pagina.groot ? [pagina.groot] : (pagina.rijen.length === 1 && index > 0 ? pagina.rijen[0] : []);
    const rijen = grote.length && !pagina.groot ? [] : pagina.rijen;
    const limiet = laatstePagina ? 756 - coachKaartHoogte(doc, rapport, KOLOM) - 14 : 766;
    const natuurlijk = grote.length * (HOOGTE.groot + 92) + rijen.length * (HOOGTE.klein + 62);
    const over = Math.max(0, limiet - y - natuurlijk);
    const gewicht = grote.length * HOOGTE.groot + rijen.length * HOOGTE.klein;
    const rek = basis => (gewicht ? over * basis / gewicht : 0);
    const grootHoogte = HOOGTE.groot + Math.min(80, rek(HOOGTE.groot));
    const kleinHoogte = HOOGTE.klein + Math.min(90, rek(HOOGTE.klein));

    for (const grafiek of grote) {
      y = grafiekBlok(doc, grafiek, { x: M, top: y, breedte: KOLOM, hoogte: grootHoogte, groot: true, gepland: grafiek.gepland, periode: rapport.periode });
      y += 10;
    }

    const gat = 26, half = (KOLOM - gat) / 2;
    for (const rij of rijen) {
      let onder = y;
      rij.forEach((grafiek, i) => {
        const x = i === 0 ? M : M + half + gat;
        const eind = grafiekBlok(doc, grafiek, { x, top: y, breedte: half, hoogte: kleinHoogte, groot: false, gepland: grafiek.gepland, periode: rapport.periode });
        onder = Math.max(onder, eind);
      });
      // De scheidingslijn wordt pas getekend als de rij af is, zodat ze precies zo lang
      // is als de rij hoog is en niet doorloopt in de lege ruimte eronder.
      if (rij.length === 2) {
        doc.save().lineWidth(0.6).strokeColor('#383329')
          .moveTo(M + half + gat / 2, y - 6).lineTo(M + half + gat / 2, onder + 2).stroke().restore();
      }
      y = onder + 6;
    }

    if (laatstePagina) {
      // De kaart komt onder de laatste grafiek, nooit eroverheen en nooit over de voettekst.
      // Schrijft de coach zoveel dat de kaart niet meer past, dan krijgt ze een eigen pagina.
      // Afkappen zou zijn boodschap stilzwijgend inkorten, en dat mag niet.
      const hoogte = coachKaartHoogte(doc, rapport, KOLOM);
      if (y + hoogte > 800) {
        voet(doc, { zaak, pagina: index + 1, totaal: totaal + 1, notitie: null });
        doc.addPage();
        achtergrond(doc);
        kop(doc, { logo, zaak, rechtsboven: 'PERSOONLIJK RAPPORT', rechtsonder: `${rapport.klant.naam.toUpperCase()} / VERVOLG` });
        extraPagina = true;
        coachKaart(doc, rapport, 130, KOLOM);
        voet(doc, { zaak, pagina: index + 2, totaal: totaal + 1, notitie: methodeRegel(rapport) });
        return;
      }
      coachKaart(doc, rapport, Math.max(y, 796 - hoogte - 40), KOLOM);
    }
    voet(doc, { zaak, pagina: index + 1, totaal, notitie: index === totaal - 1 ? methodeRegel(rapport) : null });
  });

  doc.end();
  await klaar;
  return { bytes: Buffer.concat(stukken), paginas: totaal + (extraPagina ? 1 : 0) };
}

/** De bestandsnaam die de klant ziet. Herkenbaar, zonder rare tekens. Voor een andere zaak staat er geen MDK in. */
export function rapportBestandsnaam(rapport, { zaak = null } = {}) {
  const naam = String(rapport.klant.naam || 'klant').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase() || 'klant';
  return `${zaak ? '' : 'mdk-'}voortgangsrapport-${naam}-${rapport.periode.van}-tot-${rapport.periode.tot}.pdf`;
}
