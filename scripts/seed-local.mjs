import {createClient} from '@supabase/supabase-js';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {localSettings} from './local-db.mjs';
import {today} from '../assets/services/core.js';
export const fixtures=[
 {email:'coach.a@mdk.example.test',voornaam:'Coach Alex',role:'coach'},
 {email:'coach.b@mdk.example.test',voornaam:'Coach Robin',role:'coach'},
 {email:'admin@mdk.example.test',voornaam:'Beheer Test',role:'admin'},
 {email:'alice@mdk.example.test',voornaam:'Alice Test',role:'client',coach:'coach.a@mdk.example.test'},
 {email:'bob@mdk.example.test',voornaam:'Bob Test',role:'client',coach:'coach.b@mdk.example.test'},
 {email:'kompas@mdk.example.test',voornaam:'Kompas Test',role:'client'},
];
const settings=localSettings(),db=createClient(settings.url,settings.serverKey,{auth:{persistSession:false,autoRefreshToken:false}});
const check=result=>{if(result.error)throw new Error(result.error.message);return result.data;};
const users=check(await db.auth.admin.listUsers({page:1,perPage:1000})).users;
const ids=new Map(users.map(user=>[user.email,user.id]));
for(const fixture of fixtures){
 if(!ids.has(fixture.email)){const {user}=check(await db.auth.admin.createUser({email:fixture.email,email_confirm:true,user_metadata:{voornaam:fixture.voornaam,synthetic:true}}));ids.set(fixture.email,user.id);}
 check(await db.from('profiles').update({role:fixture.role,voornaam:fixture.voornaam}).eq('id',ids.get(fixture.email)));
}
for(const fixture of fixtures.filter(f=>f.coach))check(await db.from('profiles').update({coach_id:ids.get(fixture.coach)}).eq('id',ids.get(fixture.email)));
const dateAgo=n=>{const d=new Date(today()+'T12:00:00Z');d.setUTCDate(d.getUTCDate()-n);return d.toISOString().slice(0,10);};
const requestId=key=>{const h=createHash('sha256').update(key).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const catalog=JSON.parse(readFileSync(new URL('../data/exercises.json',import.meta.url),'utf8')).exercises.slice(0,3);
for(const fixture of fixtures.filter(f=>f.role==='client')){
 const id=ids.get(fixture.email);
 const daily=Array.from({length:10},(_,n)=>({user_id:id,log_date:dateAgo(n+1),data:{type:'daglog',energie:7,slaapUren:7.5,stappen:6500+n*120,notitie:'Synthetische testregistratie.'}}));
 check(await db.from('daily_logs').upsert(daily,{onConflict:'user_id,log_date',ignoreDuplicates:true}));
 check(await db.from('body_metrics').upsert([0,4,9].map(n=>({user_id:id,log_date:dateAgo(n),data:{type:'tanita',weight:78+n*.1,fat:20,muscle:58}})),{onConflict:'user_id,log_date',ignoreDuplicates:true}));
 check(await db.from('nutrition_logs').upsert({user_id:id,log_date:dateAgo(1),request_id:requestId(`${id}-meal-${dateAgo(1)}`),data:{maaltijd:'lunch',items:[{name:'Testmaaltijd',grams:300,kcal:450,eiwit:30,kh:50,vet:14}] }},{onConflict:'user_id,request_id',ignoreDuplicates:true}));
 const existing=check(await db.from('programs').select('id').eq('user_id',id).contains('data',{program_id:'test-foundation'}).limit(1));
 if(!existing.length)check(await db.from('programs').insert({user_id:id,created_by:ids.get(fixture.coach)||ids.get('admin@mdk.example.test'),data:{program_id:'test-foundation',program_name:'Sterker stap voor stap · TEST',status:'actief',start_date:dateAgo(7),weeks_total:6,workouts:[{workout_id:'test-full-body',workout_name:'Full body · TEST',exercises:catalog.map(ex=>({exercise_id:ex.id,exercise_name:ex.name_nl,sets:3,reps_target:'8–12',weight_target_kg:20}))}]}}));
 check(await db.from('workout_logs').upsert({user_id:id,log_date:dateAgo(2),request_id:requestId(`${id}-workout-${dateAgo(2)}`),data:{program_id:'test-foundation',workout_id:'test-full-body',workout_name:'Full body · TEST',sets:catalog.flatMap(ex=>[1,2,3].map(set=>({exercise_id:ex.id,exercise_name:ex.name_nl,set_num:set,reps:10,weight_kg:20,rpe:7}))) }},{onConflict:'user_id,request_id',ignoreDuplicates:true}));
}
console.log('Zes synthetische lokale accounts en voorbeeldregistraties beschikbaar:');
for(const fixture of fixtures)console.log(`${fixture.role}: ${fixture.email}`);
check(await db.from('kompas_access').upsert({user_id:ids.get('kompas@mdk.example.test'),mode:'kompas',grant_status:'active',grant_source:'manual'},{onConflict:'user_id'}));
console.log('Kompas-account heeft actieve Kompas-toegang (eigen schema’s, advies per onderdeel, eigen voedingsdoelen).');
