// Laat de regels van de web-app voor een schermafbeelding (mdktje-scherm.js) verzonnen voorstellen verwerken; de test
// ChatOvernameVergelijking legt er de uitkomst van de Android-app naast. Opnieuw maken na een wijziging in de web-app:
// node android/vergelijking/overname.mjs (SCHERM=<pad naar mdktje-scherm.js> neemt een andere versie).
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const {geldigeOvername,overnameRijen,overschrijft,staatAl}=await import(process.env.SCHERM?pathToFileURL(process.env.SCHERM):new URL('../../assets/features/client/mdktje-scherm.js',import.meta.url));
let zaad=4242;const r=()=>(zaad=(zaad*1103515245+12345)%2147483648)/2147483648,een=a=>a[Math.floor(r()*a.length)],heel=(a,b)=>a+Math.floor(r()*(b-a+1)),kans=(k,o)=>r()<k?o:{};
const stil=f=>{try{return f();}catch(e){return 'fout '+e.message;}};
const ids=['a','b','c','d'].map(x=>x.repeat(8)+'-1111-4111-8111-111111111111');
const oefenlijst=[{id:'ex_001',name_nl:'Back Squat',name_en:'Back Squat'},{id:'ex_005',name_nl:'Opdrukken',name_en:'Push-up'},{id:'ex_009',name_nl:'Halteropstoot schuin',name_en:'Incline Dumbbell Press'}];
const basis=deel=>({soort:'overname',deel,datum:een(['2026-12-21','2026-12-22','2026-12-22','2026-12-22','2026-12-22','2026-12-22','2026-12-22','','2026-02-31']),stand:een(['open','open','open','gesloten']),ids,...kans(.6,{app:een(['MyFitnessPal','Garmin'])}),...kans(.3,{overig:['actieve calorieën: 512 kcal']}),...kans(.2,{onleesbaar:'Het vet van de soep.'})});
const product=()=>({naam:r()<.03?'':een(['Banaan','Kwark, mager','Crème brûlée','Brood']),...kans(.6,{hoeveelheid:een(['150 g','2 stuks']),gram:een([150,33.5])}),...kans(.6,{maaltijd:een(['ontbijt','lunch','diner','snack'])}),kcal:een([105,220,99.5]),...kans(.6,{eiwit:een([1.3,20]),geschat:['eiwit']}),...kans(.4,{kh:27,vet:0.4,vezels:3})});
const actie=()=>een([
 ()=>({...basis('voeding'),items:Array.from({length:heel(1,5)},product),...kans(.5,{maaltijd:een(['ontbijt','snack'])})}),
 ()=>({...basis('dag'),waarden:{...kans(.6,{gewicht:een([72.4,81,350])}),...kans(.6,{stappen:een([8532,250000])}),...kans(.6,{slaap:een([450,61])}),...kans(.4,{slaapScore:82}),...kans(.4,{rhr:54}),...kans(.4,{hrv:48.5})}}),
 ()=>({...basis('meting'),waarden:{weight:een([72.4,81]),...kans(.7,{fat_pct:21.3}),...kans(.7,{muscle:34.5})}}),
 ()=>({...basis('training'),...kans(.7,{naam:een(['Beendag','Lopen'])}),...kans(.6,{duur:een([42,31.5])}),...kans(.3,{afstand:8.2}),oefeningen:Array.from({length:heel(0,3)},()=>({naam:een(['back  squat','Push Up','Incline dumbbell press','Kabel iets']),sets:Array.from({length:heel(1,4)},()=>({reps:heel(1,15),kg:een([null,60,82.5,0])}))}))}),
])();
const vorig=deel=>een([null,{type:'daglog',gewicht:'72.4',stappen:'8532',slaap:'7u30',notities:'Goed geslapen'},{weight:72.4,fat_pct:'22,1',muscle:'',waist_cm:80},{gewicht:'80,5',slaap:'8',rhr:54}]);
const logs=()=>Array.from({length:heel(0,3)},()=>een([{items:[{name:'banaan',kcal:105},{name:'Kwark mager',kcal:220}]},{items:[{name:'Creme Brulee',kcal:99.5}]},{workout_name:'beendag',duration_min:42,sets:[]},{workout_name:'Beendag',sets:[{},{},{}]},{workout_name:'Training',sets:[{}]}]));
const uit=Array.from({length:400},()=>{const a=actie(),bestaand=vorig(a.deel),data=logs(),geldig=geldigeOvername(a);
 return {a,bestaand,data,geldig,...(geldig?{rijen:stil(()=>overnameRijen(a,{gebruiker:'u1',bestaand,catalogus:oefenlijst})),anders:overschrijft(a,bestaand),al:staatAl(a,data)}:{})};});
writeFileSync(new URL('../app/src/test/resources/overname.json',import.meta.url),JSON.stringify({oefenlijst,uit}));
console.log(`${uit.length} voorstellen, ${uit.filter(u=>u.geldig).length} geldig, ${uit.filter(u=>typeof u.rijen==='string').length} met een melding, ${uit.filter(u=>u.al?.length).length} staan er al, ${uit.filter(u=>u.anders?.length).length} overschrijven iets`);
