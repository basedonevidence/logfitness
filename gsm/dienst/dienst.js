// De service worker van de telefoonversie. Hij doet twee dingen:
//   1. de databank op het toestel en alles wat anders de server doet (server.js);
//   2. de voorraad: de app werkt daarna zonder internet. De tekeningen volgen op de achtergrond, in pakketjes; een
//      video komt binnen als je ze bekijkt en blijft dan staan, tot een versie met andere video's.
// gsm/bouw.mjs bundelt dit bestand tot /sw.js en zet er de lijst met bestanden voor.
import { createClient } from '/assets/vendor/supabase-js.mjs';
import { createLogHandler } from '../../lib/server/log-handler.mjs';
import { CONFIG, TOESTEL, VOOR } from '../config.js';
import { indexedOpslag } from './opslag.js';
import { maakDatabank } from './databank.js';
import { maakServer } from './server.js';
import { gewoon, haalBestand } from './haal.js';
import { nietHier } from './handler.js';
import { ruimOp } from './opruimen.js';

const { versie, beeld, video: reeks, kern, pakken } = self.__BOUW__;
const KERN_KAST = `logfit-kern-${versie}`, BEELD_KAST = `logfit-beeld-${beeld}`, VIDEO_KAST = `logfit-video-${reeks}`, FOTO_KAST = 'logfit-fotos';
const kasten = new Map();
const kast = naam => kasten.get(naam) || kasten.set(naam, caches.open(naam).catch(fout => { kasten.delete(naam); throw fout; })).get(naam);
const pauze = ms => new Promise(klaar => setTimeout(klaar, ms));

// --- 1. De databank ---
const databank = maakDatabank({ opslag: indexedOpslag(self.indexedDB, self.IDBKeyRange) });
const fotos = {
  zet: async (pad, blob) => (await kast(FOTO_KAST)).put(`/foto/${pad}`, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } })),
  haal: async pad => (await kast(FOTO_KAST)).match(`/foto/${pad}`),
  wis: async pad => (await kast(FOTO_KAST)).delete(`/foto/${pad}`),
  wisAlles: async () => { kasten.delete(FOTO_KAST); await caches.delete(FOTO_KAST); },
};
// Een foto opnieuw tekenen: hoogstens 1600 beeldpunten, altijd JPEG, zonder wat de camera erbij schreef (zoals de plaats).
async function schoon(blob) {
  const beeld = await createImageBitmap(blob, { imageOrientation: 'from-image' }), schaal = Math.min(1, 1600 / Math.max(beeld.width, beeld.height));
  const doek = new OffscreenCanvas(Math.max(1, Math.round(beeld.width * schaal)), Math.max(1, Math.round(beeld.height * schaal)));
  doek.getContext('2d').drawImage(beeld, 0, 0, doek.width, doek.height); beeld.close();
  return doek.convertToBlob({ type: 'image/jpeg', quality: 0.85 });
}
const server = maakServer({ databank, fotos, schoon, laadLogHandler: async clientVoor => createLogHandler({ userClientForToken: clientVoor }) });
server.gebruikClient(createClient(TOESTEL, CONFIG.supabasePublishableKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }, global: { fetch: server.fetch } }));

// --- 2. De voorraad ---
const vertel = async bericht => { for (const scherm of await self.clients.matchAll({ includeUncontrolled: true, type: 'window' })) scherm.postMessage(bericht); };
self.addEventListener('install', gebeurtenis => gebeurtenis.waitUntil((async () => {
  const cache = await kast(KERN_KAST), er = new Set((await cache.keys()).map(vraag => new URL(vraag.url).pathname)), alles = Object.keys(kern), nodig = alles.filter(pad => !er.has(pad));
  let klaar = alles.length - nodig.length;
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let pad; (pad = nodig.shift());) {
      // Een bestand in /b/ heeft zijn inhoud in de naam: wat de vorige versie al had, hoeft niet opnieuw over de lijn.
      // De vingerafdruk houdt een versie heel: geeft de website nog een oud bestand, dan komt de nieuwe versie later.
      const vast = pad.startsWith('/b/');
      await cache.put(pad, (vast && await caches.match(pad)) || await haalBestand(pad, { cache: vast ? 'default' : 'no-cache', integrity: kern[pad] }, { pauze }));
      if (++klaar % 10 === 0) void vertel({ klaarzetten: klaar / alles.length });
    }
  }));
})().catch(async fout => { if (fout?.name === 'QuotaExceededError') await vertel({ vol: true }); throw fout; })));
const opruimen = () => ruimOp(caches, self.registration, [KERN_KAST, BEELD_KAST, VIDEO_KAST, FOTO_KAST]);
self.addEventListener('activate', gebeurtenis => gebeurtenis.waitUntil((async () => { await opruimen(); await self.clients.claim(); })()));

let bezig = null, vol = false;
const uitPak = waarde => typeof waarde === 'string' ? new Response(waarde, { headers: { 'Content-Type': 'application/json' } }) : new Response(Uint8Array.from(atob(waarde.b64), teken => teken.charCodeAt(0)), { headers: { 'Content-Type': 'image/jpeg' } });
// Eén keer tegelijk, hoeveel schermen het ook vragen, en verder waar het gebleven was. Is de telefoon vol, dan niet elk
// scherm opnieuw.
const haalBeelden = () => bezig ||= (async () => {
  if (vol) return;
  const cache = await kast(BEELD_KAST);
  if (await cache.match('/__klaar')) return;
  for (const pak of pakken) {
    if (await cache.match(`/__${pak}`)) continue;
    const antwoord = await fetch(pak); if (!antwoord.ok) throw new Error(`${pak}: ${antwoord.status}`);
    const stukken = Object.entries(await antwoord.json());
    try {
      for (let i = 0; i < stukken.length; i += 8) await Promise.all(stukken.slice(i, i + 8).map(([pad, waarde]) => cache.put(pad, uitPak(waarde))));
      await cache.put(`/__${pak}`, new Response('1'));
    } catch (fout) { vol = true; throw fout; }
    await pauze(150);
  }
  await cache.put('/__klaar', new Response('1'));
})().catch(() => {}).finally(() => { bezig = null; });
self.addEventListener('message', gebeurtenis => {
  if (gebeurtenis.data === 'haal-oefeningen') gebeurtenis.waitUntil(Promise.all([haalBeelden(), opruimen()]));
  // Een scherm dat na een harde herlading niet meer bediend wordt, vraagt dit zelf.
  if (gebeurtenis.data === 'neem-over') gebeurtenis.waitUntil(self.clients.claim());
});

const uitKast = async (naam, pad, adres = pad) => {
  try { const er = await (await kast(naam)).match(pad); if (er) return er; }
  catch { kasten.delete(naam); return gewoon(await fetch(adres)); }
  // Lukt het bewaren niet, bijvoorbeeld omdat de telefoon vol is, dan zie je het nog altijd.
  const antwoord = gewoon(await fetch(adres)); if (antwoord.ok) await (await kast(naam)).put(pad, antwoord.clone()).catch(() => {});
  return antwoord;
};
// Een uitlegvideo is rechtop een ander bestand dan gekanteld. Zonder internet is de vorm die je al bekeek beter dan niets.
const inVoorraad = async pad => (await kast(VIDEO_KAST)).match(pad);
const andereVorm = pad => pad.includes('/uitleg/') ? pad.replace('/uitleg/', '/uitleg-hoog/') : pad.replace('/uitleg-hoog/', '/uitleg/');
// Een opnieuw gemaakte video heeft dezelfde naam, en de browser en de servers van de website onthouden de vorige nog even.
// Met de reeks erachter is het een nieuw adres.
const haalVideo = pad => uitKast(VIDEO_KAST, pad, `${pad}?${reeks}`).catch(async fout => { const er = await inVoorraad(andereVorm(pad)); if (er) return er; throw fout; });
// Safari vraagt een video in stukjes. Uit de voorraad moet dat stukje dus zelf geknipt worden.
async function video(vraag, pad) {
  const antwoord = await haalVideo(pad), stuk = /bytes=(\d*)-(\d*)/.exec(vraag.headers.get('range') || '');
  if (!antwoord.ok || !stuk) return antwoord;
  const alles = await antwoord.blob(), van = stuk[1] ? Number(stuk[1]) : Math.max(0, alles.size - Number(stuk[2])), tot = stuk[1] && stuk[2] ? Math.min(Number(stuk[2]), alles.size - 1) : alles.size - 1;
  return new Response(alles.slice(van, tot + 1), { status: 206, headers: { 'Content-Type': 'video/mp4', 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${van}-${tot}/${alles.size}`, 'Content-Length': String(tot - van + 1) } });
}
self.addEventListener('fetch', gebeurtenis => {
  const verzoek = gebeurtenis.request, url = new URL(verzoek.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith(`${VOOR}/`) || /^\/api\/v2\/(log|account|media)(\/|$)/.test(url.pathname)) return gebeurtenis.respondWith(server.antwoord(verzoek));
  if (url.pathname.startsWith('/api/')) return gebeurtenis.respondWith(nietHier('Dit zit niet in de versie op je toestel.'));
  const pad = url.pathname.endsWith('/') ? `${url.pathname}index.html` : url.pathname, isVideo = /^\/data\/exercise-video\/.+\.mp4$/.test(pad);
  if (isVideo && verzoek.method === 'HEAD') return gebeurtenis.respondWith(inVoorraad(pad).then(er => er ? new Response(null) : fetch(verzoek)));
  if (verzoek.method !== 'GET') return;
  if (Object.hasOwn(kern, pad)) gebeurtenis.respondWith(uitKast(KERN_KAST, pad));
  else if (pad.startsWith('/foto/')) gebeurtenis.respondWith(fotos.haal(pad.slice(6)).then(er => er || new Response(null, { status: 404 })));
  else if (/^\/data\/(exercise-(art|anim)|oefening-beeld)\//.test(pad)) gebeurtenis.respondWith(uitKast(BEELD_KAST, pad));
  else if (isVideo) gebeurtenis.respondWith(video(verzoek, pad));
});
