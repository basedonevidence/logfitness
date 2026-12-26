import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createAiHandler} from '../lib/server/ai-handler.mjs';
import {aiKeuze} from '../assets/features/client/consent-model.js';
import {ALLE_AI_JA} from './toestemming-hulp.mjs';
import {kompasFacts,kompasSectionFacts} from '../lib/server/kompas-facts.mjs';
const owner='11111111-1111-4111-8111-111111111111',requestId='33333333-3333-4333-8333-333333333333';
const intake={goal:'kracht',experience:'beginner',days_per_week:2,equipment:['dumbbells'],limitations:'',notes:''};
const program={program_name:'Kompas start',description:'Startpunt',workouts:[{workout_name:'Dag 1',workout_focus:'Kracht',duration_min:40,exercises:[{exercise_id:'ex_001',sets:3,reps_target:'8–10',rest_seconds:90,rpe_target:7,notes:'Rustig tempo'}]},{workout_name:'Dag 2',workout_focus:'Benen',duration_min:40,exercises:[{exercise_id:'ex_002',sets:3,reps_target:'10',rest_seconds:60,rpe_target:7,notes:''}]}]};
const advice={answer:'Train deze week lichter.',facts_used:['Energie 4/10 op 2026-09-10'],estimates:['Herstel duurt twee dagen'],next_step:'Doe morgen een rustige wandeling.',caution:''};
function table(name,data){return {select(){return this;},eq(){return this;},gte(){return this;},lte(){return this;},order(){return this;},limit(){return this;},maybeSingle:async()=>({data:Array.isArray(data)?data[0]:data,error:null}),then(resolve){resolve({data,error:null});}};}
function harness({role='client',enabled=true,receipt={state:'claimed'},output=program,records={},toestemmingen=ALLE_AI_JA}={}){
 let calls=0,body,rpcs=[];
 const client={auth:{getUser:async()=>({data:{user:{id:owner}}})},from:name=>name==='consents'&&toestemmingen===null?{select(){return this;},eq(){return this;},then(resolve){resolve({data:null,error:{message:'timeout'}});}}:table(name,name==='profiles'?{id:owner,role,voornaam:'Xavierke'}:name==='consents'?toestemmingen:records[name]||[])};
 const serverClient={rpc:async(name,args)=>{rpcs.push({name,args});return {data:name==='kompas_access_state'?{mode:enabled?'kompas':'begeleiding',enabled}:receipt,error:null};},from:()=>({update:()=>table('ai_requests',null)})};
 const handler=createAiHandler({userClientForToken:()=>client,serverClient,apiKey:'server-only-test-secret',fetchImpl:async(url,opts)=>{calls++;body=JSON.parse(opts.body);return {ok:true,status:200,json:async()=>({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(output)}]}]})};}});
 async function send(payload,action){const req=Readable.from([JSON.stringify(payload)]);Object.assign(req,{method:'POST',url:`/api/v2/ai/${action}`,headers:{authorization:'Bearer fixture','content-type':'application/json'}});let status,out;const res={setHeader(){},writeHead(s){status=s;},end(s){out=JSON.parse(s);}};await handler(req,res);return {status,output:out};}
 return {send,get calls(){return calls;},get body(){return body;},rpcs};
}
test('Kompas program generation requires an entitled client and returns a kompas concept with its intake',async()=>{
 const denied=harness({enabled:false});const r1=await denied.send({request_id:requestId,intake},'kompas-program');assert.equal(r1.status,403);assert.match(r1.output.error.message,/Kompas is nog niet actief/);assert.equal(denied.calls,0);
 const coach=harness({role:'coach'});assert.equal((await coach.send({request_id:requestId,intake},'kompas-program')).status,403);assert.equal(coach.calls,0);
 const h=harness();const bad=await h.send({request_id:requestId,intake:{...intake,days_per_week:9}},'kompas-program');assert.equal(bad.status,400);assert.equal(h.calls,0);
 const ok=await h.send({request_id:requestId,intake},'kompas-program');assert.equal(ok.status,200,JSON.stringify(ok.output));
 assert.equal(ok.output.data.source,'kompas');assert.deepEqual(ok.output.data.intake,intake);assert.equal(ok.output.data.status,'concept');assert.equal(ok.output.data.workouts.length,2);assert.equal(ok.output.data.workouts[0].exercises[0].weight_target_kg,null);
 assert.equal(h.calls,1);assert.equal(h.body.text.format.name,'training_draft');assert.match(h.body.instructions,/zonder coach/);assert.match(h.body.input[0].content[0].text,/Dumbbells/);
 assert.equal(h.rpcs.find(r=>r.name==='claim_ai_request').args.p_action,'kompas_program');
 assert.equal((await h.send({request_id:requestId,intake,extra:1},'kompas-program')).status,400);
});
test('Kompas advice sends only the client’s own facts, separates facts from estimates and uses its own ledger action',async()=>{
 const records={daily_logs:[{log_date:'2026-09-10',data:{gewicht:'80,5',energie:'4',slaap:'6u',notities:'moe'}}],nutrition_logs:[{log_date:'2026-09-10',data:{items:[{kcal:600,eiwit:40,kh:50,vet:20},{kcal:'400',eiwit:30,kh:40,vet:10}]}}],workout_logs:[{log_date:'2026-09-09',data:{workout_name:'Dag 1',sets:[{exercise_name:'Squat'},{exercise_name:'Squat'},{exercise_id:'ex_001'}]}}],targets:[{valid_from:'2026-09-01',data:{target_kcal:2200,target_eiwit_g:150}}],programs:[{id:2,data:{program_id:'a',status:'actief',program_name:'Eigen',source:'kompas',workouts:[{workout_name:'Dag 1'}]}},{id:1,data:{program_id:'a',status:'concept',program_name:'Oud',source:'kompas',workouts:[]}}]};
 const h=harness({output:advice,records});
 assert.equal((await h.send({request_id:requestId,question:'kort'},'kompas-advice')).status,400);
 const ok=await h.send({request_id:requestId,question:'Mijn energie is laag, moet ik lichter trainen?'},'kompas-advice');
 assert.equal(ok.status,200,JSON.stringify(ok.output));assert.deepEqual(ok.output.data,advice);
 const text=h.body.input[0].content[0].text;assert.match(text,/"gewicht_kg":80.5/);assert.match(text,/"kcal":1000/);assert.match(text,/"eiwit_g":70/);assert.match(text,/"oefeningen":\["Squat","ex_001"\]/);assert.match(text,/"voedingsdoelen_van_coach":\{"kcal":2200,"eiwit_g":150\}/);assert.match(text,/"actieve_schemas":\[\{"naam":"Eigen"/);assert.equal(text.includes(owner),false);
 assert.equal(h.body.text.format.name,'kompas_advice');assert.equal(h.body.max_output_tokens,1600);
 assert.equal(h.rpcs.find(r=>r.name==='claim_ai_request').args.p_action,'kompas_advice');
 const facts=await kompasFacts({from:name=>table(name,records[name]||[])},owner,'2026-09-11');assert.equal(facts.checkins[0].notities,'moe');assert.equal('stappen' in facts.checkins[0],false);assert.equal(facts.trainingen_laatste_14_dagen[0].sets,3);
});
test('Kompas section advice uses its own ledger action, one identity per section and day, and only the client’s own records',async()=>{
 const sectionAdvice={opvalt:['Gemiddeld 1000 kcal van de 2200, zo’n 1200 onder je doel'],acties:['Voeg een eiwitrijke snack toe'],aanmoediging:'Goed dat je logt.'};
 const records={daily_logs:[{log_date:'2026-09-10',data:{gewicht:'80,5',energie:'4',slaap:'6u',notities:'moe',water:'2,5'}}],nutrition_logs:[{log_date:'2026-09-10',data:{items:[{kcal:600,eiwit:40,kh:50,vet:20},{kcal:'400',eiwit:30,kh:40,vet:10}]}}],workout_logs:[{log_date:'2026-09-09',data:{workout_name:'Dag 1',sets:[{exercise_name:'Squat',reps:8,weight_kg:100,rpe:8},{exercise_name:'Squat',reps:6,weight_kg:110},{exercise_id:'ex_001',reps:10,weight_kg:60}]}}],targets:[{valid_from:'2026-09-01',data:{target_kcal:2200,target_eiwit_g:150}}],programs:[{id:2,data:{program_id:'a',status:'actief',program_name:'Eigen',source:'kompas',workouts:[{workout_name:'Dag 1'}]}}]};
 const h=harness({output:sectionAdvice,records});
 assert.equal((await h.send({request_id:requestId,section:'slaap'},'kompas-section')).status,400);assert.equal(h.calls,0);
 assert.equal((await h.send({request_id:requestId,section:'voeding',extra:1},'kompas-section')).status,400);
 const ok=await h.send({request_id:requestId,section:'voeding'},'kompas-section');
 assert.equal(ok.status,200,JSON.stringify(ok.output));assert.deepEqual(ok.output.data,sectionAdvice);assert.equal(h.calls,1);
 assert.equal(h.body.text.format.name,'kompas_section_advice');assert.equal(h.body.max_output_tokens,900);assert.match(h.body.instructions,/FOCUS voor dit advies: de voeding/);assert.match(h.body.instructions,/Geen em-dashes/);
 const text=h.body.input[0].content[0].text;assert.match(text,/^REGISTRATIES/);assert.doesNotMatch(JSON.stringify(h.body),/Xavierke/);assert.match(text,/"onderdeel":"voeding"/);assert.match(text,/"kcal":1000/);assert.match(text,/"eiwit_g":70/);assert.match(text,/"ingesteld_door":"coach"/);assert.match(text,/"dagen_zonder_registratie":\[/);assert.equal(text.includes(owner),false);
 assert.equal(h.rpcs.find(r=>r.name==='claim_ai_request').args.p_action,'kompas_section');
 const denied=harness({enabled:false,output:sectionAdvice,records});assert.equal((await denied.send({request_id:requestId,section:'dagboek'},'kompas-section')).status,403);assert.equal(denied.calls,0);
 const coach=harness({role:'coach',output:sectionAdvice,records});assert.equal((await coach.send({request_id:requestId,section:'dagboek'},'kompas-section')).status,403);assert.equal(coach.calls,0);
 const bad=harness({output:{opvalt:'nee',acties:[],aanmoediging:''},records});assert.equal((await bad.send({request_id:requestId,section:'training'},'kompas-section')).status,422);
 const fake={from:name=>table(name,records[name]||[])};
 const dagboek=await kompasSectionFacts(fake,owner,'2026-09-11','dagboek');assert.equal(dagboek.dagen_gelogd,1);assert.equal(dagboek.dagen[0].notities,'moe');assert.equal(dagboek.dagen[0].energie,4);assert.equal(dagboek.dagen[0].water_l,2.5);assert.equal('stappen' in dagboek.dagen[0],false);
 const voeding=await kompasSectionFacts(fake,owner,'2026-09-11','voeding');assert.equal(voeding.dagen[0].kcal,1000);assert.equal(voeding.doelen.kcal,2200);assert.equal(voeding.dagen_zonder_registratie.length,6);assert.equal(voeding.dagen_zonder_registratie.includes('2026-09-10'),false);
 const training=await kompasSectionFacts(fake,owner,'2026-09-11','training');assert.equal(training.aantal_sessies,1);assert.equal(training.sessies[0].volume_kg,8*100+6*110+10*60);assert.deepEqual(training.sessies[0].oefeningen[0],{naam:'Squat',sets:2,beste_set:{reps:6,kg:110},volume_kg:1460});assert.equal(training.actieve_schemas[0].naam,'Eigen');
});
test('Kompas-AI vraagt dezelfde toestemming als het MDK’tje: zonder keuze, uitgezet of niet te lezen gaat er niets naar de AI-dienst',async()=>{
 const ja={data:aiKeuze('ai_vraag',true,'a'),created_at:'2026-12-01T08:00:00Z'},nee={data:aiKeuze('ai_vraag',false,'b'),created_at:'2026-12-02T08:00:00Z'},maaltijd={data:aiKeuze('ai_maaltijd',true,'c'),created_at:'2026-12-03T08:00:00Z'};
 const acties=[['kompas-program',{request_id:requestId,intake}],['kompas-section',{request_id:requestId,section:'voeding'}],['kompas-advice',{request_id:requestId,question:'Hoe was mijn week qua training?'}]];
 for(const [actie,payload] of acties){
  for(const toestemmingen of [[],[ja,nee],[maaltijd]]){
   const h=harness({toestemmingen}),r=await h.send(payload,actie);
   assert.equal(r.status,403,actie);assert.equal(r.output.error.code,'KOMPAS_AI_TOESTEMMING');assert.equal(r.output.error.retryable,false);assert.match(r.output.error.message,/Zet ze aan op de pagina Meer/);
   // Geen verzoek naar het model en geen geboekte aanvraag: na het aanzetten werkt dezelfde aanvraag gewoon.
   assert.equal(h.calls,0,actie);assert.equal(h.rpcs.some(x=>x.name==='claim_ai_request'),false,actie);
  }
  const stuk=harness({toestemmingen:null}),r=await stuk.send(payload,actie);assert.ok(r.status>=500,actie);assert.equal(stuk.calls,0);
 }
 const aan=harness({toestemmingen:[nee,{...ja,created_at:'2026-12-04T08:00:00Z'}]});assert.equal((await aan.send({request_id:requestId,intake},'kompas-program')).status,200);assert.equal(aan.calls,1);
});

test('rusthartslag en HRV uit Apple Gezondheid gaan niet mee naar de AI-dienst, zoals het privacybeleid zegt',async()=>{
 const {checkinDay}=await import('../lib/server/kompas-facts.mjs'),{readFileSync}=await import('node:fs');
 const dag=checkinDay({log_date:'2026-12-16',data:{gewicht:'80,8',slaap:'7u30',stappen:'7600',rhr:'54',hrv:'61'}});
 assert.equal(dag.stappen,7600);assert.equal(dag.slaap,'7u30');assert.ok(dag.gewicht_kg);
 assert.ok(!('rhr' in dag)&&!('hrv' in dag)&&!JSON.stringify(dag).includes('61'));
 assert.match(readFileSync(new URL('../privacy.html',import.meta.url),'utf8'),/<h2>Apple Gezondheid en Health Connect<\/h2>/);
 assert.match(readFileSync(new URL('../privacy-en.html',import.meta.url),'utf8'),/<h2>Apple Health and Health Connect<\/h2>/);
});
