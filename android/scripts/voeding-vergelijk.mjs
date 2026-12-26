// Rekent met de echte modules van de web-app, voor de vergelijking in VoedingTest (Android). Draaien vanuit android/:
//   node scripts/voeding-vergelijk.mjs > /tmp/voeding.json
//   MDK_VOEDING=/tmp/voeding.json ./gradlew :app:testDebugUnitTest --tests '*VoedingTest*'
// Zoekvragen, porties en dagen met verzonnen rijen; vast zaad, dus elke keer dezelfde uitkomst.
import {readFileSync} from 'node:fs';
import {bereidVoor,zoekVoeding} from '../../assets/features/client/food-search.js';
import {dagOverzicht,per100Van,portieVan} from '../../assets/services/voeding-rekenen.js';

const lijst=JSON.parse(readFileSync(new URL('../../data/voedingsmiddelen.json',import.meta.url),'utf8')).items;
const db=bereidVoor(lijst);
let zaad=20261216;
const kans=()=>{zaad=(zaad*1103515245+12345)%2147483648;return zaad/2147483648;};
const kies=l=>l[Math.floor(kans()*l.length)];

const vragen=['kip','kipfilet','rijst','rijst nat','rijst droog','pasta gekookt','pasta droog','havermout','havervlokken','banaan','appel','ei','eieren',
 'brood','volkoren brood','kaas','ham','skyr','kwark','griekse yoghurt','melk','halfvolle melk','zalm','tonijn','krielaardappelen','aardappel','friet',
 'broccoli','spinazie','tomaat','olijfolie','boter','pindakaas','noten','amandelen','chocolade','bier','wijn','cola','koffie','whey','proteine','quinoa',
 'couscous gekookt','bulgur','wrap','pizza','hamburger','lasagne','spaghetti bolognese','soep','muesli','granola','cornflakes','honing','jam','avocado',
 'ïjs','crème fraîche','pâté','  kip   wrap ','KIPFILET','gehakt','rundsgehakt','varkenshaas','kalkoen','garnalen','mosselen','zoete aardappel',
 'linzen','kikkererwten','tofu','tempeh','hummus','frietjes','croissant','pistolet','sandwich','boterham','beschuit','rijstwafel','popcorn','chips'];
// En woorden uit de lijst zelf, ook een stuk van een woord.
for(let i=0;i<60;i++){const naam=kies(lijst).name.split(/[ ,()]+/).filter(Boolean);const w=kies(naam);vragen.push(kans()<0.3?w.slice(0,Math.max(2,w.length-2)):w);}
const zoek={};
for(const q of vragen)zoek[q]=zoekVoeding(db,q,12).map(it=>it.name);

const porties=[];
for(let i=0;i<300;i++){const item=kies(lijst);const gram=kans()<0.1?kies([0,-5,0.4,2500,'12,5',null]):Math.round(kans()*600*10)/10;porties.push({index:lijst.indexOf(item),gram,uit:portieVan(per100Van(item),gram)});}

const getalOfTekst=()=>{const n=Math.round(kans()*4000)/10;const r=kans();return r<0.1?String(n).replace('.',','):r<0.15?null:r<0.18?'':r<0.2?'x':n;};
const dagen=[];
for(let i=0;i<120;i++){
 const rijen=[];
 for(let r=Math.floor(kans()*6);r>0;r--){
  const items=[];for(let n=1+Math.floor(kans()*4);n>0;n--)items.push({name:'item',kcal:getalOfTekst(),eiwit:getalOfTekst(),kh:getalOfTekst(),vet:getalOfTekst(),vezels:kans()<0.3?undefined:getalOfTekst()});
  rijen.push({data:{maaltijd:kies(['ontbijt','lunch','diner','snack','',null,'brunch']),items}});
 }
 const doelenData=kans()<0.15?null:{target_kcal:kies([2200,'1850',0,null,1999.5]),target_eiwit_g:kies([160,null,'120,5']),target_kh:kies([220,null]),target_vet_g:kies([70,0]),target_vezels_g:kies([30,null])};
 dagen.push({rijen,doelenData,uit:dagOverzicht(rijen,doelenData)});
}
process.stdout.write(JSON.stringify({zoek,porties,dagen}));
