import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {klantServer} from '../helpers/klant-server.mjs';
import {RIJST,zoek,openVoeding,plus,paginaVrij,metAi,luisterFouten,houTegen} from '../helpers/plus-blad.mjs';
import {veeg,laatLos,tweede,veegKlaar,allesTerug} from '../helpers/vinger.mjs';
import {today} from '../../assets/services/core.js';

// Een veeg naar rechts is één stap terug, op elk scherm, tot bij Vandaag (23/12/2026, wens van Maxime: "ik wil dat als je
// iets geselecteerd hebt dat er swipe naar right je terug naar het vorige scherm brengt met een mooie swipe weg animatie").
// Wat hier vastligt: het scherm volgt de vinger, het gaat weg of het veert terug, de klant komt precies één stap terug uit, en
// er gaat niets verloren. De regels zelf (hoe ver, hoe snel) staan in tests/terugveeg.test.mjs.
let bank,ana;
const datum=today(),dagen=n=>{const d=new Date(`${datum}T12:00:00Z`);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
test.beforeAll(async()=>{
 bank=await klantServer('veeg');
 ana=await bank.account('Ana',{kompas:true,rijen:{
  body_metrics:[-28,-14,-1].map((n,i)=>({log_date:dagen(n),data:{gewicht_kg:83-i}})),
  nutrition_logs:[{log_date:dagen(-1),request_id:randomUUID(),data:{datum:dagen(-1),maaltijd:'lunch',items:[{name:'Banaan',grams:120,kcal:105,eiwit:1.3,vet:0.4,kh:27,vezels:3,source:'mdk'}],photoUrl:null,remember:false}}],
 }});
});
test.afterAll(async()=>bank?.sluit());

const op=(page,pad)=>expect(page).toHaveURL(new RegExp(`/app/${pad.replace(/[.?]/g,'\\$&')}$`));
const x=(page,wat)=>page.locator(wat).evaluate(el=>el.getBoundingClientRect().left);
async function ga(page,pad){await page.goto(`${bank.origin}/app/${pad}`);await veegKlaar(page);}
const naarTab=async(page,pad)=>{await page.locator(`.mdk-navigation a[href="/app/${pad}"]`).click();await op(page,pad);await veegKlaar(page);};
// Bij de titel, boven een grafiek: over een grafiek schuif je met je duim, daar begint geen veeg terug.
const BOVEN={y:140};
const terug=async(page,pad)=>{await veeg(page);await op(page,pad);await veegKlaar(page);await allesTerug(page);};

test('van elk scherm één stap terug: een deel, zijn tabblad, het vorige tabblad, en bij Vandaag houdt het op',async({page})=>{
 test.setTimeout(60000);
 const fouten=luisterFouten(page);await bank.login(page,ana);await ga(page,'');
 await naarTab(page,'voeding.html');await naarTab(page,'progressie.html');
 await page.locator('[data-kaart="gewicht"]').click();await op(page,'progressie.html?deel=gewicht');await expect(page.locator('main h1')).toHaveText('Gewicht');
 // Half: het scherm hangt aan de vinger, en links komt Progressie tevoorschijn, met haar titel waar die straks staat.
 await veeg(page,{...BOVEN,dx:150,los:false});
 expect(Math.abs(await x(page,'main')-150)).toBeLessThan(25);
 const strook=page.locator('.mdk-veeg-strook');await expect(strook.locator('h1')).toHaveText('Progressie');expect(await strook.locator('i').count()).toBeGreaterThan(0);
 await expect(strook).toHaveAttribute('aria-hidden','true');
 // De balk en het menu blijven staan.
 expect(await x(page,'.mdk-brandbar')).toBe(0);expect(await x(page,'.mdk-navigation')).toBe(0);
 await laatLos(page);await op(page,'progressie.html');await expect(page.locator('main h1')).toHaveText('Progressie');await allesTerug(page);
 // Tussen tabbladen: terug naar waar de klant vandaan kwam, en niet altijd naar Vandaag.
 await terug(page,'voeding.html');await terug(page,'');
 await veeg(page);await page.waitForTimeout(400);await op(page,'');await allesTerug(page);
 // Een pagina zonder knop terug gaat naar het scherm waar de klant vandaan kwam.
 await naarTab(page,'voeding.html');await page.evaluate(()=>{const a=document.createElement('a');a.href='/app/daglog.html';document.querySelector('main').append(a);a.click();});
 await op(page,'daglog.html');await veegKlaar(page);await terug(page,'voeding.html');
 expect(fouten).toEqual([]);
});

test('na een veeg terug staat de aandacht op de rij waar de klant op tikte, zonder gele rand; met het toetsenbord is die rand er',async({page})=>{
 await bank.login(page,ana);await ga(page,'progressie.html');
 const kaart=page.locator('[data-kaart="gewicht"]'),rand=()=>kaart.evaluate(el=>[document.activeElement===el,getComputedStyle(el).outlineStyle]);
 await kaart.tap();await op(page,'progressie.html?deel=gewicht');await expect(page.locator('main h1')).toHaveText('Gewicht');
 // Over de grafiek schuiven (26/12/2026, schets van Max) veegt het scherm niet weg.
 await expect(page.locator('.prog-plaat')).toBeVisible();expect(await page.evaluate(()=>Boolean(document.elementFromPoint(190,420).closest('.prog-plaat')))).toBe(true);
 await veeg(page);await page.waitForTimeout(400);await op(page,'progressie.html?deel=gewicht');await allesTerug(page);
 await veeg(page,BOVEN);await op(page,'progressie.html');await allesTerug(page);await expect.poll(rand).toEqual([true,'none']);
 await page.keyboard.press('Tab');await page.evaluate(()=>document.activeElement.blur());await kaart.focus();expect(await rand()).toEqual([true,'solid']);
});

test('uit "Mijn voeding-data" en "Mijn training-data" terug naar Voeding en Training: het scherm blijft weg tot de vorige pagina er is',async({page})=>{
 const fouten=luisterFouten(page);await bank.login(page,ana);
 // Onthoudt waar het scherm stond op het moment dat de pagina verlaten werd.
 await page.addInitScript(()=>addEventListener('pagehide',()=>{const m=document.querySelector('main');if(m)sessionStorage.setItem('test-links',String(Math.round(m.getBoundingClientRect().left)));}));
 for(const [pagina,rij] of [['voeding.html','Mijn voeding-data'],['programma.html','Mijn training-data']]){
  await ga(page,pagina);await page.locator('main a',{hasText:rij}).click();await expect(page).toHaveURL(/progressie\.html\?deel=\w+&van=\w+$/);await veegKlaar(page);await expect(page.locator('main h1')).toBeVisible();
  await page.evaluate(()=>sessionStorage.removeItem('test-links'));
  // Eén keer antwoordt de server traag: ook dan schuift het oude scherm niet terug.
  if(pagina==='programma.html')await page.route('**/app/programma.html',async route=>{await new Promise(r=>setTimeout(r,2300));return route.continue();});
  await veeg(page,BOVEN);await op(page,pagina);
  expect(Number(await page.evaluate(()=>sessionStorage.getItem('test-links'))),pagina).toBeGreaterThan(300);await allesTerug(page);
 }
 expect(fouten).toEqual([]);
});

test('achter de plus: elke keuze gaat met een veeg terug naar de vier keuzes, en pas dan naar Voeding',async({page})=>{
 test.setTimeout(60000);
 const fouten=await openVoeding(page,bank,ana);await veegKlaar(page);await metAi(page,()=>RIJST);await plus(page);
 const keuzes=async()=>{await expect(zoek(page)).toHaveClass(/actief/);await expect(page.locator('#modal-zoek .acties button')).toHaveCount(4);await allesTerug(page);};
 for(const [keuze,laag,vak] of [['#knop-streepjescode','#modal-streepjescode','#modal-streepjescode .modal'],['#knop-maaltijden','#modal-maaltijden','#modal-maaltijden .modal'],['#knop-beschrijf','#meal-text-dialog','#meal-text-dialog']]){
  await page.locator(keuze).click();await expect(page.locator(laag)).toBeVisible();await page.waitForTimeout(320);
  // Het blad volgt de vinger, en het blad met de vier keuzes komt eronder vandaan.
  await veeg(page,{y:560,dx:150,los:false});
  expect(Math.abs(await x(page,vak)-150),laag).toBeLessThan(25);const onder=await x(page,'#modal-zoek .modal');expect(onder).toBeLessThan(-20);expect(onder).toBeGreaterThan(-120);
  await laatLos(page);await expect(page.locator(laag)).toBeHidden();await keuzes();
 }
 // Een product: van het portieblad terug naar dezelfde zoekterm.
 await page.locator('#zoek-invoer').fill('banaan');await page.locator('#zoek-resultaten .eten-naam').first().click();await expect(page.locator('#modal-portie')).toHaveClass(/actief/);await page.waitForTimeout(320);
 await veeg(page,{y:560});await expect(page.locator('#modal-portie')).not.toHaveClass(/actief/);await expect(page.locator('#zoek-invoer')).toHaveValue('banaan');await allesTerug(page);
 // "Klopt dit?" is een stap in hetzelfde blad: terug naar de beschrijving, met de tekst er nog in.
 await page.locator('#zoek-invoer').fill('');await page.locator('#knop-beschrijf').click();const blad=page.locator('#meal-text-dialog'),tekst=blad.locator('textarea');
 await tekst.fill('rijst met kip');await blad.getByRole('button',{name:'Verwerk mijn voeding'}).click();await expect(blad.locator('h2')).toHaveText('Klopt dit?');
 await veeg(page,{y:300,dx:150,los:false});await expect(blad.locator('.mdk-veeg-strook p')).toHaveText('Wat heb je gegeten?');expect(Math.abs(await x(page,'#meal-text-dialog h2')-170)).toBeLessThan(30);expect(await x(page,'#meal-text-dialog')).toBe(0);
 await laatLos(page);await expect(blad.locator('h2')).toHaveText('Wat heb je gegeten?');await expect(tekst).toHaveValue('rijst met kip');await allesTerug(page);
 await veeg(page,{y:560});await expect(blad).toBeHidden();await keuzes();
 // Nu pas sluit het blad zelf.
 await veeg(page,{y:560});await paginaVrij(page);await op(page,'voeding.html');await allesTerug(page);
 expect(fouten).toEqual([]);
});

test('wat nog niet bewaard is, gaat niet weg zonder vraag, en tijdens het bewaren blijft het blad staan',async({page})=>{
 test.setTimeout(60000);
 const fouten=luisterFouten(page);await bank.login(page,ana);await ga(page,'maaltijden.html');
 const open=page.getByRole('button',{name:'Maaltijd samenstellen'}),blad=page.locator('#meal-dialog'),vraag=page.locator('.stop-vraag');
 // Niets ingevuld: gewoon dicht.
 await open.click();await expect(blad).toBeVisible();await page.waitForTimeout(320);await veeg(page,{y:560});await expect(blad).toBeHidden();await allesTerug(page);
 await open.click();await blad.locator('input').first().fill('Mijn pasta');await page.waitForTimeout(320);
 await veeg(page,{y:560});await expect(vraag).toBeVisible();await expect(vraag).toContainText('Stoppen zonder te bewaren?');expect(await x(page,'#meal-dialog')).toBe(0);await allesTerug(page);
 // De vraag zelf veeg je niet weg.
 await veeg(page,{y:430});await page.waitForTimeout(400);await expect(vraag).toBeVisible();
 await vraag.getByRole('button',{name:'Verder invullen'}).click();await expect(vraag).toHaveCount(0);await expect(blad.locator('input').first()).toHaveValue('Mijn pasta');
 await veeg(page,{y:560});await vraag.getByRole('button',{name:'Niet bewaren'}).click();await expect(blad).toBeHidden();
 // Terwijl een portie bewaard wordt, is de knop terug uit: dan doet ook de veeg niets.
 await page.goto(`${bank.origin}/app/voeding.html`);await veegKlaar(page);await expect(page.locator('#knop-beschrijf')).toBeEnabled();await plus(page);
 await page.locator('#zoek-invoer').fill('banaan');await page.locator('#zoek-resultaten .eten-naam').first().click();const portie=page.locator('#modal-portie');await expect(portie).toHaveClass(/actief/);
 const server=await houTegen(page,'**/api/v2/log/save');await portie.getByRole('button',{name:/^Toevoegen/}).click();await expect(portie.locator('.blad-terug')).toBeDisabled();
 await veeg(page,{y:600,los:false});expect(await x(page,'#modal-portie .modal')).toBe(0);await laatLos(page);await expect(portie).toHaveClass(/actief/);
 server.los();await paginaVrij(page);await allesTerug(page);
 expect(fouten).toEqual([]);
});

test('geen veeg: op en neer, naar links, te kort, een schuifknop, een tweede vinger, een vinger die afgebroken wordt',async({page})=>{
 test.setTimeout(60000);
 const fouten=await openVoeding(page,bank,ana);await veegKlaar(page);
 const blijft=async wat=>{await page.waitForTimeout(420);await op(page,'voeding.html');await allesTerug(page);expect(await x(page,'main'),wat).toBe(0);};
 // Op en neer en naar links blijft van de browser: die mag gewoon schuiven.
 expect(await veeg(page,{dx:0,dy:-160})).toEqual({neer:false,schuift:false});await blijft('op en neer');
 expect(await veeg(page,{dx:60,dy:140})).toEqual({neer:false,schuift:false});await blijft('schuin');
 expect(await veeg(page,{x:300,dx:-200})).toEqual({neer:false,schuift:false});await blijft('naar links');
 // Een echte veeg neemt de browser het schuiven af. Te kort en te traag: het scherm veert terug.
 expect((await veeg(page,{dx:90,ms:500})).schuift).toBe(true);await blijft('te kort');
 // Ver genoeg, maar op het einde teruggeduwd of afgebroken door de telefoon (een oproep).
 await veeg(page,{dx:220,los:false});await laatLos(page,'touchcancel');await blijft('afgebroken');
 // Een tweede vinger tijdens de veeg verandert niets: het scherm blijft aan de eerste hangen.
 await veeg(page,{dx:90,ms:500,los:false});const plaats=await x(page,'main');expect(await tweede(page,'touchstart',300,600)).toBe(true);await tweede(page,'touchmove',380,600);expect(await x(page,'main')).toBe(plaats);
 await tweede(page,'touchend',380,600);expect(await x(page,'main')).toBe(plaats);await laatLos(page);await blijft('tweede vinger');
 // Een lijst die opzij staat, schuift eerst zelf terug; een schuifknop is van de vinger.
 await page.evaluate(()=>{const el=document.createElement('div');el.id='proef';el.innerHTML='<div id="rij" style="overflow-x:auto;width:300px;height:80px"><p style="width:900px;height:60px">rij</p></div><input id="knop" type="range" style="width:300px;height:44px">';document.querySelector('main').prepend(el);document.querySelector('#rij').scrollLeft=120;scrollTo(0,0);});
 for(const wat of ['#rij','#knop']){const vak=await page.locator(wat).boundingBox();expect((await veeg(page,{x:vak.x+60,y:vak.y+20})).schuift,wat).toBe(false);await blijft(wat);}
 await page.evaluate(()=>{document.querySelector('#rij').scrollLeft=0;});const vak=await page.locator('#rij').boundingBox();expect((await veeg(page,{x:vak.x+60,y:vak.y+20,dx:60,ms:400})).schuift).toBe(true);await blijft('een lijst aan het begin');
 expect(fouten).toEqual([]);
});

test('de linkerrand: op een pagina is die van de telefoon, met een blad open gaat de app zelf één stap terug',async({page})=>{
 const fouten=await openVoeding(page,bank,ana);await veegKlaar(page);
 // De terugveeg van de telefoon zelf: de app blijft eraf en schuift niet mee.
 expect(await veeg(page,{x:6,dx:200})).toEqual({neer:false,schuift:false});await page.waitForTimeout(300);await op(page,'voeding.html');await allesTerug(page);
 await plus(page);await page.locator('#knop-streepjescode').click();await expect(page.locator('#modal-streepjescode')).toHaveClass(/actief/);await page.waitForTimeout(320);
 // Safari zou hier de hele pagina verlaten: de app houdt dat tegen bij het neerzetten van de vinger.
 expect(await veeg(page,{x:6,y:560})).toEqual({neer:true,schuift:true});
 await expect(page.locator('#modal-streepjescode')).not.toHaveClass(/actief/);await expect(zoek(page)).toHaveClass(/actief/);await op(page,'voeding.html');await allesTerug(page);
 // Een gewone tik en op en neer schuiven langs die rand werken nog.
 await page.evaluate(()=>{const knop=document.createElement('button');knop.id='randknop';knop.style.cssText='position:absolute;left:0;top:200px;width:60px;height:60px';knop.addEventListener('click',()=>{knop.dataset.geklikt='ja';});document.querySelector('#modal-zoek .modal').append(knop);});
 const rand=await page.locator('#randknop').boundingBox();await veeg(page,{x:8,y:rand.y+20,dx:0,stappen:1});await expect(page.locator('#randknop')).toHaveAttribute('data-geklikt','ja');
 await page.locator('#randknop').evaluate(el=>el.remove());await page.evaluate(()=>{const lang=document.createElement('div');lang.style.height='1500px';document.querySelector('#zoek-lijst').append(lang);});
 await veeg(page,{x:8,y:600,dx:0,dy:-200});expect(await page.evaluate(()=>Math.max(document.querySelector('#modal-zoek .modal').scrollTop,document.querySelector('#zoek-lijst').scrollTop))).toBeGreaterThan(120);
 expect(fouten).toEqual([]);
});

test('terwijl een scherm wegschuift telt geen tik, en wie minder beweging vraagt krijgt er geen',async({page})=>{
 test.setTimeout(60000);
 const fouten=await openVoeding(page,bank,ana);await veegKlaar(page);await plus(page);await page.locator('#knop-streepjescode').click();await page.waitForTimeout(320);
 // Meteen na het loslaten nog een vinger: die doet niets, ook niet op het blad eronder.
 expect(await page.evaluate(async()=>{
  const doel=document.elementFromPoint(190,560),stuur=(soort,px)=>{const e=new Event(soort,{bubbles:true,cancelable:true}),v={identifier:7,clientX:px,clientY:560};Object.defineProperty(e,'changedTouches',{value:[v]});Object.defineProperty(e,'touches',{value:soort==='touchend'?[]:[v]});doel.dispatchEvent(e);return e.defaultPrevented;};
  stuur('touchstart',190);for(const px of [240,300,360]){await new Promise(r=>setTimeout(r,20));stuur('touchmove',px);}stuur('touchend',360);
  await new Promise(r=>setTimeout(r,40));return stuur('touchstart',190);
 })).toBe(true);
 await expect(page.locator('#modal-streepjescode')).not.toHaveClass(/actief/);await expect(zoek(page)).toHaveClass(/actief/);await allesTerug(page);
 await page.emulateMedia({reducedMotion:'reduce'});await page.waitForTimeout(500);
 await veeg(page,{y:560,dx:150,los:false});expect(Math.abs(await x(page,'#modal-zoek .modal')-150)).toBeLessThan(25);
 await laatLos(page);await page.waitForTimeout(60);await expect(zoek(page)).not.toHaveClass(/actief/,{timeout:150});await allesTerug(page);
 expect(fouten).toEqual([]);
});

test('inloggen: van het wachtwoord met een veeg terug naar het e-mailadres, en daar houdt het op',async({page})=>{
 const fouten=luisterFouten(page);await page.goto(`${bank.origin}/app/login.html`);await veegKlaar(page);
 await expect(page.getByRole('button',{name:'Doorgaan'})).toBeEnabled();const adres=page.getByLabel('E-mailadres',{exact:true});await adres.fill('iemand@mdk.example.test');
 await veeg(page,{y:560});await page.waitForTimeout(400);await expect(adres).toBeVisible();
 await page.getByRole('button',{name:'Inloggen met wachtwoord'}).click();await expect(page.locator('#stap-wachtwoord')).toBeVisible();
 // Ook vanaf de rand, waar de browser anders het inlogscherm verlaat.
 expect((await veeg(page,{x:6,y:560})).neer).toBe(true);await expect(page.locator('#stap-wachtwoord')).toBeHidden();await expect(adres).toBeVisible();await expect(adres).toHaveValue('iemand@mdk.example.test');
 await allesTerug(page);expect(fouten).toEqual([]);
});
