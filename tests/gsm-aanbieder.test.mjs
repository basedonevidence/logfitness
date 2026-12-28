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
 assert.ok(html.includes('Van &lt;script&gt;alert(1)&lt;/script&gt; &quot;ons&quot; $&amp; $1 Vragen over'));assert.doesNotMatch(html,/<script>alert/);
});

test('een half ingevuld bestand stopt de bouw met een duidelijke fout, en de doelmap blijft staan',async()=>{
 const {nl,en,mail}=SPORTCLUB;
 for(const [inhoud,fout] of [[{en,mail},/ontbreekt "nl"/],[{nl,mail},/ontbreekt "en"/],[{nl,en},/ontbreekt "mail"/],[{nl:'  ',en,mail},/ontbreekt "nl"/],[{nl,en:5,mail},/ontbreekt "en"/],['null',/ontbreekt "nl"/],[{nl,en,mail:'geen adres'},/geen mailadres/],[{nl,en,mail:'a@b.be" onclick="x'},/geen mailadres/],['{nl:',/aanbieder\.json is geen geldige JSON/]])
  await metBestand(inhoud,async(aanbieder,doel)=>{await assert.rejects(bouwGsm({doel,videos:false,aanbieder}),fout,JSON.stringify(inhoud));assert.equal(existsSync(doel),false,'er is nog niets gebouwd of leeggemaakt');});
});

test('staat de zin niet meer op de privacypagina, dan stopt de bouw',()=>{
 for(const pad of [NL,EN])assert.throws(()=>zetAanbieder(pad,'<p>Een andere tekst.</p>',SPORTCLUB),new RegExp(pad.replaceAll('.','\\.')),pad);
});
