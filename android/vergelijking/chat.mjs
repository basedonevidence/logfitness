// Laat de regels van Jouw MDK'tje in de web-app verzonnen gesprekken verwerken; de test ChatVergelijking legt er de
// uitkomst van de Android-app naast. Opnieuw maken na een wijziging in de web-app: node android/vergelijking/chat.mjs
import {writeFileSync} from 'node:fs';
import {knipGesprek,gesprekTitel,restTekst,welkomBericht,schoonBericht} from '../../assets/features/client/vraag-model.js';
import {doelenOngewijzigd,doelenInvoer} from '../../assets/features/client/mdktje-voorstel.js';
import {validateKompasTargets} from '../../assets/features/client/kompas-targets-model.js';
import {beschikbareWorkouts,sorteerOpNaam} from '../../assets/features/client/mdktje-actie.js';
import {schaalItem,mealTextPayload,schattingText} from '../../assets/features/client/meal-review-model.js';
let zaad=777;const r=()=>(zaad=(zaad*1103515245+12345)%2147483648)/2147483648,een=a=>a[Math.floor(r()*a.length)],heel=(a,b)=>a+Math.floor(r()*(b-a+1));
const stil=f=>{try{return f();}catch(e){return 'fout '+e.message;}};
const doelen=()=>({soort:'doelen',reden:'Omdat',stand:een(['open','toegepast','geweigerd','verouderd']),waarden:{target_kcal:een([2100,2000,2100.5])},basis:{target_kcal:een([2200,2300]),target_eiwit_g:150,target_kh_g:null,target_vet_g:null,target_vezels_g:null},regels:[{label:'Energie',van:een([2200,null,150.5]),naar:2100,eenheid:'kcal'},{label:'Eiwit',van:150,naar:160.5,eenheid:'g'}]});
const schema=()=>({soort:'schema',reden:'',stand:een(['open','toegepast']),programma:{},programma_id:'p',basis_id:4,schema:'Sterker',workout:'A',regels:[{oefening:'Squat',van:'3 × 8',naar:'4 × 6'},{oefening:'Bench',van:'3 × 8',naar:'3 × 8',vervangen_door:'Push-up'}]});
const actie=()=>een([
 {soort:'voeding',tekst:een(['','2 boterhammen met kaas']),stand:een(['open','gesloten'])},{soort:'voeding',tekst:'',foto:true,stand:'open'},
 {soort:'voeding',tekst:'x',stand:'gelogd',resultaat:{naam:'Brood',maaltijd:'lunch',kcal:412.4,eiwit:20.5}},
 {soort:'training',stand:een(['kies','bezig','gesloten'])},{soort:'training',stand:'bezig',programId:'p',workoutId:'w',datum:'2026-12-16'},{soort:'training',stand:'klaar',programId:'p',workoutId:'w',datum:'2026-12-16',resultaat:{naam:'Full Body A',sets:9,volume:4632}},
]);
const gesprekken=Array.from({length:60},()=>Array.from({length:heel(1,18)},(_,i)=>{
 if(i%2===0)return {role:'user',content:een(['Hoeveel eiwit heb ik nodig?','Log dit','x'.repeat(1180),'  Een   vraag\nmet regels  ','Wat is een goede manier om elke dag genoeg groenten te eten als ik weinig tijd heb?']),...(r()<.25?{foto:een([true,{soort:'voeding',beschrijving:'Een bord [met] kip   en rijst'},{soort:'lichaam',beschrijving:'b'.repeat(700)}])}:{})};
 const m={role:'assistant',content:een(['Antwoord.','y'.repeat(5990)])};
 if(r()<.3)m.voorstellen=[r()<.5?doelen():schema()];if(r()<.3)m.acties=[actie()];return m;
}));
const uit={};
uit.gesprekken=gesprekken.map(g=>({in:g,uit:knipGesprek(g),titel:gesprekTitel(g)}));
uit.rest=[null,9,6,5,2,1,0,-1].map(n=>({n,tekst:restTekst(n)}));
uit.welkom=['Sam','  Jan Peter ',''].flatMap(n=>[true,false].map(v=>({n,v,tekst:welkomBericht(n,{voorstellen:v})})));
uit.schoon=['a\r\nb','a  \n\n\n\nb\u0007','  x  '].map(t=>({t,uit:schoonBericht(t)}));
uit.doelen=Array.from({length:60},()=>{const v=doelen();v.waarden=een([{target_kcal:2100},{target_kcal:2100.5},{target_eiwit_g:160.55,target_vet_g:70},{target_kcal:null},{target_kcal:99999}]);
 const nu=een([{target_kcal:2200,target_eiwit_g:150,onderhoud_kcal:2500,authored_by:'coach'},{target_kcal:'2300',target_eiwit:150},{target_kcal:2200,target_eiwit_g:'',target_eiwit:150,target_vet:60},{}]);
 return {v,nu,gelijk:doelenOngewijzigd(v,nu),nieuw:stil(()=>validateKompasTargets(doelenInvoer(v,nu),nu))};});
const programma=(id,p,status,n)=>({id,data:{program_id:p,program_name:'Schema '+p,status,workouts:Array.from({length:n},(_,i)=>({workout_id:p+i,workout_name:een(['Full Body A','Bovenlichaam','Beendag','Pull é']),exercises:r()<.15?[]:[{exercise_id:'ex_001'}]}))}});
uit.workouts=Array.from({length:40},()=>{const rijen=Array.from({length:heel(0,6)},(_,i)=>programma(100-i,een(['p','q','s']),een(['actief','Actief','pauze','concept','vorig']),heel(0,3))),naam=een([null,'','beendag','full body','PULL E','iets anders']);
 return {rijen,naam,uit:sorteerOpNaam(beschikbareWorkouts(rijen),naam).map(w=>`${w.programId}|${w.workoutId}|${w.naam}`)};});
uit.items=Array.from({length:60},()=>{const item={name:een(['Kwark',' Brood ','']),grams:een([100,33,150.5]),kcal:een([61,333.3]),eiwit:10.4,vet:0.2,kh:een([4,12.35]),vezels:0},veld=een(['grams','kcal']),waarde=een([50,175,200.5]),na={...schaalItem(item,veld,waarde),edited:true};
 return {item,veld,waarde,na,schatting:schattingText({items:[na,item]}),rij:stil(()=>mealTextPayload({datum:'2026-12-16',maaltijd:'lunch',name:een(['','Mijn lunch']),items:[na,{...item,name:'Extra'}],remember:r()<.5,confidence:'medium'}))};});
writeFileSync(new URL('../app/src/test/resources/chat.json',import.meta.url),JSON.stringify(uit));
console.log(Object.entries(uit).map(([k,v])=>k+' '+v.length).join(', '));
