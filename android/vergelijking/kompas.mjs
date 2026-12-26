// Laat de schemabouwer van de web-app (schema-model.js en program-domain.js) verzonnen schema's openen, wijzigen en klaarzetten
// om te bewaren; KompasRegelsTest legt er de uitkomst van de Android-app naast. Opnieuw maken na een wijziging in de web-app:
// node android/vergelijking/kompas.mjs (WEB=<pad naar een werkmap met assets/> neemt een andere versie).
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
const thuis=process.env.WEB?pathToFileURL(process.env.WEB.replace(/\/?$/,'/')):new URL('../../',import.meta.url);
const {openSchema,schemaKlaar,schemaFoutPlaats,voorschrift,leesVak,toonVak,verwissel}=await import(new URL('assets/features/coach/schema-model.js',thuis));
const {prescribeExercise,moveItem}=await import(new URL('assets/features/coach/program-domain.js',thuis));
let zaad=1717;const r=()=>(zaad=(zaad*1103515245+12345)%2147483648)/2147483648,een=a=>a[Math.floor(r()*a.length)],heel=(a,b)=>a+Math.floor(r()*(b-a+1)),kans=(k,o)=>r()<k?o:{};
const oefenlijst=[{id:'ex_001',name_nl:'Back Squat',spiergroep:'benen',equipment:'barbell'},{id:'ex_005',name_nl:'Opdrukken',spiergroep:'borst',equipment:'bodyweight'},{id:'wg_9',name_nl:'Loopband',spiergroep:'',equipment:'machine',cardio:true}];
let teller=0;
const oefening=()=>({exercise_id:een(['ex_001','ex_005','custom:abc']),exercise_name:een(['Back Squat','Opdrukken ','Eigen roei']),sets:een([3,'3',4,1]),reps_target:een(['8–12','10',10,'6-8','30s','20 min','5 tot 5','45 sec','AMRAP']),
 ...kans(.8,{weight_target_kg:een([85,62.5,'85','62.5',null,0])}),...kans(.7,{rpe_target:een([8,'8',7.5,null])}),...kans(.7,{rest_seconds:een([90,'90',null,0,...(r()<.05?['90 sec',4000]:[])])}),...kans(.7,{notes:een(['Rustig zakken.','',null,' met spaties '])}),
 ...kans(.4,{spiergroep:'benen',equipment:'barbell'}),...kans(.3,{tempo:'3-1-1'}),...kans(.2,{superset:{groep:'A',plaats:1}}),...kans(.2,{video:null})});
const training=()=>({workout_id:'w'+(teller++),workout_name:een(['Full Body A','Bovenlichaam','Dag 1 ']),...kans(.6,{workout_focus:een(['Benen en rug','',null])}),...kans(.7,{duration_min:een([55,'55',null])}),...kans(.7,{rpe_range:een(['7–9','8','',null])}),...kans(.3,{day:'maandag'}),exercises:Array.from({length:heel(r()<.05?0:1,4)},oefening)});
const schema=()=>({program_id:'p'+(teller++),program_name:een(['Mijn schema','Winter ','Kracht 2026']),status:r()<.03?'raar':een(['actief','pauze','concept','afgerond','vorig']),source:'kompas',...kans(.6,{description:een(['','Drie dagen.',null])}),
 ...kans(.5,{start_date:een(['2026-12-01','',...(r()<.1?['2026-02-31']:[])])}),...kans(.5,{end_date:een(['','2027-02-01',null,...(r()<.1?['2026-01-01']:[])])}),...kans(.4,{weeks_total:een([8,'8',null])}),...kans(.4,{workouts_per_week:een([3,'3',null])}),
 ...kans(.4,{intake:{goal:'',experience:'gemiddeld',days_per_week:3,equipment:['gym'],limitations:'',notes:''}}),...kans(.3,{request_id:'r1',proposal:'ai'}),...kans(.2,{coach:{naam:'x',lijst:[1,null,'a']}}),workouts:Array.from({length:heel(r()<.03?0:1,3)},training)});
const GETYPT={
 sets:['3','5','',' 4 ','0','31','3,5','drie'],reps_target:['8 tot 12','8-12','10','30 sec','20 min','','x'.repeat(41),'5 à 8','12 reps',' 6–8 '],weight_target_kg:['62,5','85 kg','85KG','62.5','','0','1501','zwaar','85'],rpe_target:['8','7,5','','11','0','hoog'],notes:['Rustig zakken.','','  Let op je rug '],
 workout_name:['Full Body B','','  ','y'.repeat(121)],workout_focus:['Rug','',' Benen en rug '],program_name:['Zomer','','z'.repeat(121),'Mijn schema'],exercise_name:['Eigen roei','','  Roeien '],
};
const oefenvelden=['sets','reps_target','weight_target_kg','rpe_target','notes','exercise_name'];
function stap(klad){
 const wi=klad.workouts.length?heel(0,klad.workouts.length-1):-1,w=klad.workouts[wi],xi=w?.exercises.length?heel(0,w.exercises.length-1):-1,soort=een(['oefening','oefening','oefening','oefening','training','schema','weg','schuif','kies','verwissel']);
 if(soort==='schema'){const tekst=een(GETYPT.program_name);klad.program_name=leesVak('program_name',tekst);return {soort,veld:'program_name',tekst};}
 if(!w)return null;
 if(soort==='training'){const veld=een(['workout_name','workout_focus']),tekst=een(GETYPT[veld]);w[veld]=leesVak(veld,tekst);return {soort,wi,veld,tekst};}
 const item=heel(0,oefenlijst.length-1);
 if(soort==='kies'){w.exercises.push(prescribeExercise(oefenlijst[item]));return {soort,wi,item};}
 if(xi<0)return null;
 const x=w.exercises[xi];
 if(soort==='oefening'){const veld=een(oefenvelden),tekst=een(GETYPT[veld]);x[veld]=leesVak(veld,tekst);return {soort,wi,xi,veld,tekst};}
 if(soort==='weg'){w.exercises.splice(xi,1);return {soort,wi,xi};}
 if(soort==='schuif'){const naar=heel(0,w.exercises.length-1);w.exercises=moveItem(w.exercises,xi,naar);return {soort,wi,xi,naar};}
 w.exercises[xi]=verwissel(prescribeExercise(oefenlijst[item],x),x);return {soort,wi,xi,item};
}
const uit=Array.from({length:220},()=>{
 const geladen=schema(),klad=openSchema(geladen),stappen=Array.from({length:een([0,0,1,1,2,3,6])},()=>stap(klad)).filter(Boolean);
 let klaar=null;try{klaar=schemaKlaar(klad);}catch{}
 const alles=klad.workouts.flatMap(w=>w.exercises);
 return {geladen,stappen,klaar,plek:schemaFoutPlaats(klad),zinnen:alles.map(x=>voorschrift(x)),vakken:alles.map(x=>oefenvelden.map(veld=>toonVak(veld,x[veld])))};
});
writeFileSync(new URL('../app/src/test/resources/kompas.json',import.meta.url),JSON.stringify({oefenlijst,oefenvelden,uit}));
console.log(`${uit.length} schema's, ${uit.filter(u=>u.klaar).length} te bewaren, ${uit.filter(u=>u.plek).length} met iets dat nog ontbreekt, ${uit.filter(u=>!u.klaar&&!u.plek).length} kapot, ${uit.filter(u=>u.klaar&&!u.stappen.length&&JSON.stringify(u.klaar)===JSON.stringify(u.geladen)).length} ongewijzigd en letterlijk gelijk`);
