import test from 'node:test';
import assert from 'node:assert/strict';
import {klaarOmTeBewaren,leesEtenVaak,gisterenVanToestel,vaakVanToestel,vorigeKeer,productUitItem,delenVanTitel,maakVaakBron,VAAK_HOOGSTENS} from '../assets/features/client/eten-vaak-model.js';

const item=(name,grams,kcal,rest={})=>({name,grams,kcal,eiwit:1,vet:1,kh:1,vezels:0,source:'mdk',confidence:'high',edited:false,sourceId:null,...rest});
const rij=(maaltijd,...items)=>({id:Math.random().toString(16),data:{maaltijd,items}});

test('opnieuw bewaren: zelfde inhoud op de gekozen dag, zonder de foto en zonder wie ze toen logde',()=>{
 const toen={datum:'2026-12-21',maaltijd:'diner',name:'Pasta',items:[item('Pasta',200,300)],photoPath:'u/x.jpg',asset_id:'a1',photoUrl:'https://x',remember:true,logged_by:'coach',flags:['x']};
 const nu=klaarOmTeBewaren(toen,{dag:'2026-12-22',maaltijd:'lunch'});
 assert.deepEqual(nu,{datum:'2026-12-22',maaltijd:'lunch',items:toen.items,photoUrl:null,remember:false,name:'Pasta'});
 nu.items[0].grams=1;assert.equal(toen.items[0].grams,200,'het origineel verandert niet mee');
 assert.equal('name' in klaarOmTeBewaren({items:[item('Appel',100,50)]},{dag:'2026-12-22',maaltijd:'snack'}),false);
});
test('het antwoord van de server wordt nagekeken; wat niet klopt valt weg',()=>{
 const goed=leesEtenVaak({gisteren:{datum:'2026-12-21',titel:'Volkoren brood, kipfilet',kcal:1,rijen:[{items:[item('Volkoren brood',120,280),item('Kipfilet',60,88)]},{items:[]},null]},vaak:[{naam:'Skyr',onder:'200 g, 120 kcal',kcal:120,data:{items:[item('Skyr',200,120)]}},{naam:'Kapot'},null]});
 assert.equal(goed.gisteren.kcal,368,'de som komt van de inhoud zelf');assert.equal(goed.gisteren.rijen.length,1);assert.equal(goed.gisteren.datum,'2026-12-21');
 assert.deepEqual(goed.vaak.map(v=>[v.naam,v.onder,v.kcal]),[['Skyr','200 g, 120 kcal',120]]);
 for(const leeg of [null,undefined,{},{gisteren:null,vaak:null},{gisteren:{rijen:[]},vaak:'x'}])assert.deepEqual(leesEtenVaak(leeg),{gisteren:null,vaak:[]});
 assert.equal(leesEtenVaak({vaak:Array.from({length:20},(_,i)=>({naam:`P${i}`,data:{items:[item(`P${i}`,100,100)]}}))}).vaak.length,VAAK_HOOGSTENS);
});

const dagen=[
 {datum:'2026-12-22',rijen:[rij('ontbijt',item('Banaan',120,105))]},
 {datum:'2026-12-21',rijen:[rij('lunch',item('Volkoren brood',120,280),item('Kipfilet',60,88)),rij('ontbijt',item('Skyr',150,90))]},
 {datum:'2026-12-20',rijen:[rij('lunch',item('Volkoren brood',60,140)),rij('lunch',item('Tomaat',100,18))]},
 {datum:'2026-12-19',rijen:[rij('lunch',item('Tomaat',50,9)),rij('lunch',item('volkoren brood',90,210))]},
];
test('zonder antwoord van de server komt gisteren uit de dagen op het toestel',()=>{
 const g=gisterenVanToestel(dagen,'2026-12-21','lunch');
 assert.equal(g.kcal,368);assert.equal(g.rijen.length,1);assert.equal(gisterenVanToestel(dagen,'2026-12-21','diner'),null);assert.equal(gisterenVanToestel([],'2026-12-21','lunch'),null);
});
test('vaak bij je lunch: het vaakst eerst, met de portie van de laatste keer',()=>{
 const v=vaakVanToestel(dagen,'lunch');
 assert.deepEqual(v.map(x=>[x.data.items[0].name,x.data.items[0].grams,x.kcal,x.andere]),[['Volkoren brood',120,280,false],['Tomaat',100,18,false],['Kipfilet',60,88,false]]);
 assert.equal(vaakVanToestel(dagen,'lunch',1).length,1);assert.deepEqual(vaakVanToestel([],'lunch'),[]);
});
test('met minder dan drie producten bij deze maaltijd komen er van de andere maaltijden bij, zoals op de server',()=>{
 const ontbijt=vaakVanToestel(dagen,'ontbijt');
 assert.deepEqual(ontbijt.slice(0,2).map(x=>[x.data.items[0].name,x.andere]),[['Banaan',false],['Skyr',false]]);
 assert.deepEqual(ontbijt.slice(2).map(x=>[x.data.items[0].name,x.andere]),[['Volkoren brood',true],['Tomaat',true],['Kipfilet',true]]);
 // Nog nooit iets bij het diner: dan staat er alleen wat de klant elders at.
 assert.ok(vaakVanToestel(dagen,'diner').every(x=>x.andere===true));
 assert.equal(leesEtenVaak({vaak:[{naam:'Skyr',data:{items:[item('Skyr',200,120)]},andere_maaltijd:true},{naam:'Kip',data:{items:[item('Kip',100,110)]}}]}).vaak.map(x=>x.andere).join(),'true,false');
});
test('de titel van "Zelfde als gisteren": de eigen naam van de maaltijd in haar geheel, anders de producten',()=>{
 const brood=item('Volkoren brood',120,280),kip=item('Kipfilet',60,88);
 assert.deepEqual(delenVanTitel([{name:'Mijn vaste lunch',items:[brood,kip]}]),[{naam:'Mijn vaste lunch',heel:true}]);
 assert.deepEqual(delenVanTitel([{items:[brood]},{items:[kip]}]),[{naam:'Volkoren brood',bron:'mdk'},{naam:'Kipfilet',bron:'mdk'}]);
 // De app geeft een maaltijd zonder naam de namen van haar producten: dat is geen eigen naam.
 assert.deepEqual(delenVanTitel([{name:'Volkoren brood, Kipfilet',items:[brood,kip]},{name:'Kipfilet',items:[kip]}]).map(x=>x.heel),[undefined,undefined,undefined]);
 assert.deepEqual(delenVanTitel(null),[]);
});
test('de portie van vorige keer: het nieuwste eerst, het juiste product, ook uit het antwoord van de server',()=>{
 assert.equal(vorigeKeer({name:'Volkoren brood'},{dagen}).grams,120);
 assert.equal(vorigeKeer({name:'Banaan'},{dagen}).grams,120);
 assert.equal(vorigeKeer({name:'Peer'},{dagen}),null);
 assert.equal(vorigeKeer({name:'Peer'},{dagen,vaak:[{data:{items:[item('Peer',150,80)]}}]}).grams,150);
 // Een merkproduct telt op zijn code, niet op zijn naam; een eigen product met dezelfde naam is iets anders.
 const merk=[{datum:'2026-12-22',rijen:[rij('lunch',item('Banaan',30,40,{source:'off',sourceId:'55'}))]}];
 assert.equal(vorigeKeer({name:'Banaan'},{dagen:merk}),null);assert.equal(vorigeKeer({name:'Bananenreep',source:'off',code:'55'},{dagen:merk}).grams,30);
 const recept=[{datum:'2026-12-22',rijen:[rij('diner',{name:'Kip wrap (Large)',kcal:700,source:'kookboek',sourceId:'abc:large'})]}];
 assert.equal(vorigeKeer({name:'Kip wrap',source:'kookboek',recept:{id:'abc'}},{dagen:recept}).name,'Kip wrap (Large)');assert.equal(vorigeKeer({name:'Kip wrap',source:'kookboek',recept:{id:'zzz'}},{dagen:recept}),null);
});
test('een gelogd item wordt een product voor het portieblad; zonder gewicht niet',()=>{
 const p=productUitItem(item('Volkoren brood',120,280));
 assert.equal(p.portie.grams,120);assert.ok(Math.abs(p.per100.kcal-233.33)<0.01);assert.equal(p.source,'mdk');
 assert.equal(productUitItem({name:'Kip wrap (Medium)',kcal:520}),null);
});

// Een bron met een server die de test zelf laat antwoorden en een klok die ze zelf laat aflopen.
function bronOpstelling({toestel={gisteren:null,vaak:[]}}={}){
 const vragen=[],klokken=[];
 const bron=maakVaakBron({haal:(dag,maaltijd)=>new Promise((klaar,mis)=>vragen.push({dag,maaltijd,klaar,mis})),vanToestel:()=>toestel,straks:werk=>klokken.push(werk)});
 return {bron,vragen,tijdOm:()=>klokken.splice(0).forEach(werk=>werk()),rust:()=>new Promise(r=>setImmediate(r))};
}
const vanServer={gisteren:null,vaak:[{naam:'Banaan',onder:'',kcal:105,data:{items:[item('Banaan',120,105)]}}]};
const opToestel={gisteren:null,vaak:[{naam:'Skyr',onder:'',kcal:120,data:{items:[item('Skyr',200,120)]}}]};
const namen=stand=>stand.vaak.map(een=>een.data.items[0].name);

test('het blad toont wat de server geeft, en onthoudt dat voor de volgende keer',async()=>{
 const {bron,vragen,rust}=bronOpstelling({toestel:opToestel}),eerst=bron.lees('2026-12-22','lunch');
 await rust();assert.deepEqual([vragen[0].dag,vragen[0].maaltijd],['2026-12-22','lunch']);
 vragen[0].klaar(vanServer);assert.deepEqual(namen(await eerst),['Banaan']);
 // Opnieuw openen: meteen dezelfde lijst, en intussen een verse vraag voor de keer erna.
 assert.deepEqual(namen(await bron.lees('2026-12-22','lunch')),['Banaan']);await rust();assert.equal(vragen.length,2);
 assert.deepEqual(namen({vaak:bron.vaak('2026-12-22','lunch')}),['Banaan']);
 bron.vergeet('2026-12-21');assert.equal(bron.vaak('2026-12-22','lunch').length,1,'een andere dag vergeten raakt deze niet');
 bron.vergeet('2026-12-22');assert.deepEqual(bron.vaak('2026-12-22','lunch'),[]);
});
test('antwoordt de server traag of niet, dan staan de dagen van het toestel er',async()=>{
 const traag=bronOpstelling({toestel:opToestel}),later=[],lees=traag.bron.lees('2026-12-22','lunch',stand=>later.push(stand));
 await traag.rust();traag.tijdOm();assert.deepEqual(namen(await lees),['Skyr']);
 // Het late antwoord vervangt niets waar de klant al op kan tikken; het is voor de volgende keer.
 traag.vragen[0].klaar(vanServer);await traag.rust();assert.deepEqual(later,[]);assert.deepEqual(namen({vaak:traag.bron.vaak('2026-12-22','lunch')}),['Banaan']);
 const kapot=bronOpstelling({toestel:opToestel}),mis=kapot.bron.lees('2026-12-22','lunch');
 await kapot.rust();kapot.vragen[0].mis(new Error('weg'));assert.deepEqual(namen(await mis),['Skyr']);
});
test('staat er op het toestel enkel iets van andere maaltijden, dan wacht het blad wat langer op de server',async()=>{
 const andere={gisteren:null,vaak:[{...opToestel.vaak[0],andere:true}]};
 const op=bronOpstelling({toestel:andere}),lees=op.bron.lees('2026-12-22','diner');
 await op.rust();op.tijdOm();await op.rust();op.vragen[0].klaar(vanServer);assert.deepEqual(namen(await lees),['Banaan']);
 // Blijft de server ook dan stil, dan staat de aanvulling er toch.
 const stil=bronOpstelling({toestel:andere}),wacht=stil.bron.lees('2026-12-22','diner');
 await stil.rust();stil.tijdOm();await stil.rust();stil.tijdOm();assert.deepEqual(namen(await wacht),['Skyr']);
});
test('stond er nog niets, dan komt het late antwoord er wel bij',async()=>{
 const {bron,vragen,tijdOm,rust}=bronOpstelling(),later=[],lees=bron.lees('2026-12-22','lunch',stand=>later.push(stand));
 await rust();tijdOm();assert.deepEqual(namen(await lees),[]);
 vragen[0].klaar(vanServer);await rust();assert.deepEqual(later.map(namen),[['Banaan']]);
});
test('leest de klant voortaan in gram, dan vergeet de bron alles: de teksten van de server volgen die keuze',async()=>{
 const {bron,vragen,rust}=bronOpstelling(),een=bron.lees('2026-12-22','lunch'),twee=bron.lees('2026-12-21','diner');
 await rust();vragen.forEach(vraag=>vraag.klaar(vanServer));await een;await twee;
 bron.vergeet();assert.deepEqual([bron.vaak('2026-12-22','lunch'),bron.vaak('2026-12-21','diner')],[[],[]]);
});
test('alvast vragen gebeurt één keer, en het blad wacht op diezelfde vraag',async()=>{
 const {bron,vragen,rust}=bronOpstelling();
 bron.haalAlvast('2026-12-22','lunch');bron.haalAlvast('2026-12-22','lunch');await rust();
 const lees=bron.lees('2026-12-22','lunch');await rust();assert.equal(vragen.length,1);
 vragen[0].klaar(vanServer);assert.deepEqual(namen(await lees),['Banaan']);
});
