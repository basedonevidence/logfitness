import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {leesAanbieder,zetAanbieder} from '../gsm/aanbieder.mjs';
import {bouwGsm,root} from '../gsm/bouw.mjs';

const NL='gsm/scherm/privacy.html',EN='gsm/scherm/privacy-en.html',lees=pad=>readFileSync(path.join(root,pad),'utf8');
const SPORTCLUB=Object.freeze({nl:'Deze website is van Sportclub Voorbeeld & Co. Ze staat bij een hostingbedrijf.',en:'This website belongs to Sportclub Voorbeeld & Co. A hosting company runs it.',mail:'info@sportclub.example.test'});
const metBestand=async(inhoud,werk)=>{const map=mkdtempSync(path.join(tmpdir(),'gsm-aanbieder-')),bestand=path.join(map,'aanbieder.json');try{writeFileSync(bestand,typeof inhoud==='string'?inhoud:JSON.stringify(inhoud));return await werk(bestand,path.join(map,'uit'));}finally{rmSync(map,{recursive:true,force:true});}};

test('wie de app enkel voor zichzelf online zet, heeft geen bestand nodig en houdt de privacypagina zoals ze is',()=>{
 assert.equal(leesAanbieder(path.join(tmpdir(),'gsm-geen-aanbieder.json')),null);
 for(const pad of [NL,EN,'gsm/scherm/start.html'])assert.equal(zetAanbieder(pad,lees(pad),null),lees(pad),pad);
});

test('een aanbieder staat in beide talen op de gebouwde privacypagina, met een adres voor vragen',()=>metBestand(SPORTCLUB,async(aanbieder,doel)=>{
 const uit=await bouwGsm({doel,videos:false,aanbieder}),gebouwd=pad=>readFileSync(path.join(doel,pad),'utf8'),mail='<a href="mailto:info@sportclub.example.test">info@sportclub.example.test</a>.';
 assert.equal(uit.aanbieder,true);
 assert.ok(gebouwd('privacy.html').includes(`Deze website is van Sportclub Voorbeeld &amp; Co. Ze staat bij een hostingbedrijf. Vragen over deze website of je gegevens: ${mail} De code staat op `));
 assert.ok(gebouwd('privacy-en.html').includes(`This website belongs to Sportclub Voorbeeld &amp; Co. A hosting company runs it. Questions about this website or your data: ${mail} The code is at `));
 assert.doesNotMatch(gebouwd('privacy.html'),/wie ze aanbiedt/);assert.doesNotMatch(gebouwd('privacy-en.html'),/whoever runs it/);
}));

test('wat een aanbieder schrijft, blijft tekst',()=>{
 const html=zetAanbieder(NL,lees(NL),{...SPORTCLUB,nl:'Van <script>alert(1)</script> "ons" $& $1'});
 assert.ok(html.includes('Van &lt;script&gt;alert(1)&lt;/script&gt; &quot;ons&quot; $&amp; $1. Vragen over'));assert.doesNotMatch(html,/<script>alert/);
 assert.ok(zetAanbieder(NL,lees(NL),{...SPORTCLUB,mail:'jan+app&co@sportclub.example.test'}).includes('<a href="mailto:jan+app&amp;co@sportclub.example.test">jan+app&amp;co@sportclub.example.test</a>.'));
});

test('zonder punt op het einde lopen twee zinnen niet in elkaar',()=>{
 for(const [tekst,wordt] of [['  Deze website is van Jan ','Deze website is van Jan.'],['Deze website is van Jan.','Deze website is van Jan.'],['Kom je ook eens langs?','Kom je ook eens langs?']])assert.ok(zetAanbieder(NL,lees(NL),{...SPORTCLUB,nl:tekst}).includes(` ${wordt} Vragen over deze website`),tekst);
});

test('een bestand uit Kladblok met een onzichtbaar teken vooraan werkt ook, en een adres met een plus',()=>{
 const club={...SPORTCLUB,mail:'jan+app@sportclub.example.test'};
 return metBestand(`\ufeff${JSON.stringify(club)}`,bestand=>assert.deepEqual(leesAanbieder(bestand),club));
});

test('een half ingevuld bestand stopt de bouw met een duidelijke fout, en de doelmap blijft staan',async()=>{
 const {nl,en,mail}=SPORTCLUB;
 for(const [inhoud,fout] of [[{en,mail},/ontbreekt "nl"/],[{nl,mail},/ontbreekt "en"/],[{nl,en},/ontbreekt "mail"/],[{nl:'  ',en,mail},/ontbreekt "nl"/],[{nl,en:5,mail},/ontbreekt "en"/],['null',/ontbreekt "nl"/],[{nl,en,mail:'geen adres'},/geen mailadres/],[{nl,en,mail:'a@b.be" onclick="x'},/geen mailadres/],[{nl,en,mail:`mailto:${mail}`},/geen mailadres/],[{nl,en,mail:`${mail}.`},/geen mailadres/],[{nl,en,mail:`${mail},`},/geen mailadres/],[{nl,en,mail:`${mail};`},/geen mailadres/],[{nl,en,mail:`(${mail})`},/geen mailadres/],['{nl:',/aanbieder\.json is geen geldige JSON/]])
  await metBestand(inhoud,async(aanbieder,doel)=>{await assert.rejects(bouwGsm({doel,videos:false,aanbieder}),fout,JSON.stringify(inhoud));assert.equal(existsSync(doel),false,'er is nog niets gebouwd of leeggemaakt');});
});

test('staat de zin niet meer of twee keer op de privacypagina, dan stopt de bouw',()=>{
 for(const pad of [NL,EN])for(const bron of ['<p>Een andere tekst.</p>',lees(pad)+lees(pad)])assert.throws(()=>zetAanbieder(pad,bron,SPORTCLUB),new RegExp(pad.replaceAll('.','\\.')),pad);
});

test('de bouw leest het bestand dat de uitleg noemt',()=>{
 const bouw=lees('gsm/bouw.mjs');
 assert.match(bouw,/^const AANBIEDER = path\.join\(root, 'gsm\/aanbieder\.json'\);$/m);assert.match(bouw,/function bouwGsm\(\{[^}]*\baanbieder = AANBIEDER\b/);
 for(const pad of ['README.md','README.nl.md','gsm/aanbieder.mjs'])assert.ok(lees(pad).includes('gsm/aanbieder.json'),pad);
});

test('een lang woord of webadres in die tekst loopt niet van een smal scherm',()=>assert.match(lees('gsm/scherm/tekst.css'),/^\.tekstblad\{[^}]*overflow-wrap:anywhere/m));

test('de privacypagina zegt ook wat er met je stem gebeurt, met de naam van de knop in de app',()=>{
 const engels=naam=>new RegExp(`'${naam}':'([^']+)'`).exec(lees('assets/i18n/en-voeding.js'))?.[1];
 assert.match(lees('app/voeding.html'),/<button id="knop-beschrijf"[^>]*>Beschrijf het<\/button>/);assert.match(lees('assets/features/client/meal-text-flow.js'),/t\('Inspreken'\)/);
 assert.ok(lees(NL).includes('Tik je bij Beschrijf het op Inspreken, dan'));assert.ok(lees(EN).includes(`If you tap ${engels('Inspreken')} under ${engels('Beschrijf het')}, your browser`));
});
