import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {DOEL_SOORTEN,DOEL_GETALVELDEN,doelenVan,controleerDoelen,DoelFout,doelenStand} from '../assets/services/doelen-rekenen.js';
import {beginschermStand} from '../assets/services/beginscherm-doelen.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';
import {parseTargetInput,goalFields} from '../assets/features/coach/target-fields.js';
import {lijnVan,volumeWekenVan,wekenVan,voedingDagenVan,staafSchaal} from '../assets/features/client/progressie-model.js';
import {doelenLijstHtml,doelLabel,waardeTekst,restTekst} from '../assets/features/client/doelen-kaart.js';
import {totaalVolume} from '../assets/services/training-rekenen.js';

// De doelen van de klant (11/12/2026): gewicht, vetpercentage, spiermassa, een gewicht op een oefening, workouts dit
// jaar en stappen, met hun stand. Eén stel regels voor het beginscherm, Progressie, de coach en de server.
const vandaag='2026-12-11';
const doelData={target_kcal:2200,target_stappen:10000,onderhoud_kcal:'2600',doel_gewicht_kg:78,doel_vet_pct:'15',doel_spiermassa_kg:null,doel_oefening:' Back Squat ',doel_oefening_kg:120,doel_workouts_jaar:150};
const set=(naam,kg,reps,id=naam.toLowerCase())=>({exercise_id:id,exercise_name:naam,reps,weight_kg:kg});
const bronnen={
 metingen:[{log_date:'2026-11-27',data:{gewicht_kg:82.3,fat_pct:20.6}},{log_date:'2026-12-10',data:{gewicht_kg:81.1,fat_pct:19.8}},{log_date:'2026-12-20',data:{gewicht_kg:60}}],
 dagboek:[{log_date:'2026-12-09',data:{stappen:'8200',gewicht:'81,9'}},{log_date:'2026-12-01',data:{stappen:12000}},{log_date:'2026-12-10',data:{stappen:'veel'}}],
 trainingen:[
  {id:1,log_date:'2025-12-30',data:{sets:[set('Back Squat',110,3)]}},
  {id:2,log_date:'2026-03-02',data:{sets:[set('back squat',100,5,'ex_025'),set('Bench',60,8)]}},
  {id:3,log_date:'2026-12-10',data:{sets:[set('Back Squat',107.5,5,'ex_025')]}},
  {id:4,log_date:'2026-12-30',data:{sets:[set('Back Squat',200,1)]}},
 ],
};

test('welke doelen gezet zijn: alleen een getal binnen de grenzen; het oefendoel alleen met een naam',()=>{
 assert.deepEqual(doelenVan(doelData),{gewicht:78,vet:15,spier:null,oefening:120,workouts:150,stappen:10000,oefeningNaam:'Back Squat',onderhoudKcal:2600});
 assert.deepEqual(doelenVan(null),{gewicht:null,vet:null,spier:null,oefening:null,workouts:null,stappen:null,oefeningNaam:'',onderhoudKcal:null});
 const zonderNaam=doelenVan({doel_oefening_kg:100,doel_gewicht_kg:5,doel_vet_pct:'veel',target_stappen:0,onderhoud_kcal:0});
 assert.deepEqual([zonderNaam.oefening,zonderNaam.gewicht,zonderNaam.vet,zonderNaam.stappen,zonderNaam.onderhoudKcal],[null,null,null,null,null]);
 assert.deepEqual(DOEL_SOORTEN.map(d=>d.soort),['gewicht','vet','spier','oefening','workouts','stappen']);
 assert.equal(DOEL_GETALVELDEN.length,7);
});
test('invoer van een formulier: komma of punt, leeg wist het doel, buiten de grenzen is een fout met het veld',()=>{
 assert.deepEqual(controleerDoelen({doel_gewicht_kg:'65,5',doel_vet_pct:' 14.25 ',doel_oefening:'  Squat ',doel_oefening_kg:'120',doel_workouts_jaar:'100',target_stappen:'9000',onderhoud_kcal:'2400'}),
  {doel_gewicht_kg:65.5,doel_vet_pct:14.3,doel_spiermassa_kg:null,doel_oefening_kg:120,doel_workouts_jaar:100,target_stappen:9000,onderhoud_kcal:2400,doel_oefening:'Squat'});
 assert.deepEqual(controleerDoelen({}),{doel_gewicht_kg:null,doel_vet_pct:null,doel_spiermassa_kg:null,doel_oefening_kg:null,doel_workouts_jaar:null,target_stappen:null,onderhoud_kcal:null,doel_oefening:null});
 // Een oefening zonder gewicht is geen doel: de naam gaat mee weg.
 assert.equal(controleerDoelen({doel_oefening:'Squat'}).doel_oefening,null);
 for(const [invoer,veld] of [[{doel_gewicht_kg:'10'},'doel_gewicht_kg'],[{doel_vet_pct:'80'},'doel_vet_pct'],[{doel_workouts_jaar:'12,5'},'doel_workouts_jaar'],[{target_stappen:'veel'},'target_stappen'],[{onderhoud_kcal:'-1'},'onderhoud_kcal'],[{doel_oefening_kg:'100'},'doel_oefening'],[{doel_oefening:'x'.repeat(81),doel_oefening_kg:'100'},'doel_oefening']])
  assert.throws(()=>controleerDoelen(invoer),fout=>fout instanceof DoelFout&&fout.veld===veld,JSON.stringify(invoer));
});
test('de stand: de laatst gelogde waarde met haar datum, het doel en hoe ver het nog is',()=>{
 const stand=doelenStand(doelData,bronnen,vandaag);
 assert.deepEqual(stand.map(d=>d.soort),['gewicht','vet','oefening','workouts','stappen']);
 const per=Object.fromEntries(stand.map(d=>[d.soort,d]));
 // Gewicht en vet: de laatste meting tot en met vandaag (een meting in de toekomst telt niet; een meting wint van het dagboek).
 assert.deepEqual(per.gewicht,{soort:'gewicht',eenheid:'kg',doel:78,huidig:81.1,datum:'2026-12-10',rest:3.1,richting:'omlaag',deel:null});
 assert.deepEqual([per.vet.huidig,per.vet.rest,per.vet.richting],[19.8,4.8,'omlaag']);
 // De oefening: de zwaarste set ooit, op naam herkend los van hoofdletters en van onder welk id ze gelogd is.
 assert.deepEqual(per.oefening,{soort:'oefening',eenheid:'kg',doel:120,huidig:110,datum:'2025-12-30',rest:10,richting:'omhoog',deel:0.92,naam:'Back Squat',reps:3});
 // Workouts van dit kalenderjaar, tot en met vandaag; stappen van de recentste dag met een geldig aantal.
 assert.deepEqual(per.workouts,{soort:'workouts',eenheid:'',doel:150,huidig:2,datum:'2026-12-10',rest:148,richting:'omhoog',deel:0.01,jaar:2026});
 assert.deepEqual([per.stappen.huidig,per.stappen.datum,per.stappen.rest,per.stappen.deel],[8200,'2026-12-09',1800,0.82]);
 // Gehaald, voorbij het doel, en nog niets gelogd.
 const gehaald=Object.fromEntries(doelenStand({doel_gewicht_kg:81.1,target_stappen:8000,doel_spiermassa_kg:60,doel_oefening:'Onbekend',doel_oefening_kg:50},bronnen,vandaag).map(d=>[d.soort,d]));
 assert.deepEqual([gehaald.gewicht.richting,gehaald.gewicht.rest],['gehaald',0]);
 assert.deepEqual([gehaald.stappen.richting,gehaald.stappen.rest,gehaald.stappen.deel],['gehaald',0,1]);
 assert.deepEqual([gehaald.spier.huidig,gehaald.spier.datum,gehaald.spier.rest,gehaald.spier.richting],[null,null,null,null]);
 assert.deepEqual([gehaald.oefening.huidig,gehaald.oefening.reps],[null,null]);
 assert.equal(doelenStand({doel_gewicht_kg:90},bronnen,vandaag)[0].richting,'omhoog');
 assert.deepEqual(doelenStand(null,bronnen,vandaag),[]);assert.deepEqual(doelenStand(doelData,{},vandaag).map(d=>d.huidig),[null,null,null,0,null]);
});
test('de coach zet de doelen in de doeleneditor; een oudere oproep zonder die velden behoudt wat er stond',()=>{
 const basis={valid_from:'2026-12-11',fase:'cut',doel:'',target_kcal:'2200',target_eiwit_g:'',target_kh_g:'',target_vet_g:'',target_vezels_g:'',target_stappen:'10000'};
 const nieuw=parseTargetInput({...basis,doel_gewicht_kg:'78',doel_vet_pct:'',doel_spiermassa_kg:'',doel_oefening:'Back Squat',doel_oefening_kg:'120',doel_workouts_jaar:'150',onderhoud_kcal:'2600'},{},{today:'2026-12-11'});
 assert.deepEqual({...nieuw.data},{target_kcal:2200,target_eiwit_g:null,target_kh_g:null,target_vet_g:null,target_vezels_g:null,target_stappen:10000,fase:'cut',doel:'',doel_gewicht_kg:78,doel_oefening:'Back Squat',doel_oefening_kg:120,doel_workouts_jaar:150,onderhoud_kcal:2600});
 assert.deepEqual(doelenVan(nieuw.data).oefeningNaam,'Back Squat');
 // Zonder de doelvelden in de invoer blijft de vorige versie staan; met een leeg veld verdwijnt het doel.
 assert.equal(parseTargetInput(basis,nieuw.data,{today:'2026-12-11'}).data.doel_gewicht_kg,78);
 const gewist=parseTargetInput({...basis,...Object.fromEntries(goalFields.map(f=>[f.key,'']))},nieuw.data,{today:'2026-12-11'}).data;
 assert.deepEqual([gewist.doel_gewicht_kg,gewist.doel_oefening,gewist.doel_oefening_kg,gewist.onderhoud_kcal,gewist.target_stappen],[null,null,null,null,10000]);
 assert.throws(()=>parseTargetInput({...basis,doel_gewicht_kg:'900'},{},{today:'2026-12-11'}),/Doelgewicht \(kg\): Kies een getal tussen 20 en 400/);
 assert.throws(()=>parseTargetInput({...basis,doel_oefening_kg:'100',doel_oefening:''},{},{today:'2026-12-11'}),/Oefening met een doelgewicht: Kies de oefening/);
 // Alleen een doel volstaat om een doelversie te bewaren.
 assert.equal(parseTargetInput({valid_from:'2026-12-11',doel_gewicht_kg:'70'},{},{today:'2026-12-11'}).data.doel_gewicht_kg,70);
});
test('de grafieken: de doellijn past in het vlak, volume per week, voeding per dag en lijnen in een staafgrafiek',()=>{
 const punten=[{datum:'2026-12-01',waarde:83},{datum:'2026-12-10',waarde:81}];
 const zonder=lijnVan(punten),met=lijnVan(punten,{doel:78});
 assert.equal(zonder.doel,null);assert.equal(met.doel.waarde,78);
 assert.ok(met.doel.y>met.yLaag&&met.doel.y<=100,'het doel ligt onder het laagste punt en binnen het vlak');
 assert.ok(lijnVan(punten,{doel:90}).doel.y<lijnVan(punten,{doel:90}).yHoog);
 const weken=volumeWekenVan(bronnen.trainingen,vandaag,{weken:8}),telling=wekenVan(bronnen.trainingen,vandaag,{weken:8});
 assert.deepEqual(weken.weken.map(w=>[w.start,w.aantal,w.huidig]),telling.weken.map(w=>[w.start,w.aantal,w.huidig]));
 assert.equal(weken.totaal,telling.totaal);assert.equal(weken.weken.at(-1).volume,538);assert.equal(weken.hoogsteVolume,538);
 assert.equal(weken.totaalVolume,totaalVolume([bronnen.trainingen[2]]));
 const eten=[{log_date:'2026-12-10',data:{items:[{kcal:1200,eiwit:80},{kcal:'900,4',eiwit:'60,26'}]}},{log_date:'2026-12-10',data:{items:[{kcal:100,eiwit:5}]}},{log_date:'2026-12-08',data:{items:[{kcal:1800,eiwit:120}]}},{log_date:'2026-11-01',data:{items:[{kcal:9999}]}},{log_date:'2026-12-09',data:{items:[]}}];
 const dagen=voedingDagenVan(eten,vandaag,{dagen:4});
 assert.deepEqual(dagen.dagen,[{datum:'2026-12-08',kcal:1800,eiwit:120,gelogd:true,vandaag:false},{datum:'2026-12-09',kcal:0,eiwit:0,gelogd:false,vandaag:false},{datum:'2026-12-10',kcal:2200,eiwit:145.3,gelogd:true,vandaag:false},{datum:'2026-12-11',kcal:0,eiwit:0,gelogd:false,vandaag:true}]);
 // Een dag zonder log telt niet mee in het gemiddelde.
 assert.deepEqual([dagen.gelogd,dagen.gemiddeldKcal,dagen.gemiddeldEiwit],[2,2000,132.7]);
 assert.deepEqual([voedingDagenVan([],vandaag).gelogd,voedingDagenVan(null,vandaag).gemiddeldKcal],[0,null]);
 const schaal=staafSchaal([1800,2200],[{waarde:2200,soort:'doel'},{waarde:2600,soort:'onderhoud'},{waarde:null,soort:'weg'}]);
 assert.deepEqual(schaal.lijnen.map(l=>l.soort),['doel','onderhoud']);
 assert.ok(schaal.lijnen[1].hoogte>schaal.lijnen[0].hoogte&&schaal.lijnen[1].hoogte<100);assert.ok(schaal.hoogte(2200)===schaal.lijnen[0].hoogte);
 assert.equal(staafSchaal([],[]).hoogte(5),0);
});
test('de lijst op Progressie: de stand groot, de datum en het doel erbij, een balk waar meer beter is',()=>{
 const stand={doelen:doelenStand(doelData,bronnen,vandaag)};
 const lijst=doelenLijstHtml(stand);
 assert.equal((lijst.match(/class="doel-rij /g)||[]).length,5);assert.equal((lijst.match(/class="doel-balk"/g)||[]).length,3);
 assert.match(lijst,/<div class="doel-rij doel-rij--gewicht"><div class="doel-hoofd"><strong>Gewicht<\/strong><span class="doel-wanneer">gelogd 10 dec<\/span><\/div><div class="doel-cijfers"><b>81,1 kg<\/b><span>Doel 78 kg<\/span><\/div><p class="doel-rest">Nog 3,1 kg<\/p><\/div>/);
 assert.match(lijst,/<strong>Workouts 2026<\/strong><span class="doel-wanneer">dit jaar<\/span>/);
 assert.match(lijst,/aria-label="82 % van je doel"><i style="width:82%"><\/i>/);
 assert.equal(doelenLijstHtml(null),'');
 // De naam van een oefening is van de klant: ze wordt ontsnapt, niet vertaald.
 assert.match(doelenLijstHtml({doelen:[{soort:'oefening',naam:'<b>Squat</b>',eenheid:'kg',doel:100,huidig:null,datum:null,rest:null,richting:null,deel:null}]}),/<strong>&lt;b&gt;Squat&lt;\/b&gt;<\/strong><span class="doel-wanneer">Nog niets gelogd<\/span>.*<b>–<\/b>/);
 assert.equal(doelLabel({soort:'workouts',jaar:2026}),'Workouts 2026');assert.equal(waardeTekst(8200,''),'8.200');assert.equal(waardeTekst(null,'kg'),'');
 assert.equal(restTekst({huidig:80,richting:'gehaald',rest:0,eenheid:'kg'}),'Doel gehaald');assert.equal(restTekst({huidig:null}),'');
});

// --- de serveractie doelen -----------------------------------------------------------------------------
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333';
function nepDatabank({doel={valid_from:'2026-11-01',data:doelData},fout=null}={}){
 const aanroepen=[];
 const tabellen={targets:doel?[doel]:[],body_metrics:bronnen.metingen,daily_logs:bronnen.dagboek,workout_logs:bronnen.trainingen,nutrition_logs:[],programs:[]};
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:ik}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const aanroep={naam,stappen:[]};aanroepen.push(aanroep);
   const antwoord=()=>{
    if(fout)return {data:null,error:fout};
    // Zoals de databank: de grens op de datum telt (een rij in de toekomst komt niet mee).
    const tot=aanroep.stappen.find(s=>s[0]==='lte'&&s[1]==='log_date')?.[2],na=aanroep.stappen.find(s=>s[0]==='gt')?.[2]??0;
    return {data:tabellen[naam].filter(r=>(!tot||r.log_date<=tot)&&(!r.id||r.id>na)),error:null};
   };
   const q={then(ok,nok){return Promise.resolve(antwoord()).then(ok,nok);}};
   for(const m of ['select','eq','gt','lte','order','limit'])q[m]=(...args)=>{aanroep.stappen.push([m,...args]);return q;};
   return q;
  },
 };
 return {aanroepen,userClientForToken:()=>client};
}
function vraag(handler,pad,{token='goed',methode='GET'}={}){
 const req=Readable.from([]);
 Object.assign(req,{method:methode,url:pad,headers:token?{authorization:`Bearer ${token}`}:{}});
 return new Promise(klaar=>{const res={kop:{},setHeader(k,v){this.kop[k]=v;},writeHead(status){this.status=status;},end(inhoud){klaar({status:this.status,body:JSON.parse(inhoud),kop:this.kop});}};handler(req,res);});
}
const maak=db=>createLogHandler({userClientForToken:db.userClientForToken,now:()=>Date.parse('2026-12-11T12:00:00Z')});

test('server: doelen geeft de stand terug die de web-app zelf zou rekenen, met wie de doelen zette en het onderhoud',async()=>{
 const db=nepDatabank(),antwoord=await vraag(maak(db),'/api/v2/log/doelen');
 assert.equal(antwoord.status,200);
 const {doelen,beginscherm,...rest}=antwoord.body.data;
 assert.deepEqual(beginscherm,JSON.parse(JSON.stringify(beginschermStand([{valid_from:'2026-11-01',data:doelData}],bronnen,vandaag))));
 assert.deepEqual(rest,{user_id:ik,vandaag,geldig_vanaf:'2026-11-01',door:'coach',onderhoud_kcal:2600});
 assert.deepEqual(doelen,JSON.parse(JSON.stringify(doelenStand(doelData,bronnen,vandaag))));
 assert.deepEqual(db.aanroepen.map(a=>a.naam).sort(),['body_metrics','daily_logs','nutrition_logs','programs','targets','workout_logs']);
 for(const aanroep of db.aanroepen)assert.deepEqual(aanroep.stappen.find(s=>s[0]==='eq'),['eq','user_id',ik]);
 assert.deepEqual(db.aanroepen.find(a=>a.naam==='targets').stappen.find(s=>s[0]==='lte'),['lte','valid_from',vandaag]);
 // Een doelversie van de klant zelf (Kompas), en een klant zonder doelen.
 const eigen=await vraag(maak(nepDatabank({doel:{valid_from:'2026-12-01',data:{...doelData,authored_by:'client'}}})),'/api/v2/log/doelen');
 assert.equal(eigen.body.data.door,'klant');
 const leeg=await vraag(maak(nepDatabank({doel:null})),`/api/v2/log/doelen?user_id=${klant}&vandaag=2026-12-01`);
 assert.deepEqual(leeg.body.data,{user_id:klant,vandaag:'2026-12-01',geldig_vanaf:null,door:null,onderhoud_kcal:null,doelen:[],beginscherm:{gekozen:false,hoofddoel:null,klein:[{soort:'stappen',huidig:12000,doel:null,deel:null,periode:'dag'},{soort:'voeding',huidig:null,doel:null,deel:null,periode:'dag'},{soort:'workouts',huidig:0,doel:null,deel:null,periode:'week'}]}});
});
test('server: doelen weigert zonder aanmelding, met een foute datum of klant en met POST; een databankfout is een leesfout',async()=>{
 const db=nepDatabank(),handler=maak(db);
 assert.equal((await vraag(handler,'/api/v2/log/doelen',{token:null})).status,401);
 assert.equal((await vraag(handler,'/api/v2/log/doelen',{token:'fout'})).status,401);
 const post=await vraag(handler,'/api/v2/log/doelen',{methode:'POST'});assert.equal(post.status,405);assert.equal(post.kop.Allow,'GET');
 const datum=await vraag(handler,'/api/v2/log/doelen?vandaag=morgen');assert.equal(datum.status,400);assert.equal(datum.body.error.veld,'vandaag');
 assert.equal((await vraag(handler,'/api/v2/log/doelen?user_id=iemand')).status,400);
 assert.equal(db.aanroepen.length,0);
 const stuk=await vraag(maak(nepDatabank({fout:{code:'XX000',message:'stuk'}})),'/api/v2/log/doelen');
 assert.equal(stuk.status,502);assert.equal(stuk.body.error.message,'Gegevens ophalen is mislukt. Probeer opnieuw.');
});
