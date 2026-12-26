import test from 'node:test';
import assert from 'node:assert/strict';
import {gebruikTaal} from '../assets/ui/taal.js';
import {leesMaten,gewoneMaat,portieMaat,gramVoor,halvenVan,volgendeHalve,volgendGewicht,aantalTekst,maatTekst,maatMeervoud,portieTekst,portiesTekst,gramTekst,naamZonderMaat,kopVanNaam} from '../assets/features/client/voeding-maten.js';

const stuk={nl:'stuk',nl_meer:'stuks',en:'piece',en_meer:'pieces',g:120};
const snede={nl:'sneetje',nl_meer:'sneetjes',en:'slice',en_meer:'slices',g:30};
const inEngels=async werk=>{await gebruikTaal('en');try{return await werk();}finally{await gebruikTaal('nl');}};

test('het bestand met maten wordt nagekeken: wat niet klopt valt weg, de rest blijft',()=>{
 const maten=leesMaten({versie:1,producten:{
  'Banaan':[{nl:'stuk',nl_meer:'stuks',en:'piece',en_meer:'pieces',g:120}],
  'Brood':[{nl:'',g:30},{nl:'sneetje',g:'30'},{nl:'plak',g:0},{nl:'bus',g:99999}],
  'Leeg':[],'Geen lijst':'stuk','Alleen fout':[{g:12}],
 }});
 assert.deepEqual([...maten.keys()],['Banaan','Brood']);
 assert.deepEqual(gewoneMaat(maten,'Banaan'),stuk);
 assert.deepEqual(gewoneMaat(maten,'Brood'),{nl:'sneetje',nl_meer:'sneetje',en:'sneetje',en_meer:'sneetje',g:30});
 assert.equal(gewoneMaat(maten,'Onbekend'),null);
});
test('geen of een onbruikbaar bestand geeft geen maten, en dan blijft alles in gram',()=>{
 for(const fout of [null,undefined,'',[],{},{producten:null},{producten:[]}])assert.equal(leesMaten(fout).size,0);
 assert.equal(gewoneMaat(undefined,'Banaan'),null);
 assert.equal(portieTekst(120,{maat:gewoneMaat(null,'Banaan')}),'120 g');
});
test('een tik op plus of min gaat een halve maat verder, nooit onder een half',()=>{
 const reeks=[];let aantal=0.5;for(let i=0;i<4;i++){reeks.push(aantal);aantal=volgendeHalve(aantal,1);}
 assert.deepEqual(reeks,[0.5,1,1.5,2]);
 assert.equal(volgendeHalve(1.5,-1),1);assert.equal(volgendeHalve(1,-1),0.5);assert.equal(volgendeHalve(0.5,-1),0.5);
 // Een getypt gewicht zit tussen twee halven: de eerste tik gaat naar de dichtstbijzijnde halve in die richting.
 assert.equal(volgendeHalve(1.2,1),1.5);assert.equal(volgendeHalve(1.2,-1),1);
});
test('een tik in gram: kleine porties per 1, gewone per 5, grote per 10, naar een rond getal',()=>{
 assert.equal(volgendGewicht(5,1),6);assert.equal(volgendGewicht(19,1),20);assert.equal(volgendGewicht(20,1),25);
 assert.equal(volgendGewicht(20,-1),19);assert.equal(volgendGewicht(83,1),85);assert.equal(volgendGewicht(83,-1),80);
 assert.equal(volgendGewicht(100,-1),95);assert.equal(volgendGewicht(100,1),110);assert.equal(volgendGewicht(155,1),160);assert.equal(volgendGewicht(155,-1),150);
 assert.equal(volgendGewicht(1,-1),1);assert.equal(volgendGewicht(0.4,-1),1);assert.equal(volgendGewicht(2000,1),2000);assert.equal(volgendGewicht(12.5,1),13);
});
test('½ stuk, 1 stuk, 1½ stuk, 2 stuks',async()=>{
 assert.deepEqual([0.5,1,1.5,2,2.5,10].map(aantal=>maatTekst(aantal,stuk)),['½ stuk','1 stuk','1½ stuk','2 stuks','2½ stuks','10 stuks']);
 assert.equal(aantalTekst(1.25),'1,3');assert.equal(portiesTekst(1.5),'1½ portie');assert.equal(portiesTekst(2),'2 porties');
 await inEngels(()=>{
  assert.deepEqual([0.5,1,1.5,2].map(aantal=>maatTekst(aantal,snede)),['½ slice','1 slice','1½ slices','2 slices']);
  assert.equal(aantalTekst(1.25),'1.3');assert.equal(maatMeervoud(snede),'slices');assert.equal(portieTekst(null),'1 portion');
 });
 assert.equal(maatMeervoud(snede),'sneetjes');
});
test('een gewicht leest als maat wanneer het op een halve uitkomt, anders in gram',()=>{
 assert.equal(portieTekst(120,{maat:snede}),'4 sneetjes');
 assert.equal(portieTekst(15,{maat:snede}),'½ sneetje');
 // Afgeronde grammen (4 sneetjes van 32,5 g werd 130 g, 3 stuks van 33,3 g werd 100 g) lezen nog als de maat.
 assert.equal(portieTekst(100,{maat:{...stuk,g:33.3}}),'3 stuks');
 // Een echt ander gewicht verdwijnt niet achter een maat, ook niet als het er dicht bij ligt.
 assert.equal(portieTekst(137,{maat:snede}),'137 g');assert.equal(portieTekst(136,{maat:snede}),'136 g');
 assert.equal(portieTekst(1.4,{maat:{...stuk,g:2}}),'1,4 g');
 assert.equal(portieTekst(200,{maat:null}),'200 g');
 assert.equal(portieTekst(250,{maat:null,eenheid:'ml'}),'250 ml');
 assert.equal(portieTekst(120,{maat:snede,inGram:true}),'120 g');
 // Zonder gewicht (een recept): geen gram verzinnen.
 for(const niets of [null,undefined,0,''])assert.equal(portieTekst(niets,{maat:snede}),'1 portie');
 assert.equal(halvenVan(120,null),null);assert.equal(gramTekst(62.5),'62,5 g');
});
test('van een maat naar gram blijft het gewicht op één decimaal',()=>{
 assert.equal(gramVoor(1.5,stuk),180);assert.equal(gramVoor(0.5,{...stuk,g:33.3}),16.7);
 // Een merkproduct draagt zelf zijn portie.
 assert.equal(maatTekst(2,portieMaat(12.5)),'2 porties');assert.equal(portieMaat(0),null);assert.equal(portieMaat('x'),null);
});
test('de maat in de naam valt weg, een toevoeging over het product zelf blijft staan',()=>{
 assert.equal(naamZonderMaat('Volkoren brood (sneetje)',snede),'Volkoren brood');
 assert.equal(naamZonderMaat('Kipfilet gerookt (vleeswaren, plak)',{...stuk,nl:'plakje',nl_meer:'plakjes',en:'slice'}),'Kipfilet gerookt (vleeswaren, plak)');
 assert.equal(naamZonderMaat('Kipfilet gerookt (vleeswaren, plak)',{...stuk,nl:'plak',nl_meer:'plakken',en:'slice'}),'Kipfilet gerookt');
 assert.equal(naamZonderMaat('Ei gekookt (1)',stuk),'Ei gekookt');
 assert.equal(naamZonderMaat('Friet (portie)',null),'Friet');
 assert.equal(naamZonderMaat('Kipfilet (gebakken)',stuk),'Kipfilet (gebakken)');
 assert.equal(naamZonderMaat('Kip wrap (Medium)',null),'Kip wrap (Medium)');
 assert.equal(naamZonderMaat('(sneetje)',snede),'(sneetje)');
 assert.equal(kopVanNaam('Witte rijst, gekookt'),'Witte rijst');assert.equal(kopVanNaam('Kipfilet (gebakken)'),'Kipfilet');assert.equal(kopVanNaam('(los)'),'(los)');
});
