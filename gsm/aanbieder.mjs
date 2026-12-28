// Wie de telefoonversie voor anderen online zet, zegt op de privacypagina wie dat is. Dat staat in gsm/aanbieder.json:
//   {"nl": "Deze website is van ...", "en": "This website belongs to ...", "mail": "naam@voorbeeld.be"}
// Zonder dat bestand blijft de pagina zoals ze is, voor wie de app enkel voor zichzelf online zet.
import { existsSync, readFileSync } from 'node:fs';
import { html } from './vervangen.mjs';

// De zin die er anders staat, en wat er na de tekst van de aanbieder komt.
const PAGINAS = Object.freeze({
  'gsm/scherm/privacy.html': { taal: 'nl', oud: 'Een vraag over die website stel je aan wie ze aanbiedt.', vragen: 'Vragen over deze website of je gegevens:' },
  'gsm/scherm/privacy-en.html': { taal: 'en', oud: 'Questions about that website go to whoever runs it.', vragen: 'Questions about this website or your data:' },
});

export function leesAanbieder(bestand) {
  if (!existsSync(bestand)) return null;
  // Kladblok op Windows kan een onzichtbaar teken (BOM) voor de tekst zetten; JSON.parse weigert dat.
  let aanbieder; try { aanbieder = JSON.parse(readFileSync(bestand, 'utf8').replace(/^\uFEFF/, '')); } catch (fout) { throw new Error(`${bestand} is geen geldige JSON: ${fout.message}`); }
  for (const veld of ['nl', 'en', 'mail']) if (typeof aanbieder?.[veld] !== 'string' || !aanbieder[veld].trim()) throw new Error(`In ${bestand} ontbreekt "${veld}". Wat erin moet, staat bovenaan in gsm/aanbieder.mjs.`);
  if (!/^[^\s@<>":,;()]+@[\p{L}\p{N}.-]+\.[\p{L}\p{N}-]+$/u.test(aanbieder.mail)) throw new Error(`In ${bestand} is "mail" geen mailadres: ${aanbieder.mail}`);
  return aanbieder;
}

export function zetAanbieder(bestand, bron, aanbieder) {
  const pagina = PAGINAS[bestand]; if (!aanbieder || !pagina) return bron;
  if (bron.split(pagina.oud).length !== 2) throw new Error(`gsm/aanbieder.mjs past niet meer op ${bestand}: ${pagina.oud}`);
  const mail = html(aanbieder.mail), tekst = aanbieder[pagina.taal].trim(), punt = /[.!?]$/.test(tekst) ? '' : '.';
  return bron.replace(pagina.oud, () => `${html(tekst)}${punt} ${pagina.vragen} <a href="mailto:${mail}">${mail}</a>.`);
}
