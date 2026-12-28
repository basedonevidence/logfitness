import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Blok} from './helpers/blok.mjs';

// Het gesprek tekent zich bij elke vraag en elk antwoord opnieuw. Met de echte code van vraag.js; wat er rond het gesprek staat, is leeg.
const BRON=readFileSync(new URL('../assets/features/client/vraag.js',import.meta.url),'utf8');
const stuk=(van,tot)=>{const begin=BRON.indexOf(van),eind=BRON.indexOf(tot,begin);if(begin<0||eind<0)throw new Error(`niet gevonden: ${van}`);return BRON.slice(begin,eind);};
const CODE=[stuk('const actieKaart=','// De twee suggesties in het lege invoerveld'),stuk('const vakVan=','// De knoppen naast de titel'),stuk('function teken(){','// De suggesties staan in het lege invoerveld')].join('\n');
const el=(soort,klasse='',tekst)=>{const blok=new Blok(soort);blok.className=klasse;if(tekst!==undefined)blok.append(tekst);return blok;};
function gesprek(berichten){
 const vaste=new Map(),body=new Blok('body'),root={querySelector(id){if(!vaste.has(id)){const blok=new Blok(id);vaste.set(id,blok);body.append(blok);}return vaste.get(id);}};
 const kaarten=new WeakMap(),leeg=()=>{},naam=soort=>(...met)=>el(soort,soort,met[0]?.tekst);
 // Zoals de echte (mdktje-training.test.mjs): dezelfde kaart zolang de training loopt.
 assert.match(BRON,/^import \{kaartVan\} from '\.\/mdktje-training\.js';$/m);
 const kaartVan=actie=>{if(!kaarten.has(actie)){const kaart=el('section','training');kaart.append(el('input'),el('input'));kaarten.set(actie,kaart);}return kaarten.get(actie);};
 const wereld={root,el,t:tekst=>tekst,berichten,bezig:false,getoond:0,wachtGetoond:false,paneelOpen:false,beschikbaar:true,rest:null,gebruiker:'klant',bewaar:leeg,FOTO_TEKST:'Foto',fotoBeelden:new WeakMap(),
  mdktjeHtml:()=>'',kleinStand:()=>'',kopBotje:{zetBasis:leeg,speel:leeg},botjeBasis:()=>'rust',restTekst:()=>'',kaartVan,voorstelKaart:naam('voorstel'),voedingKaart:naam('voeding'),overnameKaart:naam('overname'),
  toonPaneel:leeg,tekenKop:leeg,tekenPaneel:leeg,tekenTips:leeg,tekenBijlage:leeg,naarOnder:leeg};
 const teken=new Function('wereld',`with(wereld){${CODE}\nreturn teken;}`)(wereld),lijst=root.querySelector('#vraag-lijst');
 return {lijst,nieuw:()=>lijst.childNodes.map(vak=>/ vraag-bericht--nieuw\b/.test(vak.className)),teken(nieuw={}){Object.assign(wereld,nieuw);teken();return lijst.childNodes.map(b=>b.childNodes.filter(deel=>deel.className!=='vraag-wie').map(deel=>deel.textContent.trim()||deel.className));}};
}

test('komt er iets bij in het gesprek, dan blijft de kaart van een training die loopt gewoon staan, met het vak waarin de klant typt',()=>{
 const training={soort:'training',stand:'bezig'},voorstel={tekst:'Meer eiwit'},voeding={soort:'voeding',tekst:'Boterham'};
 const berichten=[{role:'user',content:'Ik ga nu trainen'},{role:'assistant',content:'Zet je klaar',voorstellen:[voorstel],acties:[training,voeding]}],g=gesprek(berichten);
 assert.deepEqual(g.teken(),[['Ik ga nu trainen'],['Zet je klaar','Meer eiwit','training','Boterham']]);
 const vak=g.lijst.querySelector('input'),oud=g.lijst.querySelector('.voeding');
 berichten.push({role:'user',content:'Hoe zwaar?'});assert.deepEqual(g.teken({bezig:true}).at(-1),['Even denken…']);
 assert.deepEqual(g.nieuw(),[false,false,true,true],'enkel wat erbij kwam, komt met een beweging in beeld');
 berichten.push({role:'assistant',content:'Rustig beginnen'});voorstel.tekst='Toegepast';voeding.tekst='Toegevoegd';
 assert.deepEqual(g.teken({bezig:false}),[['Ik ga nu trainen'],['Zet je klaar','Toegepast','training','Toegevoegd'],['Hoe zwaar?'],['Rustig beginnen']],'de rest is wel vers');
 assert.ok(g.lijst.querySelector('input')===vak&&vak.isConnected);assert.deepEqual([vak.weg,oud.weg],[false,true],'nooit even van de pagina: dan is het toetsenbord weg');
});

test('een ander gesprek toont enkel zijn eigen berichten',()=>{
 const g=gesprek([{role:'user',content:'Een'},{role:'assistant',content:'Twee',acties:[{soort:'training',stand:'bezig'}]}]);g.teken();
 assert.deepEqual(g.teken({berichten:[{role:'user',content:'Drie'}]}),[['Drie']]);assert.deepEqual(g.teken({berichten:[]}),[]);
});

// De pagina Gesprekken: een tik op een gesprek haalt het op, en dat kan even duren.
function paneel({deleteChat=async()=>{}}={}){
 const wacht=new Map(),gemeld=[],leeg=()=>{},root=new Blok('root');let doe=null;
 const wereld={root:{querySelector:()=>root},el,kop:{},gesprekDatum:leeg,locale:leeg,setTimeout:leeg,deleteChat,berichten:['nu'],gesprek:{id:'nu'},gesprekken:[{id:'a'},{id:'b'}],paneelOpen:false,bezig:false,sinds:0,getoond:0,knopGesprekken:root,history:{state:null,pushState:leeg,back:leeg},addEventListener:leeg,
  t:tekst=>tekst,vloeiWissel:leeg,teken:()=>doe?.tekenPaneel(),bewaarHier:leeg,toonFout:tekst=>{if(tekst)gemeld.push(tekst);},uitOpslag:berichten=>berichten??[],getChat:id=>new Promise((los,faal)=>{wacht.set(id,{los:()=>los({berichten:[id]}),leeg:()=>los(null),faal:()=>faal(new Error('geen verbinding'))});})};
 doe=new Function('wereld',`with(wereld){${stuk('let gesprekBeurt','function teken(){')}\nreturn {toonPaneel,openGesprek,tekenPaneel};}`)(wereld);
 doe.toonPaneel(true);
 return {...doe,gemeld,komtAan:async(id,hoe='los')=>{wacht.get(id)[hoe]();await new Promise(setImmediate);},
  async verwijder(id){const knop=()=>root.querySelectorAll('.vraag-gesprek').find(vak=>vak.dataset.id===id).querySelector('.vraag-gesprek-weg');knop().click();knop().click();await new Promise(setImmediate);},stand:()=>[wereld.gesprek.id,wereld.berichten.join(),wereld.paneelOpen]};
}
test('een gesprek dat traag laadt, opent enkel als de klant er nog op wacht',async()=>{
 const gewoon=paneel();gewoon.openGesprek('a');await gewoon.komtAan('a');assert.deepEqual(gewoon.stand(),['a','a',false]);
 const terug=paneel();terug.openGesprek('a');terug.toonPaneel(false);await terug.komtAan('a');assert.deepEqual(terug.stand(),['nu','nu',false],'hij ging terug naar zijn gesprek');
 const weer=paneel();weer.openGesprek('a');weer.toonPaneel(false);weer.toonPaneel(true);await weer.komtAan('a');assert.deepEqual(weer.stand(),['nu','nu',true],'en kwam weer op de lijst');
 const eerst=paneel();eerst.openGesprek('a');eerst.openGesprek('b');await eerst.komtAan('a');assert.deepEqual(eerst.stand(),['nu','nu',true],'hij koos een ander, en dat laadt nog');await eerst.komtAan('b');assert.deepEqual(eerst.stand(),['b','b',false]);
 const ander=paneel();ander.openGesprek('a');ander.openGesprek('b');await ander.komtAan('b');await ander.komtAan('a');assert.deepEqual(ander.stand(),['b','b',false],'hij koos een ander');
});
test('verwijdert de klant een gesprek dat nog laadt, dan opent het niet meer; een ander gesprek wel',async()=>{
 for(const hoe of ['los','leeg']){const zelf=paneel();zelf.openGesprek('a');await zelf.verwijder('a');await zelf.komtAan('a',hoe);assert.deepEqual([zelf.gemeld,zelf.stand()],[[],['nu','nu',true]]);}
 // Het verwijderen kan zelf ook even duren.
 for(const hoe of ['los','leeg']){
  let klaar;const traag=paneel({deleteChat:()=>new Promise(los=>{klaar=los;})});traag.openGesprek('a');await traag.verwijder('a');await traag.komtAan('a',hoe);assert.deepEqual([traag.gemeld,traag.stand()],[[],['nu','nu',true]]);
  klaar();await new Promise(setImmediate);assert.deepEqual(traag.stand(),['nu','nu',true]);
 }
 const mislukt=paneel({deleteChat:async()=>{throw new Error('geen verbinding');}});await mislukt.verwijder('a');assert.deepEqual(mislukt.gemeld,['geen verbinding']);
 mislukt.openGesprek('a');await mislukt.komtAan('a');assert.deepEqual(mislukt.stand(),['a','a',false],'lukte het verwijderen niet, dan opent het weer gewoon');
 const ander=paneel();ander.openGesprek('b');await ander.verwijder('a');await ander.komtAan('b');assert.deepEqual(ander.stand(),['b','b',false]);
 const elders=paneel();elders.openGesprek('a');await elders.komtAan('a','leeg');assert.deepEqual([elders.gemeld,elders.stand()],[['Dit gesprek bestaat niet meer.'],['nu','nu',true]],'op een ander toestel verwijderd');
});
test('laadt een gesprek niet, dan staat dat er enkel als de klant er nog op wacht',async()=>{
 const wacht=paneel();wacht.openGesprek('a');await wacht.komtAan('a','faal');assert.deepEqual([wacht.gemeld,wacht.stand()],[['geen verbinding'],['nu','nu',true]]);
 const terug=paneel();terug.openGesprek('a');terug.toonPaneel(false);await terug.komtAan('a','faal');assert.deepEqual([terug.gemeld,terug.stand()],[[],['nu','nu',false]]);
});
