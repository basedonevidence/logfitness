import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {LogFout} from '../assets/services/log-regels.js';
import {GEZONDHEID_MERK,GEZONDHEID_MAX_DAGEN,behoudGezondheidMerk,controleerGezondheid,duurTekst,voegGezondheidIn} from '../assets/services/gezondheid-regels.js';
import {duurTekst as duurUitScherm} from '../assets/features/client/mdktje-scherm.js';
import {createLogHandler} from '../lib/server/log-handler.mjs';

// Gegevens van een toestel (stappen, slaap, gewicht, rusthartslag, HRV) in de check-in van de dag (10/12/2026):
// de regels, de regel wie wint, en de serveractie /api/v2/log/gezondheid.
const ik='11111111-1111-4111-8111-111111111111',klant='33333333-3333-4333-8333-333333333333';
const NU=Date.parse('2026-12-10T14:00:00Z'),OP=new Date(NU).toISOString();
const weigert=(body,veld)=>assert.throws(()=>controleerGezondheid(body,{vandaag:'2026-12-10'}),fout=>fout instanceof LogFout&&(veld===undefined||fout.veld===veld));
const dag=(extra={})=>({log_date:'2026-12-10',...extra});

// --- de regels ------------------------------------------------------------------------------------
test('regels: wat een toestel aanlevert, komt in de vorm van de check-in',()=>{
 const uit=controleerGezondheid({bron:'apple-gezondheid',dagen:[dag({stappen:8123,slaap_min:452,gewicht:76.44,rhr:53.6,hrv:61.2}),{log_date:'2026-12-09',stappen:0,gewicht:null}]},{vandaag:'2026-12-10'});
 assert.deepEqual(uit,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',waarden:{stappen:'8123',slaap:'7u32',gewicht:'76.4',rhr:'54',hrv:'61'}},{log_date:'2026-12-09',waarden:{stappen:'0'}}]});
 // Morgen mag (een toestel op reis), overmorgen niet.
 controleerGezondheid({bron:'health-connect',dagen:[{log_date:'2026-12-11',stappen:10}]},{vandaag:'2026-12-10'});
 weigert({bron:'health-connect',dagen:[{log_date:'2026-12-12',stappen:10}]},'log_date');
});
test('regels: de slaapduur staat er zoals bij een schermafbeelding',()=>{
 for(const minuten of [0,59,60,452,1440])assert.equal(duurTekst(minuten),duurUitScherm(minuten));
});
test('regels: onzin, tekst in plaats van een getal en onbekende velden worden geweigerd',()=>{
 for(const [waarden,veld] of [[{stappen:-1},'stappen'],[{stappen:200001},'stappen'],[{stappen:8123.5},'stappen'],[{stappen:'8123'},'stappen'],[{stappen:Number.NaN},'stappen'],[{slaap_min:1441},'slaap_min'],[{slaap_min:7.5},'slaap_min'],[{gewicht:19.9},'gewicht'],[{gewicht:400.1},'gewicht'],[{rhr:19},'rhr'],[{hrv:401},'hrv'],[{slaapScore:80},'slaapScore'],[{notities:'x'},'notities']])weigert({bron:'apple-gezondheid',dagen:[dag(waarden)]},veld);
 weigert({bron:'apple-gezondheid',dagen:[dag()]},'dagen');
 weigert({bron:'apple-gezondheid',dagen:[dag({stappen:null})]},'dagen');
 weigert({bron:'apple-gezondheid',dagen:[dag({stappen:1}),dag({stappen:2})]},'log_date');
 weigert({bron:'apple-gezondheid',dagen:[{log_date:'2026-02-30',stappen:1}]},'log_date');
 weigert({bron:'apple-gezondheid',dagen:[]},'dagen');
 weigert({bron:'apple-gezondheid',dagen:['dag']},'dagen');
 weigert({bron:'apple-gezondheid'},'dagen');
 weigert({bron:'apple-gezondheid',dagen:Array.from({length:GEZONDHEID_MAX_DAGEN+1},(_,i)=>({log_date:`2026-${String(1+Math.floor(i/28)).padStart(2,'0')}-${String(1+i%28).padStart(2,'0')}`,stappen:1}))},'dagen');
 for(const bron of [undefined,'','Apple Gezondheid','a','x'.repeat(41),7])weigert({bron,dagen:[dag({stappen:1})]},'bron');
 for(const geen of [null,[],'tekst'])weigert(geen);
});

// --- wie wint -------------------------------------------------------------------------------------
const voeg=(bestaand,waarden,bron='apple-gezondheid')=>voegGezondheidIn(bestaand,waarden,{bron,op:OP,datum:'2026-12-10'});
test('wie wint: een lege dag wordt aangemaakt, een leeg veld wordt gevuld, de rest van de check-in blijft',()=>{
 const nieuw=voeg(null,{stappen:'4000',slaap:'7u32'});
 assert.deepEqual(nieuw.data,{type:'daglog',datum:'2026-12-10',stappen:'4000',slaap:'7u32',[GEZONDHEID_MERK]:{bron:'apple-gezondheid',op:OP,velden:{stappen:'4000',slaap:'7u32'}}});
 assert.deepEqual([nieuw.bewaard,nieuw.overgeslagen,nieuw.ongewijzigd],[['stappen','slaap'],[],[]]);
 const checkin={type:'daglog',datum:'2026-12-10',energie:'7',notities:'Goed geslapen.',stappen:'',gewicht:null};
 const gevuld=voeg(checkin,{stappen:'4000',gewicht:'76.4'});
 assert.deepEqual(gevuld.data,{...checkin,stappen:'4000',gewicht:'76.4',[GEZONDHEID_MERK]:{bron:'apple-gezondheid',op:OP,velden:{stappen:'4000',gewicht:'76.4'}}});
 assert.equal(checkin.stappen,'','de invoer zelf blijft onaangeroerd');
});
test('wie wint: wat het toestel zelf schreef wordt ververst, ook nadat de klant zijn check-in bewaarde',()=>{
 const ochtend=voeg(null,{stappen:'4000',slaap:'7u32'}).data;
 // De klant vult zijn check-in in en bewaart: het formulier kent het merkteken niet, de server zet het terug.
 const naFormulier=behoudGezondheidMerk({type:'daglog',datum:'2026-12-10',stappen:'4000',slaap:'7u32',energie:'8'},ochtend);
 const avond=voeg(naFormulier,{stappen:'11250',slaap:'7u32'},'health-connect');
 assert.deepEqual(avond.bewaard,['stappen']);assert.deepEqual(avond.ongewijzigd,['slaap']);
 assert.equal(avond.data.stappen,'11250');assert.equal(avond.data.energie,'8');
 assert.deepEqual(avond.data[GEZONDHEID_MERK],{bron:'health-connect',op:OP,velden:{stappen:'11250',slaap:'7u32'}});
});
test('wie wint: wat de klant met de hand invulde of aanpaste, blijft staan',()=>{
 // Met de hand ingevuld voor het toestel iets stuurde.
 const hand=voeg({type:'daglog',datum:'2026-12-10',stappen:'10000',gewicht:'76,5'},{stappen:'2000',gewicht:'76.4',slaap:'6u10'});
 assert.deepEqual([hand.bewaard,hand.overgeslagen],[['slaap'],['stappen','gewicht']]);
 assert.equal(hand.data.stappen,'10000');assert.equal(hand.data.gewicht,'76,5');
 assert.deepEqual(hand.data[GEZONDHEID_MERK].velden,{slaap:'6u10'});
 // Door het toestel gevuld, daarna door de klant verbeterd (band niet gedragen, slaap fout geteld).
 const toestel=voeg(null,{stappen:'2000',slaap:'9u00'}).data;
 const verbeterd=behoudGezondheidMerk({...toestel,stappen:'10000',slaap:'7u00'},toestel);
 const later=voeg(verbeterd,{stappen:'2500',slaap:'9u00'});
 assert.deepEqual([later.data,later.bewaard,later.overgeslagen],[null,[],['stappen','slaap']]);
 // Dezelfde waarde nog eens: er verandert niets en er hoeft niets geschreven te worden.
 const zelfde=voeg(toestel,{stappen:'2000'});
 assert.deepEqual([zelfde.data,zelfde.bewaard,zelfde.ongewijzigd],[null,[],['stappen']]);
 // Een onleesbaar merkteken telt als geen merkteken.
 assert.deepEqual(voeg({stappen:'5',[GEZONDHEID_MERK]:'kapot'},{stappen:'9'}).overgeslagen,['stappen']);
});
test('het merkteken is van de server: een app kan het niet zetten of wissen',()=>{
 const merk={bron:'apple-gezondheid',op:OP,velden:{stappen:'4000'}};
 assert.deepEqual(behoudGezondheidMerk({stappen:'4000',[GEZONDHEID_MERK]:{bron:'nep',velden:{gewicht:'1'}}},{stappen:'4000',[GEZONDHEID_MERK]:merk}),{stappen:'4000',[GEZONDHEID_MERK]:merk});
 assert.deepEqual(behoudGezondheidMerk({stappen:'4000',[GEZONDHEID_MERK]:{bron:'nep',velden:{}}},null),{stappen:'4000'});
 assert.deepEqual(behoudGezondheidMerk({energie:'7'},{energie:'5'}),{energie:'7'});
});

// --- de serveractie -------------------------------------------------------------------------------
// Een nagebootste tabel met check-ins: onthoudt rijen, kent de voorwaarden die de serveractie gebruikt, en kan
// vlak voor een schrijfstap iets laten gebeuren (een klant die op dat moment zijn check-in bewaart).
function nepDatabank({rol='client',gebruiker=ik,rijen=[],voorSchrijven=null}={}){
 const tabel=rijen.map((rij,i)=>({id:i+1,updated_at:`t${i+1}`,...structuredClone(rij)}));
 let klok=100;const stappen=[];
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:gebruiker}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const q={naam,filters:[],soort:'select',een:false};
   const past=rij=>q.filters.every(([m,kolom,waarde])=>m==='in'?waarde.includes(rij[kolom]):String(rij[kolom])===String(waarde));
   const voerUit=()=>{
    stappen.push(`${naam}:${q.soort}`);
    if(naam==='profiles')return {data:rol?{id:gebruiker,role:rol}:null,error:null};
    if(naam!=='daily_logs')return {data:null,error:{code:'42501'}};
    if(q.soort!=='select'&&voorSchrijven){const doe=voorSchrijven;voorSchrijven=null;doe(tabel,()=>`t${++klok}`);}
    if(q.soort==='update'){const geraakt=tabel.filter(past);for(const rij of geraakt)Object.assign(rij,structuredClone(q.waarde),{updated_at:`t${++klok}`});return {data:geraakt.map(r=>({id:r.id})),error:null};}
    if(q.soort==='upsert'){
     const al=tabel.find(r=>r.user_id===q.waarde.user_id&&r.log_date===q.waarde.log_date);
     if(al){if(q.opties?.ignoreDuplicates)return {data:[],error:null};Object.assign(al,structuredClone(q.waarde),{updated_at:`t${++klok}`});return {data:q.een?al:[al],error:null};}
     const rij={id:tabel.length+1,updated_at:`t${++klok}`,...structuredClone(q.waarde)};tabel.push(rij);return {data:q.een?rij:[{id:rij.id}],error:null};
    }
    const gevonden=tabel.filter(past).map(r=>structuredClone(r));
    return {data:q.een?(gevonden[0]??null):gevonden,error:null};
   };
   const keten={then:(ok,fout)=>Promise.resolve().then(voerUit).then(ok,fout)};
   keten.select=()=>keten;
   keten.eq=(kolom,waarde)=>{q.filters.push(['eq',kolom,waarde]);return keten;};
   keten.in=(kolom,waarde)=>{q.filters.push(['in',kolom,waarde]);return keten;};
   keten.update=waarde=>{q.soort='update';q.waarde=waarde;return keten;};
   keten.upsert=(waarde,opties)=>{q.soort='upsert';q.waarde=waarde;q.opties=opties;return keten;};
   keten.maybeSingle=keten.single=()=>{q.een=true;return keten;};
   return keten;
  },
 };
 return {tabel,stappen,userClientForToken:()=>client};
}
async function vraag(handler,pad,body,{token='goed',methode='POST'}={}){
 const tekst=JSON.stringify(body??{});
 const req=Readable.from([Buffer.from(tekst)]);
 Object.assign(req,{method:methode,url:pad,headers:{'content-length':String(Buffer.byteLength(tekst)),...(token?{authorization:`Bearer ${token}`}:{})}});
 return new Promise(klaar=>{const res={kop:{},setHeader(k,v){this.kop[k]=v;},writeHead(status){this.status=status;},end(inhoud){klaar({status:this.status,body:JSON.parse(inhoud),kop:this.kop});}};handler(req,res);});
}
const maak=db=>createLogHandler({...db,now:()=>NU});
const PAD='/api/v2/log/gezondheid';

test('server: meerdere dagen in één keer; een bestaande check-in houdt wat de klant invulde',async()=>{
 const db=nepDatabank({rijen:[{user_id:ik,log_date:'2026-12-09',data:{type:'daglog',datum:'2026-12-09',energie:'6',stappen:'9000',notities:'Wandeling'}},{user_id:klant,log_date:'2026-12-10',data:{stappen:'1'}}]});
 const res=await vraag(maak(db),PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:8123,slaap_min:452,gewicht:76.4},{log_date:'2026-12-09',stappen:7000,slaap_min:400}]});
 assert.equal(res.status,200);
 assert.deepEqual(res.body,{ok:true,data:{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',bewaard:['stappen','slaap','gewicht'],overgeslagen:[],ongewijzigd:[]},{log_date:'2026-12-09',bewaard:['slaap'],overgeslagen:['stappen'],ongewijzigd:[]}]}});
 const mijn=db.tabel.filter(r=>r.user_id===ik).sort((a,b)=>a.log_date.localeCompare(b.log_date));
 assert.deepEqual(mijn.map(r=>r.data),[
  {type:'daglog',datum:'2026-12-09',energie:'6',stappen:'9000',notities:'Wandeling',slaap:'6u40',[GEZONDHEID_MERK]:{bron:'apple-gezondheid',op:OP,velden:{slaap:'6u40'}}},
  {type:'daglog',datum:'2026-12-10',stappen:'8123',slaap:'7u32',gewicht:'76.4',[GEZONDHEID_MERK]:{bron:'apple-gezondheid',op:OP,velden:{stappen:'8123',slaap:'7u32',gewicht:'76.4'}}},
 ]);
 assert.deepEqual(db.tabel.find(r=>r.user_id===klant).data,{stappen:'1'},'de check-in van een ander blijft onaangeroerd');
 assert.equal(db.stappen.includes('profiles:select'),false,'voor zichzelf schrijven vraagt geen rol op');
});
test('server: dezelfde gegevens nog eens sturen schrijft niets; nieuwe stappen verversen de dag',async()=>{
 const db=nepDatabank(),h=maak(db),body={bron:'health-connect',dagen:[{log_date:'2026-12-10',stappen:4000}]};
 assert.equal((await vraag(h,PAD,body)).status,200);
 const stempel=db.tabel[0].updated_at;db.stappen.length=0;
 const nogEens=await vraag(h,PAD,body);
 assert.deepEqual(nogEens.body.data.dagen,[{log_date:'2026-12-10',bewaard:[],overgeslagen:[],ongewijzigd:['stappen']}]);
 assert.deepEqual(db.stappen,['daily_logs:select']);assert.equal(db.tabel[0].updated_at,stempel);
 const later=await vraag(h,PAD,{bron:'health-connect',dagen:[{log_date:'2026-12-10',stappen:11250}]});
 assert.deepEqual(later.body.data.dagen[0].bewaard,['stappen']);
 assert.equal(db.tabel.length,1);assert.equal(db.tabel[0].data.stappen,'11250');
});
test('server: bewaart de klant net op dat moment zijn check-in, dan gaat er niets van hem verloren',async()=>{
 // Bestaande dag: tussen lezen en schrijven past de klant zijn stappen aan en vult energie in.
 const db=nepDatabank({rijen:[{user_id:ik,log_date:'2026-12-10',data:{type:'daglog',datum:'2026-12-10',notities:'Ochtend'}}],
  voorSchrijven:(tabel,stempel)=>Object.assign(tabel[0],{data:{type:'daglog',datum:'2026-12-10',notities:'Ochtend',energie:'8',stappen:'12000'},updated_at:stempel()})});
 const res=await vraag(maak(db),PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:3000,slaap_min:420}]});
 assert.deepEqual(res.body.data.dagen,[{log_date:'2026-12-10',bewaard:['slaap'],overgeslagen:['stappen'],ongewijzigd:[]}]);
 assert.deepEqual(db.tabel[0].data,{type:'daglog',datum:'2026-12-10',notities:'Ochtend',energie:'8',stappen:'12000',slaap:'7u00',[GEZONDHEID_MERK]:{bron:'apple-gezondheid',op:OP,velden:{slaap:'7u00'}}});
 // Nog geen dag: tussen lezen en schrijven maakt de klant ze aan.
 const leeg=nepDatabank({voorSchrijven:(tabel,stempel)=>tabel.push({id:1,user_id:ik,log_date:'2026-12-10',data:{type:'daglog',datum:'2026-12-10',energie:'5'},updated_at:stempel()})});
 const tweede=await vraag(maak(leeg),PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:3000}]});
 assert.equal(tweede.status,200);assert.equal(leeg.tabel.length,1);
 assert.deepEqual(leeg.tabel[0].data,{type:'daglog',datum:'2026-12-10',energie:'5',stappen:'3000',[GEZONDHEID_MERK]:{bron:'apple-gezondheid',op:OP,velden:{stappen:'3000'}}});
});
test('server: onzin wordt geweigerd voor er iets gelezen of geschreven wordt',async()=>{
 const db=nepDatabank(),h=maak(db);
 const res=await vraag(h,PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:500000}]});
 assert.equal(res.status,400);assert.deepEqual(res.body.error,{code:'VALIDATION',message:'Stappen: gebruik een geheel getal tussen 0 en 200000.',veld:'stappen'});
 assert.equal((await vraag(h,PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-12',stappen:5}]})).status,400);
 assert.equal((await vraag(h,PAD,{dagen:[{log_date:'2026-12-10',stappen:5}]})).status,400);
 assert.equal((await vraag(h,PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:5}]},{token:null})).status,401);
 assert.equal((await vraag(h,PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:5}]},{methode:'GET'})).status,405);
 assert.deepEqual(db.stappen,[]);assert.equal(db.tabel.length,0);
});
test('server: voor een ander aanleveren mag alleen een coach',async()=>{
 const body={user_id:klant,bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:5}]};
 const alsKlant=nepDatabank({rol:'client'});
 const geweigerd=await vraag(maak(alsKlant),PAD,body);
 assert.equal(geweigerd.status,403);assert.equal(alsKlant.tabel.length,0);
 const alsCoach=nepDatabank({rol:'coach'});
 assert.equal((await vraag(maak(alsCoach),PAD,body)).status,200);
 assert.equal(alsCoach.tabel[0].user_id,klant);
 assert.equal((await vraag(maak(nepDatabank({rol:'coach'})),PAD,{...body,user_id:'geen-uuid'})).status,400);
});
test('server: het gewone bewaren van een check-in houdt het merkteken van het toestel, wat de app ook meestuurt',async()=>{
 const db=nepDatabank(),h=maak(db);
 await vraag(h,PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:4000}]});
 const merk=structuredClone(db.tabel[0].data[GEZONDHEID_MERK]);
 // Het formulier stuurt alleen zijn eigen velden; een andere app probeert het merkteken te vervalsen.
 for(const data of [{type:'daglog',datum:'2026-12-10',stappen:'4000',energie:'7'},{type:'daglog',datum:'2026-12-10',stappen:'4000',energie:'7',[GEZONDHEID_MERK]:{bron:'nep',op:'x',velden:{}}}]){
  const res=await vraag(h,'/api/v2/log/save',{table:'daily_logs',row:{log_date:'2026-12-10',data}});
  assert.equal(res.status,200);
  assert.deepEqual(db.tabel[0].data,{type:'daglog',datum:'2026-12-10',stappen:'4000',energie:'7',[GEZONDHEID_MERK]:merk});
 }
 const later=await vraag(h,PAD,{bron:'apple-gezondheid',dagen:[{log_date:'2026-12-10',stappen:9000}]});
 assert.deepEqual(later.body.data.dagen[0].bewaard,['stappen']);assert.equal(db.tabel[0].data.stappen,'9000');assert.equal(db.tabel[0].data.energie,'7');
});
