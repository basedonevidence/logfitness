import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {localSettings} from '../../scripts/local-db.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {createLogApi} from '../../assets/services/log-api.js';
import {createServices} from '../../assets/services/core.js';
import {trainingStand,recordsVanTraining} from '../../assets/services/training-rekenen.js';
import {buildClientProgress} from '../../assets/features/coach/client-progress-model.js';
import {doelenStand} from '../../assets/services/doelen-rekenen.js';

// De schrijfweg voor logs van begin tot eind, tegen de echte lokale databank: de datalaag van de
// browser, een echte HTTP-aanvraag, de serverfunctie en de toegangsregels van de databank.
const settings=localSettings(),opties={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const maak=(sleutel,extra={})=>createClient(settings.url,sleutel,{...opties,...extra});
const admin=maak(settings.serverKey);
const check=r=>{if(r.error)throw Error(r.error.message||String(r.error.code));return r.data;};
const set=(extra={})=>({exercise_id:'squat',exercise_name:'Squat',set_num:1,reps:8,weight_kg:100,rpe:null,notes:'',...extra});

test('logs bewaren via de server: echte databank, echte aanvraag',{timeout:120000},async t=>{
 const run=randomUUID().slice(0,8),mensen={};let server;
 try{
  for(const [naam,rol] of [['alice','client'],['bob','client'],['coach','coach'],['vreemd','coach']]){
   const email=`log-${naam}-${run}@mdk.example.test`;
   const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true}})).user;
   mensen[naam]={user};
   check(await admin.from('profiles').update({role:rol}).eq('id',user.id));
   const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
   const db=maak(settings.publicKey);
   mensen[naam].token=check(await db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session.access_token;
  }
  check(await admin.from('profiles').update({coach_id:mensen.coach.user.id}).eq('id',mensen.alice.user.id));
  server=http.createServer(createLogHandler({userClientForToken:token=>maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${token}`}}})}));
  await new Promise(klaar=>server.listen(0,'127.0.0.1',klaar));
  const basis=`http://127.0.0.1:${server.address().port}/api/v2/log`;
  // De datalaag zoals de browser ze opstart, maar zonder databankverbinding: alles wat ze bewaart moet dus via de server.
  const geenDatabank={from(){throw new Error('de datalaag mag hier niet rechtstreeks schrijven');}};
  const datalaag=(naam,rol)=>createServices({client:geenDatabank,getSession:async()=>({user:mensen[naam].user,role:rol}),logApi:createLogApi({haalToken:async()=>mensen[naam].token,basis})});
  const alice=datalaag('alice','client'),bob=datalaag('bob','client'),vreemd=datalaag('vreemd','coach');
  const rijen=async tabel=>check(await admin.from(tabel).select('*').eq('user_id',mensen.alice.user.id).order('id'));

  await t.test('een daglog en een meting: één rij per dag, de tweede keer overschrijft',async()=>{
   const eerste=await alice.saveRecord('daily_logs',{user_id:mensen.alice.user.id,log_date:'2026-12-10',data:{type:'daglog',datum:'2026-12-10',gewicht:'76,5',stappen:'8500'}});
   const tweede=await alice.saveRecord('daily_logs',{user_id:mensen.alice.user.id,log_date:'2026-12-10',data:{type:'daglog',datum:'2026-12-10',gewicht:'76,2',stappen:'9100'}});
   assert.equal(tweede.id,eerste.id);
   const dag=await rijen('daily_logs');assert.equal(dag.length,1);assert.equal(dag[0].data.gewicht,'76,2');
   await alice.saveRecord('body_metrics',{log_date:'2026-12-09',data:{type:'tanita',datum:'2026-12-09',weight:76.4,fat_pct:18.1}});
   assert.equal((await rijen('body_metrics'))[0].data.weight,76.4);
  });
  await t.test('een workout: opnieuw proberen met dezelfde aanvraag maakt geen tweede rij; bijwerken gaat op id',async()=>{
   const aanvraag=randomUUID(),rij={log_date:'2026-12-10',request_id:aanvraag,data:{datum:'2026-12-10',workout_name:'Onderlichaam',sets:[set()]}};
   const eerste=await alice.saveRecord('workout_logs',rij),opnieuw=await alice.saveRecord('workout_logs',{...rij,data:{...rij.data,sets:[set({reps:20})]}});
   assert.equal(opnieuw.id,eerste.id);assert.equal(opnieuw.data.sets[0].reps,8,'de eerst bewaarde versie blijft');
   const bijgewerkt=await alice.saveRecord('workout_logs',{id:eerste.id,log_date:'2026-12-10',data:{...rij.data,sets:[set(),set({set_num:2,reps:6})]}});
   assert.equal(bijgewerkt.data.sets.length,2);assert.equal((await rijen('workout_logs')).length,1);
  });
  await t.test('een maaltijd: bewaren en verwijderen',async()=>{
   const maaltijd=await alice.saveRecord('nutrition_logs',{log_date:'2026-12-10',request_id:randomUUID(),data:{datum:'2026-12-10',maaltijd:'ontbijt',name:'Havermout',items:[{name:'Havermout',grams:60,kcal:220,eiwit:8,kh:36,vet:4}],remember:false}});
   assert.equal((await rijen('nutrition_logs')).length,1);
   assert.equal((await alice.deleteRecord('nutrition_logs',maaltijd.id)).id,maaltijd.id);
   assert.equal((await rijen('nutrition_logs')).length,0);
   await assert.rejects(()=>alice.deleteRecord('nutrition_logs',maaltijd.id),{code:'WRITE_UNCONFIRMED'});
  });
  await t.test('onzin komt niet in de databank, ook niet met een rechtstreekse aanvraag buiten de app om',async()=>{
   await assert.rejects(()=>alice.saveRecord('workout_logs',{log_date:'2026-12-10',request_id:randomUUID(),data:{sets:[set({weight_kg:100000})]}}),{code:'VALIDATION',message:'Set 1, gewicht: gebruik een getal tussen 0 en 1500.'});
   const rechtstreeks=await fetch(`${basis}/save`,{method:'POST',headers:{Authorization:`Bearer ${mensen.alice.token}`,'Content-Type':'application/json'},body:JSON.stringify({table:'daily_logs',row:{log_date:'2026-12-11',data:{slaapScore:896742}}})});
   assert.equal(rechtstreeks.status,400);
   assert.equal((await rijen('workout_logs')).length,1);assert.equal((await rijen('daily_logs')).length,1);
  });
  await t.test('niemand schrijft voor een ander: een klant niet, en een coach alleen voor zijn eigen klant',async()=>{
   const voorAlice={user_id:mensen.alice.user.id,log_date:'2026-12-12',data:{type:'daglog',gewicht:'70'}};
   // De datalaag van de browser weigert dit zelf al; de aanvraag hieronder gaat er dus bewust omheen.
   await assert.rejects(()=>bob.saveRecord('daily_logs',voorAlice),{code:'FORBIDDEN'});
   const omzeild=await fetch(`${basis}/save`,{method:'POST',headers:{Authorization:`Bearer ${mensen.bob.token}`,'Content-Type':'application/json'},body:JSON.stringify({table:'daily_logs',row:voorAlice})});
   assert.equal(omzeild.status,403);
   await assert.rejects(()=>vreemd.saveRecord('daily_logs',voorAlice),{code:'42501'});
   assert.equal((await fetch(`${basis}/save`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({table:'daily_logs',row:voorAlice})})).status,401);
   assert.equal((await rijen('daily_logs')).length,1);
  });
  await t.test('voeding-dag: de server rekent de dag uit; een ander dan de klant of haar coach krijgt een lege dag',async()=>{
   const eten=(name,macro)=>({name,grams:100,vezels:0,...macro});
   await alice.saveRecord('nutrition_logs',{log_date:'2026-12-05',request_id:randomUUID(),data:{datum:'2026-12-05',maaltijd:'ontbijt',items:[eten('Havermout',{kcal:220,eiwit:8,kh:36,vet:4,vezels:6})]}});
   await alice.saveRecord('nutrition_logs',{log_date:'2026-12-05',request_id:randomUUID(),data:{datum:'2026-12-05',maaltijd:'diner',items:[eten('Kip',{kcal:330.4,eiwit:62.2,kh:0,vet:7.2}),eten('Rijst',{kcal:195,eiwit:4.1,kh:43,vet:0.4})]}});
   check(await admin.from('targets').insert({user_id:mensen.alice.user.id,valid_from:'2026-01-01',data:{target_kcal:2000,target_eiwit_g:150}}));
   const dagVoor=async(naam,extra='')=>{const r=await fetch(`${basis}/voeding-dag?datum=2026-12-05${extra}`,{headers:{Authorization:`Bearer ${mensen[naam].token}`}});return {status:r.status,...(await r.json())};};
   const eigen=await dagVoor('alice');
   assert.equal(eigen.status,200);
   assert.deepEqual(eigen.data.totaal,{kcal:745,eiwit:74.3,kh:79,vet:11.6,vezels:6});
   assert.deepEqual(eigen.data.stand.kcal,{gegeten:745,doel:2000,rest:1255,deel:745.4/2000,toon:'accent'});
   assert.deepEqual(eigen.data.stand.eiwit,{gegeten:74.3,doel:150,procent:50,toon:'accent'});
   assert.deepEqual(eigen.data.maaltijden.map(m=>[m.maaltijd,m.aantal,m.totaal.kcal]),[['ontbijt',1,220],['lunch',0,0],['diner',2,525],['snack',0,0]]);
   assert.equal(eigen.data.rijen.length,2);
   const alsCoach=await dagVoor('coach',`&user_id=${mensen.alice.user.id}`);
   assert.deepEqual(alsCoach.data.totaal,eigen.data.totaal);assert.equal(alsCoach.data.doelen.kcal,2000);
   for(const naam of ['bob','vreemd']){
    const ander=await dagVoor(naam,`&user_id=${mensen.alice.user.id}`);
    assert.equal(ander.status,200);assert.equal(ander.data.rijen.length,0);assert.equal(ander.data.totaal.kcal,0);assert.equal(ander.data.doelen.kcal,null);
   }
   assert.equal((await fetch(`${basis}/voeding-dag?datum=2026-12-05`)).status,401);
  });
  await t.test('training-stand en training: de server rekent met de hele historiek; een ander dan de klant of haar coach krijgt niets',async()=>{
   const log=(datum,sets)=>alice.saveRecord('workout_logs',{log_date:datum,request_id:randomUUID(),data:{datum,workout_name:'Benen',sets}});
   const voor=await rijen('workout_logs');
   await log('2026-11-20',[set({reps:8,weight_kg:100}),set({set_num:2,reps:8,weight_kg:100})]);
   const laatste=await log('2026-12-04',[set({reps:6,weight_kg:110}),set({set_num:2,reps:8,weight_kg:105}),set({set_num:3,reps:8,weight_kg:105})]);
   const alles=await rijen('workout_logs');
   assert.equal(alles.length,voor.length+2);
   const haal=async(naam,pad)=>{const r=await fetch(`${basis}/${pad}`,{headers:{Authorization:`Bearer ${mensen[naam].token}`}});return {status:r.status,...(await r.json())};};
   const eigen=await haal('alice','training-stand?vandaag=2026-12-10');
   assert.equal(eigen.status,200);
   // Gelijk aan wat de web-app zelf rekent uit dezelfde rijen.
   const {user_id,...gerekend}=eigen.data;
   assert.equal(user_id,mensen.alice.user.id);
   assert.deepEqual(gerekend,JSON.parse(JSON.stringify(trainingStand(alles,'2026-12-10'))));
   assert.equal(eigen.data.totaal.trainingen,alles.length);
   const squat=eigen.data.oefeningen.find(o=>o.sleutel==='squat');
   assert.equal(squat.ooit.gewicht.waarde,110);assert.equal(squat.ooit.volume.waarde,2340);
   const een=await haal('alice',`training?id=${laatste.id}`);
   assert.equal(een.status,200);assert.equal(een.data.volume,2340);assert.equal(een.data.sets,3);assert.equal(een.data.rij.id,laatste.id);
   assert.deepEqual(een.data.records,JSON.parse(JSON.stringify(recordsVanTraining(alles,alles.find(r=>r.id===laatste.id)))));
   assert.ok(een.data.records[0].regels.some(r=>r.soort==='gewicht'&&r.waarde===110));
   const alsCoach=await haal('coach',`training-stand?vandaag=2026-12-10&user_id=${mensen.alice.user.id}`);
   assert.deepEqual(alsCoach.data.totaal,eigen.data.totaal);
   assert.equal((await haal('coach',`training?id=${laatste.id}&user_id=${mensen.alice.user.id}`)).data.volume,2340);
   for(const naam of ['bob','vreemd']){
    const ander=await haal(naam,`training-stand?vandaag=2026-12-10&user_id=${mensen.alice.user.id}`);
    assert.equal(ander.status,200);assert.equal(ander.data.totaal.trainingen,0);assert.deepEqual(ander.data.oefeningen,[]);
    assert.equal((await haal(naam,`training?id=${laatste.id}&user_id=${mensen.alice.user.id}`)).status,404);
   }
   // De id van een ander zonder user_id: de server zoekt alleen in de eigen trainingen.
   assert.equal((await haal('bob',`training?id=${laatste.id}`)).status,404);
   assert.equal((await fetch(`${basis}/training-stand`)).status,401);
  });
  await t.test('voortgang: de server bouwt het model van het coachportaal uit de vijf bronnen; een vreemde krijgt een lege stand',async()=>{
   const wie=mensen.alice.user.id;
   check(await admin.from('body_metrics').upsert({user_id:wie,log_date:'2026-12-08',data:{weight:80.9,fat_pct:21}},{onConflict:'user_id,log_date'}));
   check(await admin.from('weekly_summaries').upsert({user_id:wie,week:'2026-W49',data:{gewicht:81}},{onConflict:'user_id,week'}));
   const lees=async tabel=>check(await admin.from(tabel).select('*').eq('user_id',wie).order('id'));
   const bronnen={daily:await lees('daily_logs'),weekly:await lees('weekly_summaries'),metrics:await lees('body_metrics'),workouts:await lees('workout_logs'),nutrition:await lees('nutrition_logs')};
   for(const [naam,lijst] of Object.entries(bronnen))assert.ok(lijst.length>0,naam);
   const haal=async(naam,vraag='')=>{const r=await fetch(`${basis}/voortgang?vandaag=2026-12-10${vraag}`,{headers:{Authorization:`Bearer ${mensen[naam].token}`}});return {status:r.status,...(await r.json())};};
   const eigen=await haal('alice');
   assert.equal(eigen.status,200);
   const {user_id,...gerekend}=eigen.data;
   assert.equal(user_id,wie);
   // Gelijk aan wat het coachportaal zelf rekent uit dezelfde rijen.
   assert.deepEqual(gerekend,JSON.parse(JSON.stringify(buildClientProgress(bronnen,{},'2026-12-10'))));
   assert.ok(gerekend.series.fatPct.some(punt=>punt.date==='2026-12-08'&&punt.value===21&&punt.source==='metrics'));
   assert.ok(gerekend.series.weight.some(punt=>punt.source==='weekly'&&punt.value===81));
   assert.ok(gerekend.strength.squat.topSet.length>=2);
   const alsCoach=await haal('coach',`&user_id=${wie}&metric=strength&range=all&exercise_id=squat`);
   assert.equal(alsCoach.status,200);
   assert.deepEqual(alsCoach.data.grafiek.series.map(reeks=>reeks.key),['topSet','e1rm']);
   assert.deepEqual(alsCoach.data.grafiek.series[0].points,gerekend.strength.squat.topSet);
   assert.deepEqual(alsCoach.data.stats,gerekend.stats);
   for(const naam of ['bob','vreemd']){
    const ander=await haal(naam,`&user_id=${wie}`);
    assert.equal(ander.status,200);assert.deepEqual(ander.data.exercises,[]);assert.deepEqual(ander.data.series.weight,[]);assert.deepEqual(ander.data.sessions,[]);
   }
   assert.equal((await fetch(`${basis}/voortgang`)).status,401);
  });
  await t.test('doelen: de server geeft de stand van de doelen; een Kompas-lid zet zijn doelen zelf, een klant in begeleiding niet',async()=>{
   const wie=mensen.alice.user.id;
   check(await admin.from('targets').insert({user_id:wie,valid_from:'2026-12-02',data:{target_kcal:2000,doel_gewicht_kg:70,doel_oefening:'Squat',doel_oefening_kg:130,doel_workouts_jaar:100,onderhoud_kcal:2400,fase:'cut',beginscherm:{hoofddoel:'oefening',klein:['workouts','voeding']}}}));
   check(await admin.from('programs').insert({user_id:wie,data:{program_id:'kracht',status:'actief',workouts_per_week:4,workouts:[]}}));
   const haal=async(naam,extra='')=>{const r=await fetch(`${basis}/doelen?vandaag=2026-12-10${extra}`,{headers:{Authorization:`Bearer ${mensen[naam].token}`}});return {status:r.status,...(await r.json())};};
   const eigen=await haal('alice');
   assert.equal(eigen.status,200);assert.equal(eigen.data.door,'coach');assert.equal(eigen.data.onderhoud_kcal,2400);assert.equal(eigen.data.geldig_vanaf,'2026-12-02');
   const lees=async(tabel,kolom='log_date')=>check(await admin.from(tabel).select('*').eq('user_id',wie).order(kolom));
   // Gelijk aan wat de web-app zelf rekent uit dezelfde rijen.
   assert.deepEqual(eigen.data.doelen,JSON.parse(JSON.stringify(doelenStand(check(await admin.from('targets').select('data').eq('user_id',wie).eq('valid_from','2026-12-02').single()).data,{metingen:await lees('body_metrics'),dagboek:await lees('daily_logs'),trainingen:await lees('workout_logs')},'2026-12-10'))));
   const per=Object.fromEntries(eigen.data.doelen.map(d=>[d.soort,d]));
   // De kaart op het beginscherm: wat de coach koos, met het aantal workouts uit het actieve programma.
   const kaart=eigen.data.beginscherm;
   assert.equal(kaart.hoofddoel.soort,'oefening');assert.equal(kaart.hoofddoel.huidig,110);assert.deepEqual(kaart.klein.map(d=>[d.soort,d.doel]),[['voeding',2000],['workouts',4]]);
   assert.equal(per.oefening.huidig,110);assert.equal(per.oefening.rest,20);assert.ok(per.workouts.huidig>=2);assert.ok(per.gewicht.huidig>0);
   assert.deepEqual((await haal('coach',`&user_id=${wie}`)).data.doelen,eigen.data.doelen);
   for(const naam of ['bob','vreemd']){const ander=await haal(naam,`&user_id=${wie}`);assert.equal(ander.status,200);assert.deepEqual(ander.data.doelen,[]);assert.equal(ander.data.door,null);}
   assert.equal((await fetch(`${basis}/doelen`)).status,401);
   // Zelf doelen zetten: in begeleiding weigert de databank; als Kompas-lid mag het, en wat van de coach is blijft staan.
   const eigenDatalaag=createServices({client:maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${mensen.alice.token}`}}}),getSession:async()=>({user:mensen.alice.user,role:'client'})});
   await assert.rejects(eigenDatalaag.saveKompasDoelen({doel_gewicht_kg:'68'}));
   check(await admin.from('kompas_access').upsert({user_id:wie,mode:'kompas',grant_status:'active',grant_source:'manual'}));
   const bewaard=await eigenDatalaag.saveKompasDoelen({doel_gewicht_kg:'68,5',doel_oefening:'Squat',doel_oefening_kg:'140',onderhoud_kcal:'2300'});
   assert.deepEqual({gewicht:bewaard.data.doel_gewicht_kg,oefening:bewaard.data.doel_oefening,kg:bewaard.data.doel_oefening_kg,workouts:bewaard.data.doel_workouts_jaar,onderhoud:bewaard.data.onderhoud_kcal,kcal:bewaard.data.target_kcal,fase:bewaard.data.fase,door:bewaard.data.authored_by},
    {gewicht:68.5,oefening:'Squat',kg:140,workouts:null,onderhoud:2300,kcal:2000,fase:'cut',door:'client'});
   // De keuze voor het beginscherm is van de coach: ze blijft staan, en een lid kan ze niet wijzigen.
   assert.deepEqual(bewaard.data.beginscherm,{hoofddoel:'oefening',klein:['workouts','voeding']});
   assert.ok((await maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${mensen.alice.token}`}}}).from('targets').insert({user_id:wie,valid_from:bewaard.valid_from,data:{...bewaard.data,beginscherm:{hoofddoel:'gewicht',klein:[]}}})).error);
   await assert.rejects(eigenDatalaag.saveKompasDoelen({doel_gewicht_kg:'900'}),/tussen 20 en 400/);
   // Rechtstreeks, buiten de app om: een veld van de coach wijzigen of onzin in een doel zetten lukt niet.
   const rechtstreeks=maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${mensen.alice.token}`}}});
   const {authored_by:_door,...laatste}=bewaard.data;
   for(const data of [{...laatste,fase:'surplus'},{...laatste,doel_gewicht_kg:'zwaar'},{...laatste,doel_gewicht_kg:9000},{...laatste,doel_oefening:'x'.repeat(81)},{...laatste,doel_oefening:42}])
    assert.ok((await rechtstreeks.from('targets').insert({user_id:wie,valid_from:'2026-12-11',data})).error,JSON.stringify(data).slice(0,80));
   // De nieuwe versie geldt vanaf vandaag: de stand van vandaag toont ze, die van 10/12 nog niet.
   const na=await (await fetch(`${basis}/doelen`,{headers:{Authorization:`Bearer ${mensen.alice.token}`}})).json();
   assert.equal((await haal('alice')).data.door,'coach');
   assert.equal(na.data.door,'klant');assert.equal(na.data.doelen.find(d=>d.soort==='gewicht').doel,68.5);assert.equal(na.data.doelen.some(d=>d.soort==='workouts'),false);
  });
 }finally{
  if(server)await new Promise(klaar=>server.close(klaar));
  for(const {user} of Object.values(mensen).reverse())await admin.auth.admin.deleteUser(user.id);
 }
});
