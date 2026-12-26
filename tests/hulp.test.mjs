// De vragen onder Hulp op de pagina Meer (22/12/2026, nr. 22): data/hulp.json. Web, iPhone en Android lezen dit bestand.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {BEVESTIG_WOORD} from '../lib/server/account-handler.mjs';
import enAccount from '../assets/i18n/en-account.js';
import enGedeeld from '../assets/i18n/en-gedeeld.js';
import en from '../assets/i18n/en.js';
import enVoeding from '../assets/i18n/en-voeding.js';

const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');
const hulp=JSON.parse(lees('data/hulp.json')),teksten=hulp.vragen.flatMap(({nl,en})=>[nl.v,nl.a,en.v,en.a]);
const zinnen=tekst=>tekst.split(/(?<=[.?!])\s+/).filter(Boolean);

test('de vorm is die van het contract: acht tot tien vragen, in het Nederlands en het Engels',()=>{
 assert.deepEqual(Object.keys(hulp),['versie','mail','vragen']);assert.equal(hulp.versie,1);
 assert.ok(hulp.vragen.length>=8&&hulp.vragen.length<=10,String(hulp.vragen.length));
 for(const vraag of hulp.vragen){
  assert.deepEqual(Object.keys(vraag),['nl','en']);
  for(const taal of ['nl','en']){
   assert.deepEqual(Object.keys(vraag[taal]),['v','a']);
   for(const tekst of Object.values(vraag[taal])){assert.equal(tekst,tekst.trim());assert.ok(tekst.length>10);}
  }
 }
 assert.equal(new Set(teksten).size,teksten.length,'geen dubbele zinnen');
});

test('het adres is het adres dat in het privacybeleid staat',()=>{
 assert.ok(lees('privacy.html').includes(`mailto:${hulp.mail}`)||lees('privacy.html').includes(hulp.mail));
 assert.match(hulp.mail,/^[a-z]+@example\.com$/);
});

test('kort: hoogstens drie zinnen per antwoord, geen emoji en geen gedachtestreepjes',()=>{
 for(const tekst of teksten){
  assert.doesNotMatch(tekst,/[–—]|\p{Extended_Pictographic}/u,tekst);
  assert.doesNotMatch(tekst,/'/,`${tekst}: gebruik ’ zoals in de rest van de app`);
 }
 for(const {nl,en} of hulp.vragen)for(const {v,a} of [nl,en]){
  assert.ok(zinnen(a).length<=3,`${zinnen(a).length} zinnen: ${a}`);
  assert.ok(a.length<=240,`${a.length} tekens: ${a}`);
  assert.ok(v.length<=70,`${v.length} tekens: ${v}`);
 }
});

test('de woorden van de app: Training en Dagboek, niet workout, check-in of RPE',()=>{
 for(const {nl} of hulp.vragen)assert.doesNotMatch(`${nl.v} ${nl.a}`,/workout|check-in|daglog|\brpe\b|afvallen|verbranden|cheat|zondig|don.t die/i,nl.v);
});

test('geen namen van een toestel, een winkel of een gezondheidsapp: hetzelfde bestand staat in de drie apps',()=>{
 // Apple aanvaardt in een iPhone-app geen namen van andere mobiele platformen (App Review Guideline 2.3.10).
 for(const tekst of teksten)assert.doesNotMatch(tekst,/iphone|ipad|android|google|app store|play store|health connect|apple/i,tekst);
});

test('wat de tekst een knop of pagina noemt, heet in de app ook zo',()=>{
 const woorden=Object.assign({},en,enGedeeld,enVoeding,enAccount);
 const account=hulp.vragen.find(({nl})=>/verwijder ik mijn account/.test(nl.v));
 for(const taal of ['nl','en'])assert.ok(account[taal].a.includes(BEVESTIG_WOORD),'het woord dat je moet typen is in beide talen hetzelfde');
 let gezien=0;
 for(const naam of ['Meer','Voeding','Bewaren','Account en gegevens','Account verwijderen']){
  assert.ok(woorden[naam],`${naam} staat niet in het woordenboek`);
  for(const {nl,en:engels} of hulp.vragen){
   if(!new RegExp(`(^|[^\\p{L}])${naam}([^\\p{L}]|$)`,'u').test(nl.a))continue;
   gezien++;assert.ok(engels.a.includes(woorden[naam]),`${naam} heet in het Engels ${woorden[naam]}: ${engels.a}`);
  }
 }
 assert.ok(gezien>=6);
});
