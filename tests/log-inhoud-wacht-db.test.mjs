// Inhoudswacht voor de vier logsoorten in de databank (22/12/2026).
// Draait alle migraties echt (tests/db/proefdb.mjs). Twee dingen worden bewezen:
//   1. wie rechtstreeks in de databank schrijft (langs /api/v2/log/save heen), kan geen onzin meer bewaren;
//   2. alles wat de serverregels (assets/services/log-regels.js) goedkeuren, keurt de databank ook goed. De
//      serverroute schrijft met de sessie van de gebruiker, dus een strengere databank zou de apps breken.
import test from 'node:test';
import assert from 'node:assert/strict';
import {maakDb,gebruiker,als} from './db/proefdb.mjs';
import {controleerLog} from '../assets/services/log-regels.js';
import {DAGBOEK_VELDEN} from '../assets/services/dagboek-vragen.js';
import {controleerDagboek,voegDagboekIn} from '../assets/services/dagboek-kaart.js';
import {GEZONDHEID_VELDEN,controleerGezondheid,voegGezondheidIn} from '../assets/services/gezondheid-regels.js';

const db=await maakDb();
const coach=await gebruiker(db,{voornaam:'Coach',rol:'coach'});
const klant=await gebruiker(db,{voornaam:'Klant',coach});

const schrijf=async(tabel,data,{wie=klant,voor=klant}={})=>{
 const r=await als(db,wie,`insert into public.${tabel}(user_id,log_date,request_id,data) values($1,'2026-12-20',gen_random_uuid(),$2) returning id`,[voor,JSON.stringify(data)]);
 return r.fout?{ok:false,fout:r.fout}:{ok:true};
};
// Veel registraties in één ronde: elke rij in haar eigen deeltransactie, met de rol en de claims van de klant, en altijd
// teruggedraaid. Een rij met een id wijzigt die dag, de andere komen erbij. Geeft per rij null, of de fout.
await db.exec(`create function public.proef_schrijf(rijen jsonb) returns jsonb language plpgsql as $$
declare rij jsonb; uit jsonb[]:='{}';
begin
 for rij in select value from jsonb_array_elements(rijen) with ordinality order by ordinality loop
  begin
   if rij ? 'id' then
    update public.daily_logs set data=rij->'data' where id=(rij->>'id')::bigint;
    if not found then raise exception 'NIETS_GESCHREVEN'; end if;
   else
    execute format('insert into public.%I(user_id,log_date,request_id,data) values($1,$2,gen_random_uuid(),$3)',rij->>'tabel') using auth.uid(),date '2026-12-20',rij->'data';
   end if;
   raise exception 'PROEF_GESCHREVEN';
  exception when others then uit:=uit||coalesce(to_jsonb(nullif(sqlerrm,'PROEF_GESCHREVEN')),'null'::jsonb);
  end;
 end loop;
 return to_jsonb(uit);
end $$`);
const schrijfAlles=async rijen=>{
 const r=await als(db,klant,'select public.proef_schrijf($1) as uit',[JSON.stringify(rijen)]);
 assert.equal(r.rijen?.[0]?.uit?.length,rijen.length,r.fout||'niet elke rij kreeg een antwoord');
 return r.rijen[0].uit;
};
const server=(tabel,data)=>{try{controleerLog(tabel,data,{logDate:'2026-12-20',vandaag:'2026-12-22'});return true;}catch{return false;}};

test('gewone registraties gaan door, ook voor de coach die voor zijn klant schrijft',async()=>{
 for(const [tabel,data] of [
  ['daily_logs',{gewicht:'76,5',energie:7,slaap:'7u30',notitie:'Goed geslapen'}],
  ['nutrition_logs',{maaltijd:'lunch',items:[{name:'Brood',grams:70,kcal:180,eiwit:7,kh:30,vet:2}]}],
  ['nutrition_logs',{maaltijd:'lunch',remember:false,items:[{name:'Brood',grams:70,vezels:''}]}],
  ['workout_logs',{workout_name:'Full body',sets:[{exercise_id:'squat',set_num:1,reps:8,weight_kg:100,rpe:8}]}],
  ['body_metrics',{type:'tanita',weight:78.4,fat_pct:18,muscle:58}],
 ]){
  assert.deepEqual(await schrijf(tabel,data),{ok:true},tabel);
  assert.deepEqual(await schrijf(tabel,data,{wie:coach}),{ok:true},`${tabel} door de coach`);
 }
});

test('rechtstreeks schrijven: onzin wordt geweigerd met check_violation, ook als wijziging van een goede rij',async()=>{
 const goed={};
 for(const [tabel,data] of Object.entries({daily_logs:{energie:7},nutrition_logs:{items:[]},workout_logs:{sets:[]},body_metrics:{weight:78}}))
  goed[tabel]=(await db.query(`insert into public.${tabel}(user_id,log_date,request_id,data) values($1,'2026-01-02',gen_random_uuid(),$2) returning id`,[klant,data])).rows[0].id;
 for(const [naam,tabel,data] of [
  ['stress 11','daily_logs',{stress:11}],
  ['gewicht 900 als tekst','daily_logs',{gewicht:'900'}],
  ['tekst van 2001 tekens','daily_logs',{notitie:'x'.repeat(2001)}],
  ['voeding zonder items','nutrition_logs',{maaltijd:'lunch'}],
  ['een miljoen kcal','nutrition_logs',{items:[{name:'x',kcal:1e6}]}],
  ['kcal als tekst','nutrition_logs',{items:[{name:'x',kcal:'100'}]}],
  ['negatief vet','nutrition_logs',{items:[{name:'x',vet:-1}]}],
  ['61 ingrediënten','nutrition_logs',{items:Array.from({length:61},()=>({name:'x'}))}],
  ['ingrediënt als tekst','nutrition_logs',{items:['brood']}],
  ['training zonder sets','workout_logs',{workout_name:'x'}],
  ['100.000 kg','workout_logs',{sets:[{reps:1,weight_kg:100000}]}],
  ['8,5 herhalingen','workout_logs',{sets:[{reps:8.5}]}],
  ['vetpercentage 90','body_metrics',{fat_pct:90}],
  ['taille van 900 cm','body_metrics',{waist_cm:900}],
  ['een lijst als check-in','daily_logs',[]],
  ['een lijst als meting','body_metrics',[]],
  ['te groot','daily_logs',{lijst:Array.from({length:150},()=>'y'.repeat(1500))}],
 ]){
  const r=await schrijf(tabel,data);
  assert.equal(r.ok,false,naam);
  assert.match(r.fout,/LOG_INHOUD/,naam);
  const wijziging=await als(db,klant,`update public.${tabel} set data=$2 where id=$1 returning id`,[goed[tabel],JSON.stringify(data)]);
  assert.match(wijziging.fout||'bewaard',/LOG_INHOUD/,`${naam}, als wijziging`);
 }
});

test('een oude rij van voor de regels blijft bewerkbaar voor wat niet verandert',async()=>{
 // Als eigenaar bewaard, zoals een import uit Loggen 1: de wacht kijkt niet naar wat al in de databank staat.
 const dag=(await db.query(`insert into public.daily_logs(user_id,log_date,data) values($1,'2026-01-01','{"stress":11,"stappen":"5000"}') returning id`,[klant])).rows[0].id;
 const voeding=(await db.query(`insert into public.nutrition_logs(user_id,log_date,request_id,data) values($1,'2026-01-01',gen_random_uuid(),'{"oud":true}') returning id`,[klant])).rows[0].id;
 // Zoals de koppeling met Apple Gezondheid: alleen de stappen veranderen.
 assert.equal((await als(db,klant,`update public.daily_logs set data=data||'{"stappen":"8123"}' where id=$1 returning id`,[dag])).rijen?.length,1);
 assert.match((await als(db,klant,`update public.daily_logs set data=data||'{"stress":12}' where id=$1 returning id`,[dag])).fout||'',/LOG_INHOUD/);
 assert.equal((await als(db,klant,`update public.nutrition_logs set data=data||'{"asset_id":null}' where id=$1 returning id`,[voeding])).rijen?.length,1);
 // Groter dan de grens: ook zo'n rij mag veranderen, zolang ze niet groeit.
 const groot=(await db.query(`insert into public.daily_logs(user_id,log_date,data) values($1,'2026-01-03',$2) returning id`,[klant,{energie:7,lijst:Array(150).fill('y'.repeat(1500))}])).rows[0].id;
 assert.equal((await als(db,klant,`update public.daily_logs set data=data||'{"energie":8}' where id=$1 returning id`,[groot])).rijen?.length,1);
});

test('de volste registratie van de server past in de databank, ook met elk antwoord en een toestel erbij',async()=>{
 // De databank telt meer tekens dan de server: er komt een spatie bij na elke komma en dubbele punt. Veel korte waarden
 // groeien het meest. De twee wegen die een dag aanvullen, kijken de grootte van het geheel niet na.
 const basis={daily_logs:{},body_metrics:{},nutrition_logs:{remember:false,items:[]},workout_logs:{sets:[]}},datum='2026-01-04';
 const vol=(tabel,n)=>({...basis[tabel],...Object.fromEntries(Array.from({length:n},(_,i)=>[`v${i}`,Array(300).fill(1)]))});
 const rijen=Object.keys(basis).map(tabel=>{let n=0;while(server(tabel,vol(tabel,n+1)))n++;return {tabel,data:vol(tabel,n)};});
 const dag=rijen[0].data;assert.ok(JSON.stringify(dag).length>60000,`${JSON.stringify(dag).length} tekens`);
 const id=(await db.query(`insert into public.daily_logs(user_id,log_date,data) values($1,$2,$3) returning id`,[klant,datum,dag])).rows[0].id;
 const mag=(veld,antwoord)=>{try{return !!controleerDagboek({[veld]:antwoord});}catch{return false;}};
 const langst=Object.fromEntries(DAGBOEK_VELDEN.map(veld=>[veld,['x'.repeat(2000),'100,55','100','10'].find(antwoord=>mag(veld,antwoord))]));
 // Eerst het toestel, dan de antwoorden: een toestel slaat over wat de klant al invulde.
 const waarden=controleerGezondheid({bron:'apple-gezondheid',dagen:[{log_date:datum,stappen:200000,slaap_min:1440,gewicht:76.44,rhr:58.6,hrv:61.2}]}).dagen[0].waarden;
 const metToestel=voegGezondheidIn(dag,waarden,{bron:'apple-gezondheid',op:'2026-01-04T08:00:00.000Z',datum}).data;
 rijen.push({id,data:metToestel},{id,data:voegDagboekIn(metToestel,controleerDagboek(langst),{datum}).data});
 assert.ok(JSON.stringify(rijen.at(-1).data).length>90000,`${JSON.stringify(rijen.at(-1).data).length} tekens, met alles erbij`);
 for(const [i,fout] of (await schrijfAlles(rijen)).entries())assert.equal(fout,null,`${rijen[i].tabel||'aangevulde dag'}: ${JSON.stringify(rijen[i].data).length} tekens`);
});

test('de databank is nooit strenger dan de server (vergelijking op 3000 registraties)',async()=>{
 // Vaste reeks, zodat een fout altijd terugkomt.
 let zaad=20261222;const kans=()=>((zaad=(zaad*1103515245+12345)%2147483648)/2147483648);const kies=l=>l[Math.floor(kans()*l.length)];
 const geldig=[0,1,5,7,10,20,20.5,60,100,250,300,400,1000,1440,'',null,'76,5','76.5',' 7 ','10','x'];
 const rand=[-1,0.5,10.0000001,19.99,250.4,400.0000000001,1500,5000,20000,20000.5,200000,1e9,'9999','abc',true,[],{}];
 const waarde=()=>kans()<0.7?kies(geldig):kies(rand);
 const obj=(sleutels,n)=>Object.fromEntries(Array.from({length:n},()=>[kies(sleutels),waarde()]));
 const daglog=['gewicht','stappen','slaapScore','water','hrv','rhr','toiletFreq','energie','stemming','stress','helderheid','spierherstel','notitie'];
 const meting=['weight','fat_pct','muscle','water_pct','visceral','bmr','metabolic_age','bone_mass','fat_free_mass_kg','biceps_mm','som_mm','waist_cm','type'];
 const item=['grams','kcal','eiwit','kh','vet','vezels','name'],set=['reps','weight_kg','rpe','set_num','duration_min','distance_km','exercise_id'];
 const rijen=[];
 for(let i=0;i<3000;i++){
  const tabel=kies(['daily_logs','nutrition_logs','workout_logs','body_metrics']);
  // remember:false: de bestaande trigger die een maaltijd onthoudt (private.remember_logged_meal, 10/9/2026) heeft
  // eigen, strengere regels voor de naam en lege waarden. Die staat hier niet ter discussie.
  const data=tabel==='nutrition_logs'?{maaltijd:'lunch',remember:false,items:Array.from({length:1+Math.floor(kans()*3)},()=>obj(item,3))}
   :tabel==='workout_logs'?{sets:Array.from({length:1+Math.floor(kans()*3)},()=>obj(set,3))}
   :obj(tabel==='daily_logs'?daglog:meting,3);
  rijen.push({tabel,data});
 }
 let goedgekeurd=0,tegengehouden=0;
 for(const [i,fout] of (await schrijfAlles(rijen)).entries()){
  const {tabel,data}=rijen[i];
  if(server(tabel,data)){goedgekeurd++;assert.equal(fout,null,`${tabel} ${JSON.stringify(data)}`);}
  else if(fout){tegengehouden++;assert.match(fout,/LOG_INHOUD/,`${tabel} ${JSON.stringify(data)}`);}
 }
 assert.ok(goedgekeurd>250,`${goedgekeurd} door de server goedgekeurd`);
 assert.ok(tegengehouden>1000,`${tegengehouden} ook door de databank tegengehouden`);
});

test('de uiterste waarden van de server komen ook door de databank',async()=>{
 // Opgezocht bij de server zelf, zonder zijn grenzen hier over te schrijven. Verruimt iemand daar een grens, dan
 // valt deze test tot de databank volgt: anders zou een klant een waarde invullen die de app goedkeurt en de
 // databank weigert.
 const verpak=(tabel,veld,waarde)=>tabel==='nutrition_logs'?{maaltijd:'lunch',remember:false,items:[{[veld]:waarde}]}:tabel==='workout_logs'?{sets:[{[veld]:waarde}]}:{[veld]:waarde};
 const velden={
  daily_logs:['gewicht','stappen','slaapScore','water','hrv','rhr','toiletFreq','energie','stemming','stress','helderheid','spierherstel'],
  body_metrics:['weight','fat_pct','muscle','water_pct','visceral','bmr','metabolic_age','bone_mass','waist_cm','fat_free_mass_kg','biceps_mm','triceps_mm','rug_mm','buik_mm','som_mm'],
  nutrition_logs:['grams','kcal','eiwit','kh','vet','vezels'],
  workout_logs:['reps','weight_kg','rpe','set_num','duration_min','distance_km'],
 };
 const rijen=[];
 for(const [tabel,lijst] of Object.entries(velden))for(const veld of lijst){
  const mag=n=>server(tabel,verpak(tabel,veld,n));
  const start=[0,1,5,10,20,30,300].find(mag),fijn=mag(start+0.5)?1000:1;
  const verst=kant=>{
   let goed=0,fout=1;
   while(mag(start+kant*fout/fijn)){goed=fout;fout*=2;}
   while(fout-goed>1){const midden=Math.floor((goed+fout)/2);if(mag(start+kant*midden/fijn))goed=midden;else fout=midden;}
   return start+kant*goed/fijn;
  };
  for(const n of [verst(-1),verst(1)]){
   rijen.push({tabel,data:verpak(tabel,veld,n)});
   if(tabel==='daily_logs')rijen.push({tabel,data:{[veld]:String(n).replace('.',',')}});
  }
 }
 for(const [i,fout] of (await schrijfAlles(rijen)).entries())assert.equal(fout,null,JSON.stringify(rijen[i]));
});

test('elke vorm die de server aanvaardt, aanvaardt de databank ook, en een log zonder lijst geen van beide',async()=>{
 const lang=n=>Array.from({length:n},()=>({name:'x'})),naam=n=>[{name:'n'.repeat(n)}];
 const lijsten={ontbreekt:undefined,'null':null,leeg:[],object:{},tekst:'x','null erin':[null],'tekst erin':['x'],'lege rij':[{}],'60':lang(60),'61':lang(61),'300':lang(300),'301':lang(301),'naam 300':naam(300),'naam 301':naam(301),'naam null':[{name:null}],'naam getal':[{name:5}]};
 const gevallen=[...Object.entries(lijsten).flatMap(([vorm,lijst])=>[['nutrition_logs',{remember:false,items:lijst}],['workout_logs',{sets:lijst}]].map(([tabel,data])=>({vorm,tabel,data}))),
  ...['daily_logs','body_metrics'].flatMap(tabel=>[{},{x:[1,[2]]},{x:{y:{z:1}}},{notities:'x'.repeat(2000)},{notities:'x'.repeat(2001)}].map((data,i)=>({vorm:`vrij veld ${i}`,tabel,data})))];
 const uit=await schrijfAlles(gevallen);let aanvaard=0;
 for(const [i,{vorm,tabel,data}] of gevallen.entries())if(server(tabel,data)){aanvaard++;assert.equal(uit[i],null,`${tabel}: ${vorm}`);}
 assert.ok(aanvaard>=19,`${aanvaard} vormen door de server aanvaard`);
 for(const [i,{vorm,tabel,data}] of gevallen.entries())if(['ontbreekt','null'].includes(vorm)){assert.equal(server(tabel,data),false);assert.match(uit[i]||'',/LOG_INHOUD/,`${tabel}: ${vorm}`);}
});

test('losse dagboekantwoorden en gegevens van een toestel komen altijd door, ook in een oude check-in',async()=>{
 // Deze twee wegen (lib/server/log-handler.mjs, acties `dagboek` en `gezondheid`) kijken enkel de nieuwe velden na en
 // voegen ze in wat er al staat. Staat daar een waarde van voor de regels, dan mag die het bewaren niet tegenhouden.
 const datum='2026-02-03',oud=[];
 for(const [i,data] of [{type:'daglog',stress:'11',slaapScore:896742,notitie:'x'.repeat(2500)},{type:'daglog',energie:7,gewicht:'76,5'}].entries())
  oud.push({data,id:(await db.query(`insert into public.daily_logs(user_id,log_date,data) values($1,$2,$3) returning id`,[klant,`2026-02-0${i+1}`,data])).rows[0].id});
 let zaad=20261226;const kans=()=>((zaad=(zaad*1103515245+12345)%2147483648)/2147483648);const kies=l=>l[Math.floor(kans()*l.length)];
 const antwoorden=[0,1,5,7,10,20,'7u30','76,5','76.5',' 8 ',250,400,8123,200000,'goed geslapen','ja',null,'','x'.repeat(2000)];
 const gemeten={stappen:[0,8123,200000],slaap_min:[0,452,1440],gewicht:[20,76.44,400],rhr:[20,58.6,250],hrv:[0,61.2,400]};
 assert.deepEqual(Object.keys(gemeten).sort(),Object.keys(GEZONDHEID_VELDEN).sort(),'elk veld dat een toestel mag sturen');
 const rijen=[];
 for(let i=0;i<1200;i++){
  const rij=kies([null,...oud]);let data;
  if(i%2){
   const velden=Object.fromEntries(Array.from({length:1+Math.floor(kans()*3)},()=>[kies(DAGBOEK_VELDEN),kies(antwoorden)]));
   try{data=voegDagboekIn(rij?.data,controleerDagboek(velden),{datum}).data;}catch{continue;}
  }else{
   const dag=Object.fromEntries(Object.entries(gemeten).filter(()=>kans()<0.5).map(([sleutel,waarden])=>[sleutel,kies(waarden)]));
   try{data=voegGezondheidIn(rij?.data,controleerGezondheid({bron:'apple-gezondheid',dagen:[{log_date:datum,...dag}]}).dagen[0].waarden,{bron:'apple-gezondheid',op:'2026-02-03T08:00:00.000Z',datum}).data;}catch{continue;}
  }
  if(data)rijen.push(rij?{id:rij.id,data}:{tabel:'daily_logs',data});
 }
 for(const [i,fout] of (await schrijfAlles(rijen)).entries())assert.equal(fout,null,JSON.stringify(rijen[i]).slice(0,300));
 const opOudeRij=rijen.filter(rij=>rij.id).length;
 assert.ok(rijen.length>300,`${rijen.length} geschreven`);assert.ok(opOudeRij>200,`${opOudeRij} in een oude check-in`);
});
