import test from 'node:test';
import assert from 'node:assert/strict';
import {basisVanItem,basisVanProduct,itemMet,nieuwItem,rondWaarde,leesHoeveel,binnenGrenzen,portiesUitNaam,rijMetItem,startGram,basisVanMaaltijd,itemsMet,VOEDING_VELDEN} from '../assets/features/client/voeding-portie-model.js';

const banaan={name:'Banaan',grams:120,kcal:105,eiwit:1.3,vet:0.4,kh:27,vezels:3.1,source:'mdk',confidence:'high',edited:false,sourceId:null};

test('een ander gewicht vertrekt altijd van de waarden van voor het typen',()=>{
 const basis=basisVanItem(banaan);
 // Wie 150 typt, komt langs 1 en 15. Elke tussenstap rekent van de waarden van 120 g, niet van de vorige stap.
 const onderweg=[1,15,150].map(gram=>itemMet(basis,gram));
 assert.deepEqual({kcal:onderweg[2].kcal,eiwit:onderweg[2].eiwit,vet:onderweg[2].vet,kh:onderweg[2].kh,vezels:onderweg[2].vezels},{kcal:131,eiwit:1.6,vet:0.5,kh:33.8,vezels:3.9});
 // Terug naar het oude gewicht geeft exact de oude waarden, niet een afgeronde benadering.
 assert.deepEqual(itemMet(basis,120),banaan);
});
test('kleine waarden vallen onderweg nooit op nul, ook niet na bewaren en opnieuw wijzigen',()=>{
 const klein={...banaan,name:'Peper',grams:5,kcal:3,eiwit:0.1,vet:0.03,kh:0.6,vezels:0.2};
 const min=itemMet(basisVanItem(klein),1);
 for(const veld of VOEDING_VELDEN)assert.ok(min[veld]>0,`${veld} werd ${min[veld]}`);
 // Bewaard bij 1 g, dag ververst, daarna naar 100 g: de waarden komen terug in de juiste grootte.
 const groot=itemMet(basisVanItem(min),100);
 assert.ok(Math.abs(groot.kcal-60)<=1,`kcal ${groot.kcal}`);
 assert.ok(Math.abs(groot.vet-0.6)<=0.1,`vet ${groot.vet}`);
 // Wat er niet in zit, blijft nul.
 assert.equal(itemMet(basisVanItem({...banaan,vet:0}),500).vet,0);
});
test('afronden: vanaf 10 zoals overal in de app, daaronder blijft er meer over',()=>{
 assert.equal(rondWaarde(131.25),131);assert.equal(rondWaarde(33.75,'kh'),33.8);assert.equal(rondWaarde(4.44),4.4);assert.equal(rondWaarde(0.0333,'vet'),0.033);
 assert.equal(rondWaarde(0.00001,'vet'),0.001);assert.equal(rondWaarde(0),0);assert.equal(rondWaarde(-3),0);assert.equal(rondWaarde(NaN),0);
});
test('de rest van het item blijft staan en het krijgt het merkteken aangepast',()=>{
 const merk={...banaan,source:'off',confidence:'medium',sourceId:'5400141187205'},uit=itemMet(basisVanItem(merk),60);
 assert.deepEqual({source:uit.source,confidence:uit.confidence,sourceId:uit.sourceId,name:uit.name,grams:uit.grams,edited:uit.edited},{source:'off',confidence:'medium',sourceId:'5400141187205',name:'Banaan',grams:60,edited:true});
 assert.equal(merk.grams,120,'het oude item verandert niet');
});
test('iets zonder gewicht telt in porties, met het aantal in de naam zoals bij Mijn maaltijden',()=>{
 const wrap={name:'Kip wrap (Medium)',kcal:520,eiwit:42,vet:14,kh:50,vezels:6,source:'kookboek',confidence:'high',edited:false,sourceId:'x:m'};
 const basis=basisVanItem(wrap);assert.equal(basis.soort,'portie');assert.equal(basis.hoeveel,1);
 const anderhalf=itemMet(basis,1.5);
 assert.equal(anderhalf.name,'Kip wrap (Medium) × 1,5');assert.equal(anderhalf.kcal,780);assert.equal('grams' in anderhalf,false);
 // Opnieuw openen leest het aantal uit de naam en rekent terug naar één portie.
 const opnieuw=basisVanItem(anderhalf);assert.equal(opnieuw.hoeveel,1.5);assert.equal(opnieuw.naam,'Kip wrap (Medium)');
 const een=itemMet(opnieuw,1);assert.equal(een.name,'Kip wrap (Medium)');assert.equal(een.kcal,520);assert.equal(een.eiwit,42);
 assert.deepEqual(portiesUitNaam('Melk 3 × dag'),{naam:'Melk 3 × dag',porties:1});
});
test('iets nieuws uit de lijst rekent met de exacte waarden per 100 gram',()=>{
 const rijst={name:'Witte rijst, gekookt',portie:{display:'180g',grams:180,unit:'g'},macros:{kcal:234,eiwit:4.9,vet:0.5,kh:50.4,vezels:0.7}};
 const basis=basisVanProduct(rijst);assert.equal(basis.start,180);
 assert.deepEqual(nieuwItem(basis,180),{name:'Witte rijst, gekookt',grams:180,kcal:234,eiwit:4.9,vet:0.5,kh:50.4,vezels:0.7,source:'mdk',confidence:'high',edited:false,sourceId:null});
 const half=nieuwItem(basis,90);assert.equal(half.kcal,117);assert.equal(half.edited,true);
 const merk=basisVanProduct({name:'Proteïnereep',source:'off',code:'123',portie:{grams:55},per100:{kcal:380,eiwit:30,vet:12,kh:35}});
 assert.deepEqual(nieuwItem(merk,55),{name:'Proteïnereep',grams:55,kcal:209,eiwit:16.5,vet:6.6,kh:19.3,vezels:0,source:'off',confidence:'medium',edited:false,sourceId:'123'});
});
test('getypte hoeveelheden: een komma mag, onzin verandert niets, en er zijn grenzen',()=>{
 assert.equal(leesHoeveel('62,5'),62.5);assert.equal(leesHoeveel(' 150 '),150);
 for(const fout of ['','0','abc','1.2.3','-5',null])assert.equal(leesHoeveel(fout),null);
 const gram=basisVanItem(banaan),porties=basisVanItem({name:'Recept',kcal:500});
 assert.equal(binnenGrenzen(gram,9999),2000);assert.equal(binnenGrenzen(gram,0.2),1);assert.equal(binnenGrenzen(porties,0.1),0.5);assert.equal(binnenGrenzen(porties,99),20);
});
test('de rij met één gewijzigd item laat de rest staan, en overschrijft niets wat intussen veranderde',()=>{
 const data={maaltijd:'ontbijt',name:'Ontbijt',photoPath:'pad',asset_id:'a',items:[banaan,{...banaan,name:'Yoghurt'}]},nieuw=itemMet(basisVanItem(banaan),60);
 const uit=rijMetItem(data,0,banaan,nieuw);
 assert.equal(uit.items[0].grams,60);assert.equal(uit.items[1].name,'Yoghurt');assert.equal(uit.photoPath,'pad');assert.equal(uit.name,'Ontbijt');assert.equal(data.items[0].grams,120);
 assert.equal(rijMetItem(data,1,banaan,nieuw),null);assert.equal(rijMetItem({items:[]},0,banaan,nieuw),null);assert.equal(rijMetItem(null,0,banaan,nieuw),null);
});
test('een product begint met de portie van vorige keer, anders met de gewone portie in halve maten',()=>{
 const kip={name:'Kipfilet',portie:{grams:150}},stuk={nl:'stuk',nl_meer:'stuks',en:'piece',en_meer:'pieces',g:130},lepel={...stuk,nl:'eetlepel',g:25};
 assert.equal(startGram(kip,{vorige:{grams:185},maat:stuk}),185);
 assert.equal(startGram(kip,{maat:stuk}),130);assert.equal(startGram(kip,{maat:lepel}),150);
 // Wie liever in gram leest, of een product zonder maat: de portie uit de lijst zelf.
 assert.equal(startGram(kip,{maat:stuk,inGram:true}),150);assert.equal(startGram(kip),150);assert.equal(startGram({name:'x'}),100);
 // Nooit minder dan een halve maat, en een vorige keer zonder gewicht telt niet.
 assert.equal(startGram({portie:{grams:10}},{maat:stuk}),65);assert.equal(startGram(kip,{vorige:{kcal:300}}),150);
 assert.equal(startGram(kip,{vorige:{grams:9000}}),2000);
});
test('een maaltijd met meer producten telt in porties en elk product schaalt mee',()=>{
 const wrap={name:'Kip wrap (Medium)',kcal:520,eiwit:42,vet:14,kh:50,vezels:0,source:'kookboek'},basis=basisVanMaaltijd('Lunch',[banaan,wrap]);
 assert.equal(basis.hoeveel,1);assert.equal(basis.waarden.kcal,625);
 const [halveBanaan,halveWrap]=itemsMet(basis,0.5);
 assert.equal(halveBanaan.grams,60);assert.equal(halveBanaan.source,'mdk');assert.equal(halveWrap.name,'Kip wrap (Medium) × 0,5');assert.equal(halveWrap.kcal,260);
 assert.deepEqual(itemsMet(basis,1),[banaan,{...wrap,vezels:0}]);
});
