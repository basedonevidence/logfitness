// Bouwt de telefoonversie van LogFitness: gewone bestanden voor een gratis webadres. Er is geen server nodig.
//   node gsm/bouw.mjs [doelmap]      zonder doelmap komt alles in dist-gsm
// Zet je ze voor anderen online, zeg dan in gsm/aanbieder.json wie je bent (zie aanbieder.mjs).
//
// De app zelf blijft zoals ze is. Dit script neemt de klantschermen en zet op enkele plaatsen iets anders in de plaats:
//   - een ander bestand (VERVANGERS, de map gsm/vervang), bijvoorbeeld een databank op de telefoon in plaats van Supabase;
//   - enkele woorden en zinnen (teksten.js en vervangen.mjs).
// Daarna bundelt het alles: per scherm één script en één stijlbestand, de tekeningen in pakketjes, en één service worker
// (de map gsm/dienst) die de databank en de voorraad voor zonder internet doet.
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { constants, cpSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scriptblokken, vingerafdruk } from '../scripts/sync-csp.mjs';
import { TAAL_SLEUTEL } from '../assets/ui/taal.js';
import { leesAanbieder, zetAanbieder } from './aanbieder.mjs';
import { CONFIG } from './config.js';
import { licenties } from './licenties.mjs';
import { PLEK } from './scherm/sleutel.js';
import { maakVervanger } from './vervangen.mjs';

export const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const VERVANGERS = Object.freeze({
  'assets/supabase.js': 'gsm/vervang/supabase.js',
  'assets/features/client/meer-model.js': 'gsm/vervang/meer-model.js',
  'assets/i18n/en-gedeeld.js': 'gsm/vervang/en-gedeeld.js',
});
// Wie de app op een eigen adres zet, wijst naar zijn eigen kopie van de code. Een GitHub Action geeft die zelf door.
const BRONCODE = process.env.GITHUB_REPOSITORY ? `${process.env.GITHUB_SERVER_URL || 'https://github.com'}/${process.env.GITHUB_REPOSITORY}` : 'https://github.com/basedonevidence/logfitness';
const AANBIEDER = path.join(root, 'gsm/aanbieder.json');
const STANDAARD_DOEL = path.join(root, 'dist-gsm'), MERK = '.gebouwd-door-gsm-bouw';
// Wat de bouw bovenaan in de doelmap zet. Staat er iets anders, dan is dat van iemand en blijft de map zoals ze is.
export const BOVENAAN = Object.freeze([MERK, '.DS_Store', 'app', 'assets', 'b', 'data', 'index.html', 'licenties.txt', 'manifest.json', 'privacy-en.html', 'privacy.html', 'runtime-config.json', 'sw.js']);
// Inloggen, berichten van een coach en het kookboek van MDK vragen een server.
const GEEN_SCHERM = ['login.html', 'offline.html', 'feedback.html', 'kookboek.html', 'weeklog.html'];
const EIGEN_PAGINAS = Object.freeze({ '/app/start.html': 'gsm/scherm/start.html', '/app/ai.html': 'gsm/scherm/ai.html', '/privacy.html': 'gsm/scherm/privacy.html', '/privacy-en.html': 'gsm/scherm/privacy-en.html' });
const BROWSERS = ['es2022', 'safari16.4', 'chrome109'];

const relatief = echt => path.relative(root, echt).split(path.sep).join('/');
const binnen = (map, pad) => pad === map || pad.startsWith(map + path.sep);
const afdruk = inhoud => `sha256-${createHash('sha256').update(inhoud).digest('base64')}`;
const hash = (...delen) => { const h = createHash('sha256'); for (const deel of delen) h.update(deel); return h.digest('hex').slice(0, 12); };
const kopieer = (van, naar, meer = {}) => { mkdirSync(path.dirname(naar), { recursive: true }); cpSync(van, naar, { recursive: true, mode: constants.COPYFILE_FICLONE, ...meer }); };

// De doelmap wordt leeggemaakt. Dat mag enkel met een map die dit script zelf gemaakt heeft.
function maakLeeg(doel) {
  if (doel !== STANDAARD_DOEL && (binnen(root, doel) || binnen(doel, root))) throw new Error('Geef een doelmap buiten de repo, of geen doelmap.');
  const er = existsSync(doel) ? readdirSync(doel) : [], vreemd = er.filter(naam => !BOVENAAN.includes(naam));
  if (er.length && !er.includes(MERK)) throw new Error(`De doelmap is niet leeg en niet door dit script gemaakt: ${doel}`);
  if (vreemd.length) throw new Error(`In ${doel} staat iets dat niet van deze bouw is: ${vreemd.join(', ')}. Zet dat ergens anders en bouw opnieuw.`);
  for (const naam of er) rmSync(path.join(doel, naam), { recursive: true });
  mkdirSync(doel, { recursive: true }); writeFileSync(path.join(doel, MERK), '');
}

// De vingerafdruk van alle video's samen. Een video houdt haar naam als ze opnieuw gemaakt wordt; hieraan ziet de telefoon
// dat wat hij al bewaarde, niet meer klopt.
export const videoReeks = map => existsSync(map) ? hash(...readdirSync(map, { recursive: true }).map(String).filter(naam => naam.endsWith('.mp4')).map(naam => naam.split(path.sep).join('/')).sort().flatMap(naam => [naam, hash(readFileSync(path.join(map, naam)))])) : '';

// `videos: false` zet de video's niet in de doelmap; dat is voor de test.
export async function bouwGsm({ doel = STANDAARD_DOEL, broncode = BRONCODE, aanbieder = AANBIEDER, videos = true } = {}) {
  const wie = leesAanbieder(aanbieder);
  doel = path.resolve(doel); maakLeeg(doel);
  const vervanger = maakVervanger();
  const lees = pad => readFileSync(path.join(root, pad), 'utf8');
  const isBestand = pad => { try { return statSync(path.join(root, pad)).isFile(); } catch { return false; } };
  const schrijf = (pad, inhoud) => { const uit = path.join(doel, pad); mkdirSync(path.dirname(uit), { recursive: true }); writeFileSync(uit, inhoud); };

  // 1. De schermen: welke scripts en stijlen horen erbij?
  const SCRIPT = /<script type="module" src="([^"]+)"><\/script>/g, STIJL = /<link rel="stylesheet" href="([^"]+)">/g;
  const bronnen = { ...Object.fromEntries(readdirSync(path.join(root, 'app')).filter(naam => naam.endsWith('.html') && !GEEN_SCHERM.includes(naam)).map(naam => [`/app/${naam}`, `app/${naam}`])), ...EIGEN_PAGINAS };
  const schermen = new Map(Object.entries(bronnen).map(([pad, bestand]) => {
    const html = zetAanbieder(bestand, vervanger.pagina(lees(bestand)), wie).replaceAll('__BRONCODE__', broncode);
    return [path.basename(pad, '.html'), { pad, html, scripts: [...html.matchAll(SCRIPT)].map(m => m[1].split('?')[0]), stijlen: [...[...html.matchAll(STIJL)].map(m => m[1].split('?')[0]), '/gsm/scherm/gsm.css'] }];
  }));

  // 2. Bundelen. Een pad dat met / begint, wijst naar de repo.
  const paden = soort => ({ name: 'paden', setup(b) {
    b.onResolve({ filter: /^scherm:/ }, a => ({ path: a.path.slice(7), namespace: 'scherm' }));
    b.onLoad({ filter: /.*/, namespace: 'scherm' }, a => { const s = schermen.get(a.path); return { resolveDir: root, loader: soort, contents: soort === 'js' ? s.scripts.map(x => `import ${JSON.stringify(x)};`).join('\n') : [...new Set(s.stijlen)].map(x => `@import ${JSON.stringify(x)};`).join('\n') }; });
    b.onResolve({ filter: /.*/ }, a => {
      if (a.kind === 'url-token') return { external: true, path: /^(data:|#|https?:|\/)/.test(a.path) ? a.path : `/${relatief(path.resolve(a.resolveDir, a.path))}` };
      if (a.path === 'node:crypto') return { path: path.join(root, 'gsm/vervang/node.js') };
      const pad = a.path.split('?')[0], echt = pad.startsWith('/') ? path.join(root, pad) : pad.startsWith('.') ? path.resolve(a.resolveDir, pad) : null;
      if (!echt || a.kind === 'entry-point' || a.importer.includes(`${path.sep}node_modules${path.sep}`)) return undefined;
      const ander = VERVANGERS[relatief(echt)];
      return { path: ander && !binnen(path.join(root, 'gsm/vervang'), a.importer) ? path.join(root, ander) : echt };
    });
    b.onLoad({ filter: /\.m?js$/ }, a => {
      const bestand = relatief(a.path); if (!/^(assets|lib)\//.test(bestand)) return undefined;
      let tekst = vervanger.script(bestand, readFileSync(a.path, 'utf8'));
      if (bestand.startsWith('lib/server/') && /\bBuffer\b/.test(tekst)) tekst = `import { Buffer } from '/gsm/vervang/node.js';\n${tekst}`;
      return { contents: tekst, loader: 'js', resolveDir: path.dirname(a.path) };
    });
  } });
  const samenvoegen = (soort, opties) => build({ absWorkingDir: root, bundle: true, minify: true, metafile: true, target: BROWSERS, define: { __BRONCODE__: JSON.stringify(broncode) }, plugins: [paden(soort)], logLevel: 'warning', logOverride: { 'duplicate-object-key': 'silent' }, legalComments: 'none', ...opties });
  const perScherm = (soort, namen) => samenvoegen(soort, { entryPoints: Object.fromEntries(namen.map(naam => [naam, `scherm:${naam}`])), splitting: soort === 'js', format: soort === 'js' ? 'esm' : undefined, outdir: path.join(doel, 'b'), entryNames: '[name]-[hash]', chunkNames: 'deel-[hash]' });
  const js = await perScherm('js', [...schermen].filter(([, s]) => s.scripts.length).map(([naam]) => naam)), css = await perScherm('css', [...schermen.keys()]);
  const dienst = await samenvoegen('js', { entryPoints: ['gsm/dienst/dienst.js'], format: 'iife', write: false });
  const over = vervanger.ongebruikt(); if (over.length) throw new Error(`Deze regels passen niet meer op de app:\n  ${over.join('\n  ')}`);
  const url = uitvoer => '/' + path.relative(doel, path.resolve(root, uitvoer)).split(path.sep).join('/');
  const ingang = (meta, naam) => Object.keys(meta.outputs).find(k => meta.outputs[k].entryPoint === `scherm:${naam}`);
  const samen = (start, gezien = new Set()) => { for (const i of js.metafile.outputs[start]?.imports || []) if (i.kind === 'import-statement' && !gezien.has(i.path)) { gezien.add(i.path); samen(i.path, gezien); } return gezien; };

  // 3. Alles waar de schermen verder naar verwijzen: beelden, lettertypes, lijsten.
  const LATER = /^\/data\/(exercise-(art|anim|video)|oefening-beeld)\//, los = new Set();
  const bezie = tekst => { for (const [, pad] of tekst.matchAll(/["'`(=]((?:\/assets|\/data)\/[^"'`$?#)\s]+\.(?!m?js\b)[a-z0-9]+)/gi)) if (!los.has(pad) && !LATER.test(pad) && isBestand(pad)) { los.add(pad); if (pad.endsWith('.css')) bezie(lees(pad)); } };
  for (const meta of [js.metafile, css.metafile]) for (const invoer of Object.keys(meta.inputs)) if (!invoer.startsWith('scherm:') && /\.(m?js|css)$/.test(invoer) && !invoer.includes('pdfjs')) bezie(readFileSync(path.resolve(root, invoer), 'utf8'));
  for (const { html } of schermen.values()) bezie(html);
  bezie(lees('manifest.json')); // de iconen: zonder die biedt Chrome op Android geen installatie aan
  for (const uit of Object.keys(css.metafile.outputs)) bezie(readFileSync(path.resolve(root, uit), 'utf8'));
  for (const naam of readdirSync(path.join(root, 'data/spierkaart'))) if (naam.endsWith('.json')) los.add(`/data/spierkaart/${naam}`);
  for (const pad of ['/data/exercise-video/index.json', '/data/exercise-video/tekst-en.json']) if (isBestand(pad)) los.add(pad);
  for (const pad of los) kopieer(path.join(root, pad), path.join(doel, pad));
  // De hulp: dezelfde vragen als in de app, zonder wat over een coach of een account gaat.
  const hulp = JSON.parse(lees('data/hulp.json')), eigen = JSON.parse(lees('gsm/hulp.json')), er = new Set(hulp.vragen.map(v => v.nl.v));
  for (const vraag of [...eigen.weg, ...Object.keys(eigen.anders)]) if (!er.has(vraag)) throw new Error(`gsm/hulp.json kent een vraag die niet meer in data/hulp.json staat: ${vraag}`);
  schrijf('/data/hulp.json', JSON.stringify({ versie: hulp.versie, vragen: hulp.vragen.filter(v => !eigen.weg.includes(v.nl.v)).map(v => eigen.anders[v.nl.v] || v).concat(eigen.erbij) }));
  los.add('/data/hulp.json');

  // 4. De pagina's zelf: één stijl, één script, en de browser weigert elke verbinding behalve deze. Het stukje in de kop
  // geeft de vaste instelling, zegt of er een sleutel voor de AI is, en kiest bij het eerste bezoek de taal van de telefoon.
  const VROEG = /window\.__mdkConfig=fetch\('\/runtime-config\.json'[\s\S]*?return c\}\);/;
  const KOP = `<script>window.__mdkConfig=Promise.resolve(${JSON.stringify(CONFIG)});try{var l=localStorage;if(l.getItem('${PLEK}'))document.documentElement.dataset.ai='aan';if(!l.getItem('${TAAL_SLEUTEL}'))l.setItem('${TAAL_SLEUTEL}',(navigator.languages||[navigator.language]).some(function(x){return/^nl/i.test(x)})?'nl':'en')}catch(e){}</script>`;
  const beleid = html => `default-src 'self'; script-src 'self' 'wasm-unsafe-eval' ${[...new Set(scriptblokken(html).map(vingerafdruk))].join(' ')}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://search.openfoodfacts.org https://world.openfoodfacts.org https://api.anthropic.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'`;
  for (const [naam, { pad, html, scripts }] of schermen) {
    let uit = html.replace(/<link rel="modulepreload"[^>]*>/g, '').replace(SCRIPT, '').replace(VROEG, '').replace('name="apple-mobile-web-app-title" content="MDK"', 'name="apple-mobile-web-app-title" content="LogFitness"'), eerste = true;
    uit = uit.replace(STIJL, () => { if (!eerste) return ''; eerste = false; return `<link rel="stylesheet" href="${url(ingang(css.metafile, naam))}">`; });
    if (scripts.length) { const start = ingang(js.metafile, naam); uit = uit.replace('</head>', () => `${[...samen(start)].map(deel => `<link rel="modulepreload" href="${url(deel)}">`).join('')}<script type="module" src="${url(start)}"></script></head>`); }
    uit = uit.replace(/<html([^>]*)>/, '<html$1 data-modus="toestel">').replace('<meta charset="utf-8">', () => `<meta charset="utf-8">${KOP}`);
    schrijf(pad, uit.replace('<meta charset="utf-8">', () => `<meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${beleid(uit)}">`));
  }
  schrijf('/runtime-config.json', JSON.stringify(CONFIG));
  schrijf('/manifest.json', JSON.stringify({ ...JSON.parse(lees('manifest.json')), name: 'LogFitness', short_name: 'LogFitness', description: 'Je training, voeding en metingen, op je eigen telefoon.' }, null, 2));
  // Wie op het gewone adres of op "inloggen" uitkomt, belandt bij het begin.
  for (const pad of ['/index.html', '/app/login.html']) schrijf(pad, '<!doctype html><html lang="nl"><head><meta charset="utf-8"><title>LogFitness</title><meta http-equiv="refresh" content="0;url=/app/start.html"></head><body><a href="/app/start.html">LogFitness</a></body></html>');
  schrijf('/licenties.txt', licenties({ root, broncode, invoer: [js, dienst].flatMap(r => Object.keys(r.metafile.inputs)) }));

  // 5. Tekeningen, animaties en kleine beeldjes: in pakketjes voor op de achtergrond, en los voor wie er een nu wil zien.
  // Een video haalt de app pas op als je hem bekijkt.
  const pakken = []; let pak = {}, omvang = 0, beelden = 0;
  const sluit = () => { if (!omvang) return; const tekst = JSON.stringify(pak), naam = `/b/beeld-${hash(tekst)}.json`; schrijf(naam, tekst); pakken.push(naam); pak = {}; omvang = 0; };
  for (const map of ['exercise-art', 'exercise-anim', 'oefening-beeld']) {
    const van = path.join(root, 'data', map); if (!existsSync(van)) continue;
    for (const naam of readdirSync(van).filter(n => /\.(json|jpg)$/.test(n)).sort()) {
      const inhoud = readFileSync(path.join(van, naam)), pad = `/data/${map}/${naam}`;
      kopieer(path.join(van, naam), path.join(doel, pad));
      pak[pad] = naam.endsWith('.jpg') ? { b64: inhoud.toString('base64') } : inhoud.toString('utf8');
      omvang += inhoud.length; beelden++; if (omvang > 1.5e6) sluit();
    }
  }
  sluit();
  const video = path.join(root, 'data/exercise-video'), reeks = videoReeks(video); if (videos && existsSync(video)) kopieer(video, path.join(doel, 'data/exercise-video'), { filter: p => !p.endsWith('.md') });

  // 6. De service worker, met de lijst van wat er zonder internet moet zijn en de vingerafdruk van elk bestand. Verandert er
  // iets, dan verandert `versie`.
  const kern = [...schermen.values()].map(s => s.pad).concat([...Object.keys(js.metafile.outputs), ...Object.keys(css.metafile.outputs)].map(url), [...los], ['/manifest.json', '/runtime-config.json', '/index.html', '/app/login.html']).sort();
  const werker = dienst.outputFiles[0].text, versie = hash(...kern.map(pad => pad + hash(readFileSync(path.join(doel, pad)))), werker);
  schrijf('/sw.js', `self.__BOUW__=${JSON.stringify({ versie, beeld: hash(pakken.join()), video: reeks, kern: Object.fromEntries(kern.map(pad => [pad, afdruk(readFileSync(path.join(doel, pad)))])), pakken })};\n${werker}`);
  const mb = lijst => Math.round(lijst.reduce((som, pad) => som + statSync(path.join(doel, pad)).size, 0) / 104857.6) / 10;
  return { doel, versie, video: reeks, kern, pakken, beelden, aanbieder: Boolean(wie), kernMb: mb(kern), beeldMb: mb(pakken) };
}

const rechtstreeks = (() => { try { return realpathSync(process.argv[1] || '') === realpathSync(fileURLToPath(import.meta.url)); } catch { return false; } })();
if (rechtstreeks) {
  const uit = await bouwGsm(process.argv[2] ? { doel: process.argv[2] } : {});
  console.log(`De telefoonversie staat in ${uit.doel}. Versie ${uit.versie}: ${uit.kern.length} bestanden (${uit.kernMb} MB) en ${uit.beelden} tekeningen (${uit.beeldMb} MB).`);
  if (uit.aanbieder) console.log('Op de privacypagina staat wie de website aanbiedt, uit gsm/aanbieder.json.');
}
