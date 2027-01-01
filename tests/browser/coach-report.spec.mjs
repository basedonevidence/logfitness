import { test, expect } from '@playwright/test';
import http from 'node:http';
import path from 'node:path';
import { readFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { testKlaar } from '../helpers/browser-accounts.mjs';
import { localSettings } from '../../scripts/local-db.mjs';
import { runtimeConfig } from '../../scripts/runtime.mjs';
import { today } from '../../assets/services/core.js';
import { createReportHandler } from '../../lib/server/report-handler.mjs';

const settings = localSettings();
const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(settings.url, settings.serverKey, options);
const check = r => { if (r.error) throw Error(r.error.message); return r.data; };
const users = [];
let server, origin, coach, klant;
const verzonden = [];

const datum = ago => { const d = new Date(`${today()}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - ago); return d.toISOString().slice(0, 10); };

async function account(naam, rol = 'client', coachId = null) {
  const email = `rapport-ui-${naam.toLowerCase()}-${randomUUID()}@mdk.example.test`;
  const user = check(await admin.auth.admin.createUser({ email, email_confirm: true, user_metadata: { synthetic: true, voornaam: naam } })).user;
  users.push(user);
  check(await admin.from('profiles').update({ voornaam: naam, ...(rol !== 'client' ? { role: rol } : {}), ...(coachId ? { coach_id: coachId } : {}) }).eq('id', user.id));
  const link = check(await admin.auth.admin.generateLink({ type: 'magiclink', email }));
  const db = createClient(settings.url, settings.publicKey, options);
  const sessie = await testKlaar({ admin, db, user, rol, session: check(await db.auth.verifyOtp({ email, token: link.properties.email_otp, type: 'email' })).session });
  return { user, email, session: sessie };
}

test.beforeAll(async () => {
  coach = await account('Maxime', 'coach');
  klant = await account('Sam', 'client', coach.user.id);

  // Genoeg echte registraties om meerdere grafieken bruikbaar te maken.
  const metingen = [26, 22, 19, 15, 12, 8, 4, 2].map((ago, i) => ({ user_id: klant.user.id, log_date: datum(ago), request_id: randomUUID(), data: { gewicht: Number((82.4 - i * 0.18).toFixed(1)), vet_pct: Number((21.4 - i * 0.12).toFixed(1)) } }));
  check(await admin.from('body_metrics').insert(metingen));
  const daglogs = [26, 23, 20, 17, 14, 10, 6, 3].map((ago, i) => ({ user_id: klant.user.id, log_date: datum(ago), request_id: randomUUID(), data: { energie: Math.min(9, 6 + Math.floor(i / 2)), stappen: 8200 + i * 220, slaap_uren: Number((6.9 + i * 0.08).toFixed(1)) } }));
  check(await admin.from('daily_logs').insert(daglogs));
  const workouts = [25, 23, 21, 18, 16, 11, 7, 5, 2].map((ago, i) => ({
    user_id: klant.user.id, log_date: datum(ago), request_id: randomUUID(),
    data: { status: 'done', workout_name: 'Dag A', sets: [{ exercise_id: 'ex_001', exercise_name: 'Leg press', set_num: 1, reps: 10, weight_kg: 80 + i * 1.3 }] },
  }));
  check(await admin.from('workout_logs').insert(workouts));
  check(await admin.from('targets').insert({ user_id: klant.user.id, valid_from: datum(40), data: { adherence: { workouts_per_week: 3 } } }));

  const handler = createReportHandler({
    serverClient: admin,
    userClientForToken: token => createClient(settings.url, settings.publicKey, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } }),
    env: { MDK_SMTP_HOST: 'smtp.example.test', MDK_SMTP_PORT: '465', MDK_SMTP_USER: 'test@mdk.example.test', MDK_SMTP_PASS: 'geheim', MDK_MAIL_FROM: 'MDK <test@mdk.example.test>' },
    verzender: async payload => { verzonden.push(payload); return { messageId: `<ui-${verzonden.length}@mdk.example.test>` }; },
  });

  server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    res.setHeader('Cache-Control', 'no-store');
    if (url.pathname.startsWith('/api/v2/coach/report/')) return handler(req, res);
    if (url.pathname === '/runtime-config.json') { res.setHeader('Content-Type', 'application/json'); return res.end(JSON.stringify(runtimeConfig({ MDK_MODE: 'local', MDK_SUPABASE_URL: settings.url, MDK_SUPABASE_PUBLISHABLE_KEY: settings.publicKey }))); }
    if (!/^\/(coach|assets|data)\//.test(url.pathname) || url.pathname.includes('..')) { res.writeHead(404); return res.end(); }
    const file = url.pathname.endsWith('/') ? url.pathname + 'index.html' : url.pathname;
    try {
      const bytes = await readFile(path.join(process.cwd(), file));
      res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.mjs': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.json': 'application/json', '.ttf': 'font/ttf', '.svg': 'image/svg+xml', '.png': 'image/png' })[path.extname(file)] || 'application/octet-stream');
      res.end(bytes);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  origin = `http://127.0.0.1:${server.address().port}`;
  await mkdir('.local/ui-proof', { recursive: true });
});

test.afterAll(async () => {
  if (server) await new Promise(r => server.close(r));
  for (const user of users.reverse()) { try { await admin.auth.admin.deleteUser(user.id); } catch { /* al opgeruimd */ } }
});

async function login(page) {
  await page.addInitScript(({ key, session }) => localStorage.setItem(key, JSON.stringify(session)), { key: `mdk-v2-${new URL(settings.url).host}-auth`, session: coach.session });
}
// Op een computer staat het rapportblok in Overzicht. Op een gsm is het sinds 22/12/2026 een eigen scherm onder Meer.
async function openRapportblok(page) {
  await expect(page.getByRole('tab').first()).toBeVisible({ timeout: 20000 });
  if (await page.evaluate(() => innerWidth > 820)) return;
  await page.getByRole('tab', { name: 'Meer' }).click();
  await page.getByRole('link', { name: 'Voortgangsrapport', exact: true }).click();
}
const geenOverloop = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);

test('de knop in het klantprofiel opent de rapportwerkruimte voor die klant', async ({ page }) => {
  await login(page);
  await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}`);
  await openRapportblok(page);
  const breed = await page.evaluate(() => innerWidth > 820);
  const knop = page.getByRole('link', { name: breed ? 'Voortgangsrapport' : 'Nieuw voortgangsrapport', exact: true });
  await expect(knop).toBeVisible();
  expect(await knop.evaluate(n => n.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
  await knop.click();
  await expect(page).toHaveURL(new RegExp(`/coach/rapport\\.html\\?id=${klant.user.id}$`));
  await expect(page.locator('#klant-naam')).toHaveText('Sam');
  // Naam, periode en e-mailadres staan meteen in beeld.
  await expect(page.locator('#klant-regel')).toHaveText(klant.email);
  await expect(page.locator('#periode-van')).toHaveValue(/\d{4}-\d{2}-\d{2}/);
  await expect(page.locator('.rapport-periode-uitkomst')).toContainText('28 dagen');
});

test('periode, sjablonen en grafiekkeuze werken samen zonder iets stil te schrappen', async ({ page }) => {
  test.setTimeout(60000);
  const fouten = []; page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
  await login(page);
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await expect(page.locator('.rapport-teller')).toHaveText('3 van 3 geselecteerd');

  // Vandaag mag niet als einddatum: die dag is nog niet voorbij.
  await page.locator('#periode-tot').fill(today());
  await expect(page.locator('.melding--fout')).toContainText('al helemaal voorbij');
  await page.getByRole('button', { name: '4 weken', exact: true }).click();
  await expect(page.locator('.rapport-periode-uitkomst')).toContainText('28 dagen');

  // Een groter sjabloon houdt de keuze en vult aan.
  await page.getByRole('button', { name: /Verdieping/ }).click();
  await expect(page.locator('.rapport-teller')).toHaveText('5 van 5 geselecteerd');
  await page.getByRole('button', { name: /Compleet/ }).click();
  await expect(page.locator('.rapport-teller')).toHaveText('7 van 7 geselecteerd');
  // Terug naar kleiner: er verdwijnt niets vanzelf. De coach ziet welke grafieken buiten het
  // sjabloon vallen en kiest zelf wat hij uitvinkt; tot dan is er geen voorvertoning mogelijk.
  await page.getByRole('button', { name: /Highlights/ }).click();
  await expect(page.locator('.rapport-waarschuwing')).toContainText('Vink 4 grafieken uit');
  await expect(page.locator('.rapport-teller')).toHaveText('7 van 3 geselecteerd · vink er 4 uit');
  await expect(page.locator('.gekozen-lijst .rapport-grafiek.valt-weg')).toHaveCount(4);
  await expect(page.getByRole('button', { name: 'Maak voorvertoning', exact: true })).toBeDisabled();
  // De coach vinkt zelf vier grafieken uit, in zijn eigen volgorde (hier: de laatste vier).
  for (let i = 0; i < 4; i++) await page.locator('.gekozen-lijst .rapport-grafiek').last().locator('input[type=checkbox]').click();
  await expect(page.locator('.rapport-teller')).toHaveText('3 van 3 geselecteerd');
  await expect(page.locator('.rapport-waarschuwing')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Maak voorvertoning', exact: true })).toBeEnabled();

  // Meer aanvinken dan het sjabloon draagt wordt geweigerd met uitleg.
  await page.locator('.rapport-grafieken:not(.gekozen-lijst) input[type=checkbox]:not([disabled])').first().click();
  await expect(page.locator('.melding--fout')).toContainText('draagt 3 grafieken');
  await expect(page.locator('.rapport-teller')).toHaveText('3 van 3 geselecteerd');

  // Volgorde wijzigen.
  const eersteVoor = await page.locator('.gekozen-lijst .rapport-grafiek').first().getAttribute('data-key');
  await page.locator('.gekozen-lijst .rapport-grafiek').nth(1).locator('[data-omhoog]').click();
  const eersteNa = await page.locator('.gekozen-lijst .rapport-grafiek').first().getAttribute('data-key');
  expect(eersteNa).not.toBe(eersteVoor);
  // De bovenste kan niet omhoog.
  await expect(page.locator('.gekozen-lijst .rapport-grafiek').first().locator('[data-omhoog]')).toBeDisabled();
  // Slepen werkt ook: de laatste rij op de eerste laten vallen zet hem bovenaan.
  const laatsteKey = await page.locator('.gekozen-lijst .rapport-grafiek').last().getAttribute('data-key');
  // Aan de greep, want het midden van een rij kan een invoerveld zijn: daar begint een muis geen sleep. Slepen gebeurt
  // met een muis op een hoger scherm: schuift de pagina tijdens het slepen, dan breekt WebKit de sleep af.
  const maat = page.viewportSize();
  await page.setViewportSize({ width: maat.width, height: 1400 });
  await page.locator('.gekozen-lijst .rapport-greep').first().scrollIntoViewIfNeeded();
  await page.locator('.gekozen-lijst .rapport-greep').last().dragTo(page.locator('.gekozen-lijst .rapport-greep').first());
  await expect(page.locator('.gekozen-lijst .rapport-grafiek').first()).toHaveAttribute('data-key', laatsteKey);
  await page.setViewportSize(maat);
  // Deze klant heeft geen doel of fase: dan staat er geen regel, ook geen uitleg dat er geen is.
  await expect(page.locator('.rapport-doel')).toHaveCount(0);

  await geenOverloop(page);
  expect(fouten).toEqual([]);
});

test('de voorvertoning toont de echte PDF en die wordt daarna eenmaal verstuurd', async ({ page }) => {
  // Een PDF bouwen, bewaren en terughalen duurt langer dan de standaardgrens.
  test.setTimeout(90000);
  const fouten = []; page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
  await login(page);
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await page.locator('#boodschap').fill('Je blijft opdagen, ook in drukke weken. Daar zit je winst.');
  await page.locator('#focus').fill('Dit ritme vasthouden.');
  await page.locator('[data-toelichting]').first().fill('Meer gewicht bij hetzelfde aantal herhalingen.');

  await page.getByRole('button', { name: 'Maak voorvertoning', exact: true }).click();
  // Een fout onderweg moet meteen te zien zijn in plaats van als tijdsoverschrijding.
  await expect(page.locator('.melding--fout')).toHaveCount(0, { timeout: 45000 });
  const kader = page.locator('#rapport-pdf');
  await expect(kader).toBeVisible({ timeout: 45000 });
  // Het echte PDF-bestand wordt pagina voor pagina in de pagina getekend, met bladerknoppen,
  // zodat het ook op een iPhone volledig te bekijken is.
  await expect(kader.locator('canvas')).toBeVisible({ timeout: 30000 });
  await expect(kader.locator('.pdf-viewer-stand')).toContainText(/Pagina 1 van \d+/);
  expect(await kader.locator('canvas').evaluate(c => c.width > 0 && c.height > 0)).toBe(true);
  await expect(page.locator('.rapport-voorvertoning .stil').first()).toContainText('pagina');
  // Eén knop om te downloaden (onderaan, bij de andere acties) en één om de PDF apart te openen.
  await expect(page.getByRole('button', { name: 'PDF downloaden', exact: true })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'PDF downloaden', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'In nieuw tabblad', exact: true })).toBeVisible();
  // De bevestiging noemt klant, adres, periode en sjabloon.
  await expect(page.locator('.rapport-bevestiging')).toContainText('Sam');
  await expect(page.locator('.rapport-bevestiging')).toContainText(klant.email);
  await expect(page.locator('.rapport-bevestiging')).toContainText('Highlights');
  await page.screenshot({ path: '.local/ui-proof/coach-rapport-werkruimte.png', fullPage: true });
  // Op een breed scherm is de werkruimte pas echt te beoordelen; dat beeld is ook het bewijs.
  await page.setViewportSize({ width: 1280, height: 1000 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.screenshot({ path: '.local/ui-proof/coach-rapport-desktop-boven.png' });
  await page.locator('.rapport-voorvertoning').scrollIntoViewIfNeeded();
  await page.screenshot({ path: '.local/ui-proof/coach-rapport-desktop-voorvertoning.png' });
  await geenOverloop(page);
  await page.setViewportSize({ width: 390, height: 844 });

  const voor = verzonden.length;
  const versturen = page.getByRole('button', { name: 'Akkoord & versturen', exact: true });
  // Echt dubbelklikken: twee klikken achter elkaar, zonder ertussen te wachten. De grendel zit
  // in de database, dus ook als beide verzoeken vertrekken hoort er één mail uit te komen.
  await versturen.dispatchEvent('click');
  await versturen.dispatchEvent('click');
  await expect(page.locator('.melding--ok')).toContainText('Verstuurd naar', { timeout: 30000 });
  expect(verzonden.length - voor, 'dubbelklikken levert één mail op').toBe(1);
  expect(verzonden.at(-1).ontvanger).toBe(klant.email);
  expect(Buffer.isBuffer(verzonden.at(-1).pdf)).toBe(true);

  // Het rapport staat in de geschiedenis met zijn stand.
  await expect(page.locator('.rapport-geschiedenis li').first()).toContainText('Aanvaard door de mailserver');
  await geenOverloop(page);
  expect(fouten).toEqual([]);

  // Dezelfde geschiedenis staat in het klantprofiel, met de PDF erbij.
  await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}`);
  await openRapportblok(page);
  const profielRij = page.locator('.rapport-geschiedenis--profiel li').first();
  await expect(profielRij).toContainText('Aanvaard door de mailserver', { timeout: 20000 });
  await expect(profielRij).toContainText('Highlights');
  await expect(profielRij.getByRole('button', { name: /PDF openen/ })).toBeVisible();
});

test('een concept kan later vanuit het klantprofiel worden hervat', async ({ page }) => {
  test.setTimeout(90000);
  const fouten = []; page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
  await login(page);
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await page.getByRole('button', { name: /Verdieping/ }).click();
  await page.locator('#boodschap').fill('Dit is een concept dat ik later afmaak.');
  await page.locator('#focus').fill('Slaap eerst.');
  await page.getByRole('button', { name: 'Maak voorvertoning', exact: true }).click();
  await expect(page.locator('#rapport-pdf canvas')).toBeVisible({ timeout: 45000 });
  const gekozen = await page.locator('.gekozen-lijst .rapport-grafiek').evaluateAll(n => n.map(x => x.dataset.key));

  // Weg zonder te versturen: het concept staat in het profiel, met een knop om verder te gaan.
  await page.goto(`${origin}/coach/klant.html?id=${klant.user.id}`);
  await openRapportblok(page);
  const conceptRij = page.locator('.rapport-geschiedenis--profiel li').first();
  await expect(conceptRij).toContainText('Concept', { timeout: 20000 });
  await conceptRij.getByRole('link', { name: 'Concept hervatten' }).click();
  await expect(page).toHaveURL(/hervat=/);
  // Alles staat terug zoals het was, met de bewaarde PDF in beeld.
  await expect(page.locator('.melding--ok')).toContainText('hervat', { timeout: 30000 });
  await expect(page.locator('#boodschap')).toHaveValue('Dit is een concept dat ik later afmaak.');
  await expect(page.locator('#focus')).toHaveValue('Slaap eerst.');
  await expect(page.locator('.rapport-sjabloon[aria-pressed="true"], .rapport-sjabloon.gekozen').first()).toContainText('Verdieping');
  expect(await page.locator('.gekozen-lijst .rapport-grafiek').evaluateAll(n => n.map(x => x.dataset.key))).toEqual(gekozen);
  await expect(page.locator('#rapport-pdf[data-bewaard="ja"] canvas')).toBeVisible({ timeout: 30000 });
  // Zonder ?hervat toont de werkruimte het concept als aanbod, niet als verrassing.
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await expect(page.locator('.rapport-hervat')).toContainText('Concept van');
  await page.getByRole('button', { name: 'Nieuw beginnen', exact: true }).click();
  await expect(page.locator('.rapport-hervat')).toHaveCount(0);
  await geenOverloop(page);
  expect(fouten).toEqual([]);
});

test('de werkruimte is bruikbaar op een telefoon', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await expect(page.locator('.rapport-teller')).toBeVisible();
  await geenOverloop(page);
  // Geen invoerveld onder 16 px, anders zoomt iOS in bij het aantikken.
  expect(await page.locator('.rapport-werkruimte input, .rapport-werkruimte textarea, .rapport-werkruimte select').evaluateAll(
    nodes => nodes.filter(n => n.type !== 'checkbox' && n.getClientRects().length).every(n => parseFloat(getComputedStyle(n).fontSize) >= 16)
  )).toBe(true);
  // Elke zichtbare knop blijft aantikbaar.
  expect(await page.locator('.rapport-werkruimte button').evaluateAll(
    nodes => nodes.filter(n => n.getClientRects().length).every(n => n.getBoundingClientRect().height >= 44)
  )).toBe(true);
  // De naam van een grafiek loopt hoogstens tussen twee woorden door op een volgende regel. Op 390 breed stond er
  // "Afge werkt e traini ngen", omdat de pijltjes en de eenheid de naam geen plaats lieten (22/12/2026).
  const gebrokenWoorden = () => page.locator('.rapport-vink span').evaluateAll(namen => namen.flatMap(naam => {
    const tekst = naam.firstChild;
    return [...tekst.data.matchAll(/[\p{L}\p{N}]+/gu)].filter(woord => {
      const stuk = document.createRange();
      stuk.setStart(tekst, woord.index); stuk.setEnd(tekst, woord.index + woord[0].length);
      return new Set([...stuk.getClientRects()].filter(vak => vak.width > 0).map(vak => Math.round(vak.top))).size > 1;
    }).map(woord => `${woord[0]} in "${tekst.data}"`);
  }));
  expect(await gebrokenWoorden()).toEqual([]);
  await page.setViewportSize({ width: 320, height: 720 });
  await geenOverloop(page);
  expect(await gebrokenWoorden()).toEqual([]);
  await page.screenshot({ path: '.local/ui-proof/coach-rapport-telefoon.png', fullPage: true });
});

test('de coach kan de PDF downloaden om hem zelf te versturen', async ({ page }) => {
  test.setTimeout(90000);
  const fouten = []; page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
  await login(page);
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await page.locator('#boodschap').fill('Mooi werk deze maand.');
  const voor = verzonden.length;
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'PDF downloaden', exact: true }).click();
  const bestand = await download;
  // De naam bevat klant en periode, zodat je hem in je mailprogramma herkent.
  expect(bestand.suggestedFilename()).toMatch(/^mdk-voortgangsrapport-sam-\d{4}-\d{2}-\d{2}-tot-\d{4}-\d{2}-\d{2}\.pdf$/);
  const pad = await bestand.path();
  const bytes = await readFile(pad);
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect(bytes.length).toBeGreaterThan(20000);
  // Downloaden verstuurt niets en bewaart geen versie.
  expect(verzonden.length).toBe(voor);
  await expect(page.locator('.melding--ok')).toContainText('zelf versturen');
  expect(fouten).toEqual([]);
});

test('een wijziging maakt de voorvertoning ongeldig en ordenen wijst de juiste grafieken aan', async ({ page }) => {
  test.setTimeout(60000);
  const fouten = []; page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
  await login(page);
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await expect(page.locator('.rapport-teller')).toHaveText('3 van 3 geselecteerd');

  // 1. Een voorvertoning maken, daarna de coachtekst aanpassen. De oude PDF blijft zichtbaar,
  // maar versturen kan niet meer voor er een nieuwe is: wat er staat is niet meer wat je stuurt.
  await page.getByRole('button', { name: 'Maak voorvertoning', exact: true }).click();
  await expect(page.locator('#rapport-pdf canvas')).toBeVisible({ timeout: 30000 });
  await expect(page.locator('#voorvertoning-verouderd')).toBeHidden();
  await page.locator('#boodschap').fill('Een andere boodschap dan in deze PDF staat.');
  await expect(page.locator('#voorvertoning-verouderd')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Akkoord & versturen', exact: true })).toBeDisabled();
  // De PDF zelf blijft staan, zodat de coach ziet wat hij aan het aanpassen is.
  await expect(page.locator('#rapport-pdf canvas')).toBeVisible();
  // Een nieuwe voorvertoning maakt het weer geldig.
  await page.getByRole('button', { name: 'Voorvertoning vernieuwen', exact: true }).click();
  await expect(page.locator('#voorvertoning-verouderd')).toBeHidden({ timeout: 30000 });

  // 2. De mailtekst staat niet in de PDF en maakt de voorvertoning dus niet ongeldig.
  await page.locator('#mailbericht').fill('Hierbij je rapport.');
  await expect(page.locator('#voorvertoning-verouderd')).toBeHidden();

  // 3. Te veel grafieken, dan ordenen: de waarschuwing moet de grafieken noemen die er ná het
  // verplaatsen buiten vallen, niet die van ervoor.
  await page.getByRole('button', { name: /Compleet/ }).click();
  await expect(page.locator('.rapport-teller')).toHaveText('7 van 7 geselecteerd');
  await page.getByRole('button', { name: /Highlights/ }).click();
  await expect(page.locator('.rapport-teller')).toHaveText('7 van 3 geselecteerd · vink er 4 uit');
  const buitenVoor = await page.locator('.gekozen-lijst .rapport-grafiek.valt-weg').first().getAttribute('data-key');
  // De vierde grafiek naar voren halen: hij hoort daarna binnen het sjabloon te vallen.
  const vierde = page.locator('.gekozen-lijst .rapport-grafiek').nth(3);
  const sleutel = await vierde.getAttribute('data-key');
  for (let i = 0; i < 2; i++) await page.locator(`.gekozen-lijst .rapport-grafiek[data-key="${sleutel}"] [data-omhoog]`).click();
  await expect(page.locator(`.gekozen-lijst .rapport-grafiek[data-key="${sleutel}"]`)).not.toHaveClass(/valt-weg/);
  const buitenNa = await page.locator('.gekozen-lijst .rapport-grafiek.valt-weg').first().getAttribute('data-key');
  expect(buitenNa, 'de waarschuwing wijst na het ordenen andere grafieken aan').not.toBe(sleutel);
  expect(buitenVoor).not.toBe(null);
  expect(fouten).toEqual([]);
});

test('een concept in de oude vorm (oefening van voor de periode, 55 dagen) gaat open en kan nog verstuurd worden', async ({ page }) => {
  test.setTimeout(120000);
  const fouten = []; page.on('pageerror',x=>{if(!/access control checks/.test(x.message))fouten.push(x.message);});
  // Een Back Squat van lang voor de periode: tot 28/12/2026 was dat de oefening die het rapport vanzelf koos.
  check(await admin.from('workout_logs').insert({ user_id: klant.user.id, log_date: datum(80), request_id: randomUUID(), data: { status: 'done', workout_name: 'Oud', sets: [{ exercise_id: 'ex_oud', exercise_name: 'Back Squat', set_num: 1, reps: 5, weight_kg: 80 }] } }));
  await login(page);
  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}`);
  await expect(page.locator('.rapport-teller')).toHaveText('3 van 3 geselecteerd');
  await page.getByRole('button', { name: 'Maak voorvertoning', exact: true }).click();
  await expect(page.locator('#rapport-pdf canvas')).toBeVisible({ timeout: 45000 });

  // Het bewaarde concept terugzetten naar de vorm van voor de wijziging: de oude oefenkeuze, 55 dagen, en
  // vergelijkingen van de eerste tegen de laatste dag (zonder het veld perWeek).
  const rij = check(await admin.from('client_reports').select('id,spec').eq('user_id', klant.user.id).eq('status', 'concept').is('superseded_at', null).order('created_at', { ascending: false }).limit(1))[0];
  const oud = { ...rij.spec, oefeningId: 'ex_oud', grafieken: (rij.spec.grafieken || []).map(g => { const v = { ...(g.vergelijking || {}) }; delete v.perWeek; return { ...g, vergelijking: v, ...(g.key === 'strength' ? { label: 'Back Squat' } : {}) }; }) };
  check(await admin.from('client_reports').update({ spec: oud, period_from: datum(55), period_to: datum(1) }).eq('id', rij.id));

  await page.goto(`${origin}/coach/rapport.html?id=${klant.user.id}&hervat=${rij.id}`);
  await expect(page.locator('.melding--ok')).toContainText('hervat', { timeout: 30000 });
  await expect(page.locator('#periode-van')).toHaveValue(datum(55));
  await expect(page.locator('#periode-tot')).toHaveValue(datum(1));
  await expect(page.locator('.rapport-periode-uitkomst')).toHaveText('55 dagen');
  // De bewaarde PDF staat in beeld en de grafieken van het concept staan er nog.
  await expect(page.locator('#rapport-pdf[data-bewaard="ja"] canvas')).toBeVisible({ timeout: 30000 });
  expect(await page.locator('.gekozen-lijst .rapport-grafiek').evaluateAll(n => n.map(x => x.dataset.key))).toEqual(oud.grafieken.map(g => g.key));
  // De oude oefening viel buiten de periode: het scherm toont de oefening die de klant in de periode deed.
  await expect(page.locator('#rapport-inhoud')).not.toContainText('Back Squat');
  await expect(page.locator('.gekozen-lijst')).toContainText('Leg press');

  // Versturen kan zonder eerst iets te wijzigen: de bewaarde PDF gaat mee als bijlage.
  const voor = verzonden.length;
  await page.getByRole('button', { name: 'Akkoord & versturen', exact: true }).click();
  await expect(page.locator('.melding--ok')).toContainText('Verstuurd naar', { timeout: 30000 });
  expect(verzonden.length - voor).toBe(1);
  expect(verzonden.at(-1).ontvanger).toBe(klant.email);
  expect(Buffer.isBuffer(verzonden.at(-1).pdf)).toBe(true);
  expect(verzonden.at(-1).pdf.subarray(0, 5).toString()).toBe('%PDF-');
  await geenOverloop(page);
  expect(fouten).toEqual([]);
});
