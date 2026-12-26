import test from 'node:test';
import assert from 'node:assert/strict';
import {maakTerugzetBalk,TERUGZET_MS,KORT_MS} from '../assets/features/client/terugzet-balk.js';

// Een document met net genoeg om de balk te tekenen, en een klok die de test zelf vooruitzet.
function maakDoc(){
 const doc={activeElement:null,createElement:soort=>maakEl(soort)};
 function maakEl(soort){
  const luister={},el={soort,ownerDocument:doc,parentNode:null,kinderen:[],className:'',textContent:'',disabled:false,
   append(...nieuw){for(const kind of nieuw){kind.parentNode?.kinderen.splice(kind.parentNode.kinderen.indexOf(kind),1);kind.parentNode=el;el.kinderen.push(kind);}},
   remove(){if(!el.parentNode)return;el.parentNode.kinderen.splice(el.parentNode.kinderen.indexOf(el),1);el.parentNode=null;},
   addEventListener:(naam,doe)=>{(luister[naam]||=[]).push(doe);},
   vuur:(naam,gegevens={})=>{for(const doe of luister[naam]||[])doe({type:naam,...gegevens});}};
  return el;
 }
 return {doc,maakEl};
}
function opstelling(){
 const {doc,maakEl}=maakDoc(),pagina=maakEl('div'),blad=maakEl('div');
 let nu=0,volgnummer=0,vak=pagina;const klokken=new Map();
 const balk=maakTerugzetBalk({plaats:()=>vak,nu:()=>nu,stop:klok=>klokken.delete(klok),straks:(werk,ms)=>{klokken.set(++volgnummer,{om:nu+ms,werk});return volgnummer;}});
 const vooruit=ms=>{const tot=nu+ms;for(;;){const eerst=[...klokken].filter(([,k])=>k.om<=tot).sort((a,b)=>a[1].om-b[1].om)[0];if(!eerst)break;nu=eerst[1].om;klokken.delete(eerst[0]);eerst[1].werk();}nu=tot;};
 return {doc,pagina,blad,balk,vooruit,zetVak:nieuw=>{vak=nieuw;},tekst:waar=>waar.kinderen.map(el=>el.kinderen.map(kind=>kind.textContent).join(' | ')),knop:waar=>waar.kinderen[0]?.kinderen[1]};
}

test('de balk staat zes seconden en gaat dan weg; een korte bevestiging blijft minder lang',()=>{
 const o=opstelling();
 o.balk.toon({tekst:'Toegevoegd',knop:{label:'Zet terug',doe(){}}});
 assert.deepEqual(o.tekst(o.pagina),['Toegevoegd | Zet terug']);
 o.vooruit(TERUGZET_MS-1);assert.equal(o.balk.actief,true);
 o.vooruit(1);assert.equal(o.balk.actief,false);assert.equal(o.pagina.kinderen.length,0);
 assert.equal(TERUGZET_MS,6000);
 o.balk.toon({tekst:'Teruggezet.'});assert.equal(o.knop(o.pagina),undefined);
 o.vooruit(KORT_MS);assert.equal(o.balk.actief,false);
});
test('er is er hoogstens één: een nieuwe tik vervangt de vorige en krijgt zijn volle tijd',()=>{
 const o=opstelling();
 o.balk.toon({tekst:'Banaan verwijderd',knop:{label:'Zet terug',doe(){}}});o.vooruit(5000);
 o.balk.toon({tekst:'Skyr verwijderd',knop:{label:'Zet terug',doe(){}}});
 assert.deepEqual(o.tekst(o.pagina),['Skyr verwijderd | Zet terug']);
 o.vooruit(5999);assert.equal(o.balk.actief,true);o.vooruit(1);assert.equal(o.balk.actief,false);
});
test('zolang het terugzetten loopt, blijft de balk staan en doet een tweede tik niets',()=>{
 const o=opstelling();let keer=0;
 o.balk.toon({tekst:'Toegevoegd',knop:{label:'Zet terug',doe:()=>{keer++;}}});
 o.knop(o.pagina).vuur('click');o.knop(o.pagina).vuur('click');
 assert.equal(keer,1);
 // Ook wie intussen de focus verplaatst, laat de klok niet opnieuw lopen.
 o.pagina.kinderen[0].vuur('focusout');o.vooruit(60000);assert.equal(o.balk.actief,true);
 o.balk.toon({tekst:'Teruggezet.'});assert.deepEqual(o.tekst(o.pagina),['Teruggezet.']);
});
test('wie met het toetsenbord op de knop staat, krijgt de tijd',()=>{
 const o=opstelling();
 o.balk.toon({tekst:'Toegevoegd',knop:{label:'Zet terug',doe(){}}});
 o.vooruit(5500);o.pagina.kinderen[0].vuur('focusin');o.vooruit(30000);assert.equal(o.balk.actief,true);
 o.pagina.kinderen[0].vuur('focusout');o.vooruit(1999);assert.equal(o.balk.actief,true);o.vooruit(1);assert.equal(o.balk.actief,false);
});
test('doe() hoort of de knop de focus had, zodat de pagina die daarna een plaats geeft',()=>{
 const o=opstelling(),gehoord=[];
 for(const metFocus of [true,false]){
  o.balk.toon({tekst:'Toegevoegd',knop:{label:'Zet terug',doe:waarde=>gehoord.push(waarde)}});
  o.doc.activeElement=metFocus?o.knop(o.pagina):null;o.knop(o.pagina).vuur('click');
 }
 assert.deepEqual(gehoord,[true,false]);
});
test('gaat er een venster open of dicht, dan verhuist de balk mee met de tijd die hij nog had',()=>{
 const o=opstelling();
 o.zetVak(o.blad);o.balk.toon({tekst:'Toegevoegd',knop:{label:'Zet terug',doe(){}}});o.vooruit(4000);
 o.zetVak(o.pagina);o.balk.verplaats();
 assert.equal(o.blad.kinderen.length,0);assert.deepEqual(o.tekst(o.pagina),['Toegevoegd | Zet terug']);
 o.vooruit(1999);assert.equal(o.balk.actief,true);o.vooruit(1);assert.equal(o.balk.actief,false);
 // Een venster zonder plaats voor de balk: dan verdwijnt hij, in plaats van onbereikbaar achter het venster te staan.
 o.balk.toon({tekst:'Toegevoegd',knop:{label:'Zet terug',doe(){}}});o.zetVak(null);o.balk.verplaats();
 assert.equal(o.balk.actief,false);
 // Een bericht dat nergens kan staan (een fout terwijl er een ander venster openligt), wacht tot het wel kan. Enkel het
 // laatste telt, en het komt maar één keer.
 assert.equal(o.balk.toon({tekst:'x'}),false);assert.equal(o.balk.toon({tekst:'Toevoegen lukt niet'}),false);assert.equal(o.balk.actief,false);
 o.vooruit(60000);o.zetVak(o.pagina);o.balk.verplaats();assert.deepEqual(o.tekst(o.pagina),['Toevoegen lukt niet']);
 o.vooruit(KORT_MS);assert.equal(o.balk.actief,false);o.balk.verplaats();assert.equal(o.balk.actief,false);
 o.zetVak(null);o.balk.toon({tekst:'x'});o.balk.weg();o.zetVak(o.pagina);o.balk.verplaats();assert.equal(o.balk.actief,false);
});
