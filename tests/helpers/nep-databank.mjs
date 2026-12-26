// Een databank in het geheugen voor de tests van de serverroutes (22/12/2026, versie 1.1). Kent van de
// databankclient net wat lib/server/log-handler.mjs gebruikt: de filters, de volgorde, een grens op het aantal, een
// veld uit de jsonb-kolom (`data->>gewicht`, ook met een eigen naam), en schrijven met een voorwaarde. Zo toetst een
// test het antwoord én de vraag aan de databank, zonder Docker. De echte databank komt aan bod in tests/integration/.
//
// Rijen van een ander (geen eigen rij, geen klant uit `klanten`) zijn onzichtbaar, zoals de toegangsregels het doen.
import {Readable} from 'node:stream';

const pad=(rij,kolom)=>{
 const [eerste,...rest]=String(kolom).split(/->>?/);
 let waarde=rij[eerste];
 for(const sleutel of rest)waarde=waarde?.[sleutel];
 if(waarde===undefined)waarde=null;
 return /->>[^>]*$/.test(kolom)&&waarde!==null?(typeof waarde==='object'?JSON.stringify(waarde):String(waarde)):waarde;
};
const kiesKolommen=(rij,keuze)=>keuze==='*'?structuredClone(rij):Object.fromEntries(keuze.split(',').map(deel=>{
 const m=deel.trim().match(/^(?:([a-z_]+):)?(.+)$/i),naam=m[1]||m[2].split(/->>?/).at(-1);
 return [naam,structuredClone(pad(rij,m[2]))];
}));
const zelfde=(a,b)=>String(a)===String(b);
const vergelijk=(a,b)=>typeof a==='number'&&typeof b==='number'?a-b:String(a)<String(b)?-1:String(a)>String(b)?1:0;

export function nepDatabank({ik,rol='client',klanten=[],metadata={},tabellen={},fout=null,voorSchrijven=null}={}){
 let klok=0,volgend=1000;
 const stempel=()=>`2026-12-22T12:00:00.${String(++klok).padStart(6,'0')}+00:00`;
 const inhoud=Object.fromEntries(Object.entries(tabellen).map(([naam,rijen])=>[naam,rijen.map((rij,i)=>({id:i+1,user_id:ik,updated_at:stempel(),...structuredClone(rij)}))]));
 inhoud.profiles??=[{id:ik,role:rol}];
 const aanroepen=[];
 const ziet=(naam,rij)=>naam==='profiles'?zelfde(rij.id,ik)||klanten.includes(rij.id):zelfde(rij.user_id,ik)||klanten.includes(rij.user_id);
 const client={
  auth:{getUser:async token=>token==='goed'?{data:{user:{id:ik,user_metadata:metadata}},error:null}:{data:{user:null},error:{message:'invalid'}}},
  from(naam){
   const q={tabel:naam,soort:'select',kolommen:'*',filters:[],volgorde:[],max:Infinity,een:false};aanroepen.push(q);
   const test={
    eq:(a,b)=>zelfde(a,b),neq:(a,b)=>a!==null&&!zelfde(a,b),in:(a,b)=>b.some(w=>zelfde(a,w)),
    gt:(a,b)=>a!==null&&vergelijk(a,b)>0,gte:(a,b)=>a!==null&&vergelijk(a,b)>=0,lt:(a,b)=>a!==null&&vergelijk(a,b)<0,lte:(a,b)=>a!==null&&vergelijk(a,b)<=0,
    is:(a,b)=>a===b,'not.is':(a,b)=>a!==b,
   };
   const past=rij=>ziet(naam,rij)&&q.filters.every(([soort,kolom,waarde])=>test[soort](pad(rij,kolom),waarde));
   const voerUit=()=>{
    if(fout&&(fout.tabel===undefined||fout.tabel===naam)&&(fout.soort===undefined||fout.soort===q.soort))return {data:null,error:{code:fout.code??'XX000'}};
    const rijen=inhoud[naam]??=[];
    if(q.soort!=='select'&&voorSchrijven){const doe=voorSchrijven;voorSchrijven=null;const nogEens=doe(rijen,stempel);if(typeof nogEens==='function')voorSchrijven=nogEens;}
    if(q.soort==='update'){
     const geraakt=rijen.filter(past);
     for(const rij of geraakt)Object.assign(rij,structuredClone(q.waarde),{updated_at:stempel()});
     return antwoord(geraakt);
    }
    if(q.soort==='upsert'||q.soort==='insert'){
     const sleutels=(q.opties?.onConflict||'').split(',').filter(Boolean),al=sleutels.length&&rijen.find(rij=>sleutels.every(s=>zelfde(rij[s],q.waarde[s])));
     if(al){if(q.opties?.ignoreDuplicates)return antwoord([]);Object.assign(al,structuredClone(q.waarde),{updated_at:stempel()});return antwoord([al]);}
     const rij={id:++volgend,updated_at:stempel(),...structuredClone(q.waarde)};rijen.push(rij);return antwoord([rij]);
    }
    let gevonden=rijen.filter(past);
    for(const [kolom,omhoog] of [...q.volgorde].reverse())gevonden=[...gevonden].sort((a,b)=>(omhoog?1:-1)*vergelijk(pad(a,kolom),pad(b,kolom)));
    return antwoord(gevonden.slice(0,q.max));
   };
   const antwoord=rijen=>{
    const uit=rijen.map(rij=>kiesKolommen(rij,q.kolommen));
    return q.een?{data:uit[0]??null,error:!uit.length&&q.een==='precies'?{code:'PGRST116'}:null}:{data:uit,error:null};
   };
   const keten={then:(ok,nok)=>Promise.resolve().then(voerUit).then(ok,nok)};
   keten.select=(kolommen='*')=>{q.kolommen=kolommen;return keten;};
   for(const soort of ['eq','neq','in','gt','gte','lt','lte','is'])keten[soort]=(kolom,waarde)=>{q.filters.push([soort,kolom,waarde]);return keten;};
   keten.not=(kolom,soort,waarde)=>{q.filters.push([`not.${soort}`,kolom,waarde]);return keten;};
   keten.order=(kolom,{ascending=true}={})=>{q.volgorde.push([kolom,ascending]);return keten;};
   keten.limit=n=>{q.max=n;return keten;};
   keten.maybeSingle=()=>{q.een='hoogstens';return keten;};
   keten.single=()=>{q.een='precies';return keten;};
   for(const soort of ['update','upsert','insert'])keten[soort]=(waarde,opties)=>{q.soort=soort;q.waarde=waarde;q.opties=opties;return keten;};
   return keten;
  },
 };
 return {inhoud,aanroepen,userClientForToken:()=>client};
}

// Eén verzoek aan een serverroute, zonder netwerk.
export function vraagRoute(handler,adres,{body=null,token='goed',methode=body===null?'GET':'POST'}={}){
 const req=Readable.from(body===null?[]:[Buffer.from(typeof body==='string'?body:JSON.stringify(body))]);
 Object.assign(req,{method:methode,url:adres,headers:{...(token?{authorization:`Bearer ${token}`}:{}),...(body===null?{}:{'content-type':'application/json'})}});
 return new Promise(klaar=>{
  const kop={},res={setHeader(naam,waarde){kop[naam]=waarde;},writeHead(status,extra){this.status=status;Object.assign(kop,extra);},end(inhoud){klaar({status:this.status,kop,body:JSON.parse(inhoud)});}};
  handler(req,res);
 });
}
