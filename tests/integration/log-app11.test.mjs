import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {randomUUID} from 'node:crypto';
import {createClient} from '@supabase/supabase-js';
import {localSettings} from '../../scripts/local-db.mjs';
import {createLogHandler} from '../../lib/server/log-handler.mjs';
import {coachVragenVan,metCoachVragen} from '../../assets/services/dagboek-vragen.js';
import {klantSam} from '../helpers/klant-sam.mjs';
import {nepDatabank,vraagRoute} from '../helpers/nep-databank.mjs';

// De adressen van versie 1.1 (docs/api-app11.md) van begin tot eind, tegen de echte lokale databank: een echte
// HTTP-aanvraag, een echte aanmelding en de toegangsregels van de databank. Sam is verzonnen, met drie maanden logboek.
const settings=localSettings(),opties={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
const maak=(sleutel,extra={})=>createClient(settings.url,sleutel,{...opties,...extra});
const admin=maak(settings.serverKey);
const check=r=>{if(r.error)throw Error(r.error.message||String(r.error.code));return r.data;};
const alsGebruiker=token=>maak(settings.publicKey,{global:{headers:{Authorization:`Bearer ${token}`}}});
const luister=async handler=>{const server=http.createServer(handler);await new Promise(klaar=>server.listen(0,'127.0.0.1',klaar));return server;};
const sluit=server=>new Promise(klaar=>server.close(klaar));
const dag=terug=>{const d=new Date(`${new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(new Date())}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-terug);return d.toISOString().slice(0,10);};

test('versie 1.1: het dagboek, progressie, de opening en eten met één tik',{timeout:240000},async t=>{
 const run=randomUUID().slice(0,8),mensen={},vandaag=dag(0);let server;
 try{
  for(const [naam,rol] of [['coach','coach'],['vreemd','coach'],['sam','client'],['ander','client']]){
   const email=`app11-${naam}-${run}@mdk.example.test`,voornaam=naam[0].toUpperCase()+naam.slice(1);
   const user=check(await admin.auth.admin.createUser({email,email_confirm:true,user_metadata:{synthetic:true,voornaam}})).user;
   mensen[naam]={user,db:maak(settings.publicKey)};
   check(await admin.from('profiles').update({role:rol}).eq('id',user.id));
   const link=check(await admin.auth.admin.generateLink({type:'magiclink',email}));
   mensen[naam].token=check(await mensen[naam].db.auth.verifyOtp({email,token:link.properties.email_otp,type:'email'})).session.access_token;
  }
  const sam=mensen.sam.user.id,coach=mensen.coach.user.id;
  check(await admin.from('profiles').update({coach_id:coach}).eq('id',sam));
  const rijen=klantSam({vandaag,userId:sam}),bij={targets:{set_by:coach},programs:{created_by:coach},feedback:{author_id:coach}};
  for(const [tabel,lijst] of Object.entries(rijen))check(await admin.from(tabel).insert(lijst.map(rij=>({...rij,...bij[tabel]}))));
  server=await luister(createLogHandler({userClientForToken:alsGebruiker}));

  const vraag=async(wie,actie,body,bij_=server)=>{
   const antwoord=await fetch(`http://127.0.0.1:${bij_.address().port}/api/v2/log/${actie}`,{method:body?'POST':'GET',headers:{Authorization:`Bearer ${mensen[wie].token}`,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
   return {status:antwoord.status,body:await antwoord.json()};
  };
  const data=async(...args)=>{const uit=await vraag(...args);assert.equal(uit.status,200,`${args[1]}: ${JSON.stringify(uit.body)}`);return uit.body.data;};
  const dagRij=async datum=>check(await admin.from('daily_logs').select('*').eq('user_id',sam).eq('log_date',datum).maybeSingle());
  const kaart=(datum=vandaag,extra='')=>data('sam',`dagboek-kaart?datum=${datum}&vandaag=${vandaag}${extra}`);

  // De losse tests rekenen met een databank in het geheugen. Die geldt maar als de echte databank op elke vraag
  // hetzelfde antwoordt: zelfde filters, zelfde volgorde, zelfde velden uit de jsonb-kolommen.
  await t.test('elk adres geeft op de echte databank hetzelfde als in de losse tests',async()=>{
   const tabellen={};for(const tabel of Object.keys(rijen))tabellen[tabel]=check(await admin.from(tabel).select('*').eq('user_id',sam).order(tabel==='klant_kenmerken'?'user_id':'id').limit(1000));
   const nep=nepDatabank({ik:sam,metadata:{synthetic:true,voornaam:'Sam'},tabellen:{...tabellen,profiles:[{id:sam,role:'client',voornaam:'Sam'}]}}),losse=createLogHandler({userClientForToken:nep.userClientForToken});
   const adressen=[`dagboek-kaart?datum=${vandaag}&vandaag=${vandaag}`,`dagboek-kaart?datum=${dag(4)}&vandaag=${vandaag}`,...['nl','en'].flatMap(taal=>[`progressie?vandaag=${vandaag}&taal=${taal}`,`progressie-gewicht?vandaag=${vandaag}&taal=${taal}`,`progressie-kracht?vandaag=${vandaag}&taal=${taal}`,`opening?vandaag=${vandaag}&uur=13&taal=${taal}`]),
    ...['ontbijt','lunch','diner','snack'].map(maaltijd=>`eten-vaak?datum=${vandaag}&maaltijd=${maaltijd}&vandaag=${vandaag}`)];
   for(const adres of adressen)assert.deepEqual(await data('sam',adres),(await vraagRoute(losse,`/api/v2/log/${adres}`)).body.data,adres);
  });
  await t.test('C1: de kaart kent het toestel, de vorige weging en de vragen van de coach en volgens gebruik',async()=>{
   const k=await kaart();
   assert.deepEqual([k.dag,k.uit_toestel,k.bron_toestel,k.geslacht,k.training_gelogd],[{slaap:'7u10',stappen:'6850'},['slaap','stappen'],'apple-gezondheid','man',false]);
   assert.deepEqual(k.vragen,[{id:'stress',door:'coach'},{id:'water',door:'gebruik'}]);
   assert.deepEqual(k.week.map(d=>d.datum),[6,5,4,3,2,1,0].map(dag));assert.equal(k.week.at(-1).ingevuld,false,'enkel cijfers van het toestel');
   assert.ok(k.vorig_gewicht.datum<vandaag&&k.vorig_gewicht.kg>80);
  });
  await t.test('C2: twee antwoorden en een toestel op hetzelfde moment overschrijven elkaar niet',async()=>{
   const stuur=(velden,log_date=vandaag)=>data('sam','dagboek',{log_date,velden});
   await Promise.all([stuur({energie:8}),stuur({notities:'Goed geslapen.'}),data('sam','gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:9120,slaap_min:430}]})]);
   let rij=await dagRij(vandaag);
   assert.deepEqual({...rij.data,_gezondheid:rij.data._gezondheid.velden},{type:'daglog',datum:vandaag,energie:'8',notities:'Goed geslapen.',stappen:'9120',slaap:'7u10',_gezondheid:{slaap:'7u10',stappen:'9120'}});
   // Een dag die nog niet bestaat: twee antwoorden samen maken één rij, met allebei erin.
   const leeg=dag(3);assert.equal(await dagRij(leeg),null);
   await Promise.all([stuur({energie:'6'},leeg),stuur({slaap:'6u45'},leeg)]);
   assert.deepEqual((await dagRij(leeg)).data,{type:'daglog',datum:leeg,energie:'6',slaap:'6u45'});
   // Nog eens hetzelfde sturen schrijft niets; leeg of null wist enkel dat veld.
   rij=await stuur({energie:8});const stempel=rij.updated_at;
   assert.equal((await stuur({energie:'8'})).updated_at,stempel);
   assert.deepEqual(Object.keys((await stuur({notities:'',energie:null})).data).sort(),['_gezondheid','datum','slaap','stappen','type']);
   // Past de klant zijn slaap met de hand aan, dan is dat niet langer een cijfer van het toestel, ook niet na een nieuwe levering.
   await stuur({slaap:'6u30',energie:7});
   assert.deepEqual((await kaart()).uit_toestel,['stappen']);
   await data('sam','gezondheid',{bron:'apple-gezondheid',dagen:[{log_date:vandaag,stappen:9300,slaap_min:430}]});
   const k=await kaart();assert.deepEqual([k.dag,k.uit_toestel,k.week.at(-1).ingevuld],[{energie:'7',slaap:'6u30',stappen:'9300'},['stappen'],true]);
  });
  await t.test('C2: schrijft er iemand tussen het lezen en het schrijven, dan blijft dat staan',async()=>{
   let tussenkomst=async()=>{const rij=await dagRij(vandaag);check(await admin.from('daily_logs').update({data:{...rij.data,water:'2'}}).eq('id',rij.id));};
   const ander=await luister(createLogHandler({userClientForToken:token=>{
    const client=alsGebruiker(token),from=client.from.bind(client);
    client.from=naam=>{const q=from(naam),update=q.update.bind(q);q.update=(...args)=>{const bouwer=update(...args),uitvoeren=bouwer.then.bind(bouwer),eerst=tussenkomst;tussenkomst=null;if(eerst)bouwer.then=(ok,fout)=>eerst().then(()=>uitvoeren(ok,fout));return bouwer;};return q;};
    return client;
   }}));
   try{const rij=await data('sam','dagboek',{log_date:vandaag,velden:{stress:3}},ander);assert.equal(tussenkomst,null,'de tussenkomst is gebeurd');assert.deepEqual([rij.data.stress,rij.data.water,rij.data.energie],['3','2','7']);}
   finally{await sluit(ander);}
  });
  await t.test('C2: een fout zegt welk veld en wat je moet typen, en er wordt niets bewaard',async()=>{
   const voor=await dagRij(vandaag);
   for(const [velden,veld] of [[{gewicht:'abc'},'gewicht'],[{energie:11},'energie'],[{_gezondheid:{}},undefined],[{kleur:'geel'},undefined]]){
    const uit=await vraag('sam','dagboek',{log_date:vandaag,velden});
    assert.equal(uit.status,400,JSON.stringify(velden));assert.equal(uit.body.error.code,'VALIDATION');if(veld)assert.equal(uit.body.error.veld,veld);
   }
   assert.equal((await vraag('sam','dagboek',{log_date:dag(-2),velden:{energie:5}})).status,400,'een dag in de toekomst');
   assert.deepEqual(await dagRij(vandaag),voor);
  });
  await t.test('C3 en C8: de eigen lijst staat bij het account, en de vraag van de coach komt er altijd bij',async()=>{
   check(await mensen.sam.db.auth.updateUser({data:{dagboek_vragen:['honger','water'],gewicht_verborgen:true}}));
   // In de vaste volgorde van de kaart, niet in die waarin de klant ze aantikte.
   assert.deepEqual((await kaart()).vragen,[{id:'stress',door:'coach'},{id:'water',door:'eigen'},{id:'honger',door:'eigen'}]);
   const stand=await data('sam',`progressie?vandaag=${vandaag}`);assert.equal(stand.gewicht_verborgen,true);assert.ok(stand.kaarten.gewicht,'de kaart komt mee: de app toont ze dan niet');
   // De coach zet er met zijn eigen aanmelding een vraag bij; al de rest van de doelen blijft staan.
   const [oud]=check(await mensen.coach.db.from('targets').select('data').eq('user_id',sam).order('valid_from',{ascending:false}).limit(1));
   check(await mensen.coach.db.from('targets').insert({user_id:sam,valid_from:vandaag,set_by:coach,data:metCoachVragen(oud.data,['stress','spierherstel'])}));
   assert.deepEqual((await kaart()).vragen.map(v=>`${v.id} ${v.door}`),['stress coach','spierherstel coach','water eigen','honger eigen']);
   const [nieuw]=check(await admin.from('targets').select('data').eq('user_id',sam).order('id',{ascending:false}).limit(1));
   assert.deepEqual({...nieuw.data,dagboek_vragen:null},{...oud.data,dagboek_vragen:null});assert.deepEqual(coachVragenVan(nieuw.data),['stress','spierherstel']);
   check(await mensen.sam.db.auth.updateUser({data:{dagboek_vragen:null,gewicht_verborgen:null}}));
   assert.deepEqual((await kaart()).vragen.at(-1),{id:'water',door:'gebruik'},'zonder eigen lijst weer volgens gebruik');
  });
  await t.test('C4: één zin en vier kaarten uit drie maanden logboek',async()=>{
   const stand=await data('sam',`progressie?vandaag=${vandaag}&taal=nl`);
   assert.match(stand.zin.tekst,/^Je back squat ging in .+ van 75 naar 87,5 kg\.$/);assert.equal(stand.nieuw,false);assert.equal(stand.coach.datum,dag(2));
   for(const [naam,deel] of Object.entries(stand.kaarten))assert.ok(deel.getal&&deel.zin&&deel.grafiek.punten.length,naam);
   const kracht=await data('sam',`progressie-kracht?vandaag=${vandaag}`);assert.deepEqual([...new Set(kracht.oefeningen.map(o=>o.groep))].sort(),['gelijk','minder','vooruit']);
   assert.equal((await data('sam',`progressie-gewicht?vandaag=${vandaag}`)).aantal,24);
  });
  await t.test('C5: na een training begint het MDK’tje over die training, met het record erbij',async()=>{
   const openingen=async()=>(await data('sam',`opening?vandaag=${vandaag}&uur=13&taal=nl`)).openingen,voor=await openingen();
   assert.deepEqual(voor.map(o=>o.soort),['gegeten','klaar','later']);assert.match(voor[0].tekst,/^Hey Sam, je hebt vandaag nog 1\.449 kcal\./);
   const squat=kg=>({datum:vandaag,program_id:'full-body',workout_id:'full-body-a',workout_name:'Full Body A',sets:[{exercise_id:'back-squat',exercise_name:'Back Squat (barbell)',set_num:1,reps:5,weight_kg:kg,rpe:8},{exercise_id:'push-up',exercise_name:'Push-up',set_num:1,reps:10,weight_kg:null,rpe:null}]});
   const rij=await data('sam','save',{table:'workout_logs',row:{log_date:vandaag,request_id:randomUUID(),data:squat(95)}});
   assert.equal(rij.data.sets[1].weight_kg,null,'een set zonder kilo’s blijft "niet gekend"');
   const na=await openingen();assert.equal(na[0].soort,'getraind');assert.match(na[0].tekst,/^Hey Sam, Full Body A zit erop, met een record op je back squat\. Wat ga je straks eten\?$/);
   assert.equal((await kaart()).training_gelogd,true);
  });
  await t.test('C6: gisteren en wat Sam vaak eet, klaar om met de gewone weg te bewaren',async()=>{
   const lunch=await data('sam',`eten-vaak?datum=${vandaag}&maaltijd=lunch&vandaag=${vandaag}`),voor=(await data('sam',`voeding-dag?datum=${vandaag}`)).rijen.length;
   assert.equal(lunch.gisteren.datum,dag(1));assert.ok(lunch.vaak.length>=3&&lunch.vaak.length<=8);
   for(const rij of [...lunch.gisteren.rijen,lunch.vaak[0].data]){
    const bewaard=await data('sam','save',{table:'nutrition_logs',row:{log_date:vandaag,request_id:randomUUID(),data:rij}});assert.deepEqual(bewaard.data,rij);
   }
   assert.equal((await data('sam',`voeding-dag?datum=${vandaag}`)).rijen.length,voor+lunch.gisteren.rijen.length+1);
  });
  await t.test('C9: de taille is een meting tussen 30 en 250 cm',async()=>{
   const row=waist_cm=>({log_date:vandaag,data:{type:'tanita',datum:vandaag,weight:81.1,waist_cm}});
   assert.equal((await data('sam','save',{table:'body_metrics',row:row(88.5)})).data.waist_cm,88.5);
   assert.equal((await vraag('sam','save',{table:'body_metrics',row:row(300)})).status,400);
  });
  await t.test('de eigen coach mag lezen en invullen; een ander ziet niets en schrijft niets',async()=>{
   assert.equal((await data('coach',`dagboek-kaart?datum=${vandaag}&vandaag=${vandaag}&user_id=${sam}`)).dag.energie,'7');
   assert.equal((await data('coach','dagboek',{log_date:vandaag,velden:{spierherstel:6},user_id:sam})).data.spierherstel,'6');
   const voor=await dagRij(vandaag);
   for(const wie of ['ander','vreemd']){
    const k=await data(wie,`dagboek-kaart?datum=${vandaag}&vandaag=${vandaag}&user_id=${sam}`);
    assert.deepEqual([k.dag,k.uit_toestel,k.vorig_gewicht,k.vragen,k.training_gelogd,k.week.some(d=>d.ingevuld)],[{},[],null,[],false,false],wie);
    const stand=await data(wie,`progressie?vandaag=${vandaag}&user_id=${sam}`);assert.deepEqual([stand.nieuw,stand.coach,stand.zin],[true,null,null],wie);
    assert.deepEqual(await data(wie,`eten-vaak?datum=${vandaag}&maaltijd=lunch&user_id=${sam}`),{gisteren:null,vaak:[]},wie);
    assert.doesNotMatch(JSON.stringify(await data(wie,`opening?vandaag=${vandaag}&uur=13&user_id=${sam}`)),/Full Body|kcal|\bSam\b/,wie);
    assert.equal((await vraag(wie,'dagboek',{log_date:vandaag,velden:{energie:1},user_id:sam})).status,403,wie);
   }
   assert.deepEqual(await dagRij(vandaag),voor);
  });
 }finally{
  if(server)await sluit(server);
  // De klanten eerst: hun rijen verwijzen naar de coach.
  for(const {user} of Object.values(mensen).reverse())check(await admin.auth.admin.deleteUser(user.id));
 }
});
