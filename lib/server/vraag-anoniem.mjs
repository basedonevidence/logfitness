// Jouw MDK’tje: een kopie van elk gesprek zonder naam (beslissing Maxime, 18/11/2026), zodat hij kan nalezen wat
// klanten vragen en de regels van het MDK’tje kan bijstellen.
//
// Wat er in een rij staat: de dag, de vraag, het antwoord, wat er in dat gesprek aan voorafging en enkele
// kenmerken (geslacht, leeftijd, gewicht op 5 kg, beroep, soort klant). Wat er niet in staat: gebruikers-id, naam,
// e-mailadres, tijdstip. Uit de tekst gaan de voornaam van het account, e-mailadressen, links en gsm-nummers weg.
// Andere namen die een klant zelf typt (een partner, een dokter) herkent de server niet: die blijven staan.
//
// De kopie komt er alleen voor een klant (geen coach of beheerder) die de schakelaar bij Meer zelf aanzette.
// Lukt het lezen van die keuze niet, dan komt er geen kopie.
import {aiToestemmingUit} from '../../assets/features/client/consent-model.js';
import {GESLACHTEN,KENMERK_GRENZEN,leeftijdUit} from '../../assets/features/client/kenmerken-model.js';

export const ANONIEM_TABEL='mdktje_anonieme_gesprekken';
export const ANONIEM_GRENZEN=Object.freeze({vraagTekens:2000,antwoordTekens:8000,voorgaand:6,voorgaandTekens:1500,gewichtDagen:60});

const getal=waarde=>{if(waarde==null||waarde==='')return null;const n=Number(String(waarde).replace(',','.'));return Number.isFinite(n)?n:null;};
const regexVeilig=tekst=>tekst.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const dagTerug=(vandaag,dagen)=>{const d=new Date(`${vandaag}T12:00:00Z`);d.setUTCDate(d.getUTCDate()-dagen);return d.toISOString().slice(0,10);};

// Haalt uit een tekst wat rechtstreeks naar een persoon wijst: e-mailadressen, links, gsm- en internationale
// nummers, en de voornaam van het account (elk deel van minstens drie letters, als los woord).
// Ook de naam van de coach gaat eruit (28/12/2026: het MDK’tje noemt de eigen coach): een coach met enkele klanten
// verraadt anders over wie een rij gaat. Ook zonder hoofdletter, want zo typt een klant vaak. Niet bij Max:
// "max 3 sets" is gewoon een zin.
export function zonderHerkenbaars(tekst,{voornaam='',coach=''}={}){
 let uit=String(tekst??'')
  .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,'[e-mail]')
  .replace(/\bhttps?:\/\/\S+|\bwww\.\S+/gi,'[link]')
  .replace(/(?:\+|\b00)\d{2}(?:[\s./-]?\d){7,10}\b|\b04\d{2}(?:[\s./-]?\d{2}){3}\b/g,'[nummer]');
 for(const deel of String(voornaam??'').split(/[\s-]+/).filter(stuk=>stuk.length>=3))uit=uit.replace(new RegExp(`(?<![\\p{L}\\p{N}])${regexVeilig(deel)}(?![\\p{L}\\p{N}])`,'giu'),'[naam]');
 if(coach&&coach.toLowerCase()!=='max')uit=uit.replace(new RegExp(`(?<![\\p{L}\\p{N}])${regexVeilig(coach)}(?![\\p{L}\\p{N}])`,'giu'),'[coach]');
 return uit;
}

// De kenmerken zoals ze bij een rij staan: alleen wat geldig is, de rest blijft leeg. Het gewicht gaat naar het
// dichtste veelvoud van 5 kg.
export function profielVoorKopie({kenmerken=null,gewicht=null,klanttype=null,vandaag,voornaam=''}={}){
 const bron=kenmerken&&typeof kenmerken==='object'?kenmerken:{};
 const geslacht=GESLACHTEN.some(([sleutel])=>sleutel===bron.geslacht)?bron.geslacht:null;
 const leeftijd=leeftijdUit(bron.geboortejaar,Number(String(vandaag||'').slice(0,4)));
 const kg=getal(gewicht),gewicht_kg=kg!==null&&kg>=30&&kg<=250?Math.round(kg/5)*5:null;
 const beroepTekst=typeof bron.beroep==='string'?zonderHerkenbaars(bron.beroep,{voornaam}).replace(/\s+/g,' ').trim().slice(0,KENMERK_GRENZEN.beroepTekens):'';
 return {geslacht,leeftijd,gewicht_kg,beroep:beroepTekst||null,klanttype:typeof klanttype==='string'&&klanttype?klanttype.slice(0,60):null};
}

// Eén regel om te lezen, zoals "man, 27 jaar, 80 kg, personal trainer".
export function kenmerkenRegel({geslacht,leeftijd,gewicht_kg,beroep}={}){
 return [geslacht,leeftijd!=null?`${leeftijd} jaar`:null,gewicht_kg!=null?`${gewicht_kg} kg`:null,beroep].filter(Boolean).join(', ').slice(0,200);
}

// Maakt de rij voor de databank, of null als er geen vraag of antwoord is.
export function anoniemeRij({berichten,antwoord,profiel={},voornaam='',coach='',vandaag,metFeiten=false,metVoorstel=false,afgekapt=false,masterprompt=null,test=false}={}){
 const lijst=(Array.isArray(berichten)?berichten:[]).filter(b=>b&&['user','assistant'].includes(b.role)&&typeof b.content==='string'&&b.content.trim());
 const laatste=lijst.at(-1);
 const schoon=(tekst,max)=>zonderHerkenbaars(tekst,{voornaam,coach}).trim().slice(0,max);
 const vraag=laatste?.role==='user'?schoon(laatste.content,ANONIEM_GRENZEN.vraagTekens):'',tekst=schoon(antwoord,ANONIEM_GRENZEN.antwoordTekens);
 if(!vraag||!tekst||!/^\d{4}-\d{2}-\d{2}$/.test(String(vandaag||'')))return null;
 const voorgaand=lijst.slice(0,-1).slice(-ANONIEM_GRENZEN.voorgaand).map(b=>({rol:b.role==='user'?'klant':'mdktje',tekst:schoon(b.content,ANONIEM_GRENZEN.voorgaandTekens)}));
 const {geslacht=null,leeftijd=null,gewicht_kg=null,beroep=null,klanttype=null}=profiel||{};
 return {
  dag:vandaag,kenmerken:kenmerkenRegel({geslacht,leeftijd,gewicht_kg,beroep}),geslacht,leeftijd,gewicht_kg,beroep,klanttype,
  beurt:Math.min(40,lijst.filter(b=>b.role==='user').length),vraag,antwoord:tekst,voorgaand,
  met_feiten:metFeiten===true,met_voorstel:metVoorstel===true,afgekapt:afgekapt===true,
  masterprompt:typeof masterprompt==='string'?masterprompt.slice(0,80):null,test:test===true,
 };
}

// Leest met de sessie van de klant zelf (RLS) of de kopie mag, en de kenmerken die erbij horen. De keuze is de
// enige lezing die moet lukken; ontbreekt een kenmerk of lukt het lezen ervan niet, dan blijft het leeg.
// `lid` is wat de route al weet uit de Kompas-status (sinds 19/11/2026 heeft ook een klant in begeleiding een
// MDK’tje, en die heeft meestal geen rij in kompas_access). Zonder `lid` leest de functie de tabel zelf.
export async function leesVoorKopie(client,userId,vandaag,{lid}={}){
 const weetSoort=typeof lid==='boolean';
 const stil=async vraag=>{try{const uit=await vraag();return uit?.error?null:uit?.data??null;}catch{return null;}};
 const [keuze,kenmerken,dagen,kompas]=await Promise.all([
  stil(()=>client.from('consents').select('data,created_at').eq('user_id',userId)),
  stil(()=>client.from('klant_kenmerken').select('geslacht,geboortejaar,beroep').eq('user_id',userId).maybeSingle()),
  stil(()=>client.from('daily_logs').select('log_date,data').eq('user_id',userId).gte('log_date',dagTerug(vandaag,ANONIEM_GRENZEN.gewichtDagen)).lte('log_date',vandaag).order('log_date',{ascending:false}).limit(60)),
  weetSoort?null:stil(()=>client.from('kompas_access').select('mode,grant_status').eq('user_id',userId).maybeSingle()),
 ]);
 if(!Array.isArray(keuze)||!aiToestemmingUit(keuze).mdktje_bewaren.aan)return {aan:false};
 const gewicht=(Array.isArray(dagen)?dagen:[]).map(rij=>getal(rij?.data?.gewicht??rij?.data?.gewicht_kg)).find(kg=>kg!==null)??null;
 const klanttype=weetSoort?(lid?'Kompas-lid':'begeleiding'):kompas&&typeof kompas==='object'&&!Array.isArray(kompas)?(kompas.mode==='kompas'&&kompas.grant_status==='active'?'Kompas-lid':'begeleiding'):null;
 return {aan:true,kenmerken:kenmerken&&typeof kenmerken==='object'&&!Array.isArray(kenmerken)?kenmerken:null,gewicht,klanttype};
}
