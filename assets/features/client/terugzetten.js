// "Zet terug" bij voeding (22/12/2026, nrs. 2 en 10): wat er net bijkwam weer weghalen. Geen scherm; de wachtrij en
// de datalaag komen van buiten, zodat de tests het zonder browser draaien.
//
// Een registratie kan op drie plaatsen staan op het moment dat de klant terugzet:
// - op de server: dan wordt precies die rij verwijderd;
// - in de wachtrij op het toestel (geen verbinding): dan gaat ze daaruit en komt ze nooit bij de server;
// - onderweg, of intussen verstuurd: dan wachten we op het antwoord en verwijderen we de rij die eruit kwam.
//
// Een `toevoeging` is {sleutel, aanvraag, id, dag}: haar plaats in de wachtrij, haar aanvraagnummer (request_id),
// het nummer van de rij op de server (null zolang ze wacht) en de dag waarop ze staat.
const nietGevonden=fout=>fout?.code==='WRITE_UNCONFIRMED';

export async function haalWeg(toevoeging,{outbox,userId,verwijder,zoekRij}){
 let {id}=toevoeging;
 if(!id){
  const sleutel=outbox.key(userId,toevoeging.sleutel),wacht=()=>outbox.pending(userId).find(entry=>entry.key===sleutel&&!entry.invalid);
  if(wacht()){
   try{outbox.acknowledge(userId,sleutel);return {id:null,vanToestel:true};}
   catch(fout){
    // Ze is net onderweg. Lukt het versturen, dan staat ze op de server; lukt het niet, dan wacht ze weer.
    if(fout?.code!=='PENDING_WRITE')throw fout;
    let bewaard=null;
    try{bewaard=await outbox.retry(userId,sleutel);}catch{/* niet verstuurd */}
    try{outbox.acknowledge(userId,sleutel);}catch{/* de wachtrij ruimde ze zelf al op */}
    if(!bewaard?.id)return {id:null,vanToestel:true};
    id=bewaard.id;
   }
  }else{
   // Niet meer in de wachtrij: intussen verstuurd. Het aanvraagnummer wijst de rij aan.
   const rij=await zoekRij(toevoeging);
   if(!rij?.id)return {id:null,vanToestel:false};
   id=rij.id;
  }
 }
 // Staat de rij er al niet meer, dan is er niets terug te zetten: dat is geen fout.
 try{await verwijder(id);}catch(fout){if(!nietGevonden(fout))throw fout;}
 return {id,vanToestel:false};
}

// Opnieuw bewaren na een fout. `poging` is de mislukte poging: {inhoud, toevoeging}. Soms kwam die toch aan en ging enkel
// het antwoord verloren, of verstuurde de wachtrij ze intussen.
// - Dezelfde inhoud: staat ze al op de server, dan is `er` die rij en hoeft er niets meer verstuurd te worden.
// - Andere inhoud, want de klant paste iets aan: de mislukte poging gaat eerst weg, van het toestel en van de server.
//   `weg` is het nummer van de rij die op de server stond. Kan de app dat niet nakijken, dan gooit ze de fout door en gaat
//   er niets nieuws weg: anders staan ze straks allebei in zijn dag.
export async function naMislukt(poging,inhoud,hulp){
 if(!poging)return {er:null,weg:null};
 const {toevoeging}=poging,sleutel=hulp.outbox.key(hulp.userId,toevoeging.sleutel);
 if(poging.inhoud===inhoud)return {er:hulp.outbox.pending(hulp.userId).some(entry=>entry.key===sleutel)?null:await hulp.zoekRij(toevoeging),weg:null};
 const eerst=await haalWeg(toevoeging,hulp);
 return {er:null,weg:eerst.vanToestel?(await haalWeg(toevoeging,hulp)).id:eerst.id};
}

// Meer rijen in één keer ("Zelfde als gisteren"), de laatste eerst. Lukt er een niet, dan gaat de rest door; wat
// niet lukte komt terug, zodat de klant het nog eens kan proberen.
export async function haalAllesWeg(toevoegingen,hulp){
 const weg=[],open=[];let fout=null;
 for(const toevoeging of [...toevoegingen].reverse()){
  try{weg.push({...toevoeging,...await haalWeg(toevoeging,hulp)});}
  catch(mislukt){open.unshift(toevoeging);fout||=mislukt;}
 }
 return {weg,open,fout};
}

// De plaats in de wachtrij voor iets wat de klant toevoegt. Dezelfde inhoud opnieuw versturen na een fout moet
// dezelfde aanvraag hergebruiken (anders staat ze er twee keer); een tweede tik op + terwijl de eerste nog op
// verbinding wacht, is een tweede portie en krijgt haar eigen plaats. `mislukt` zijn de plaatsen waarvan de klant
// een foutmelding zag.
export function plaatsInWachtrij(basis,{bezet,mislukt}){
 for(let n=1;n<1000;n++){
  const plaats=n===1?basis:`${basis}-${n}`;
  if(!bezet(plaats)||mislukt.has(plaats))return plaats;
 }
 return `${basis}-${Date.now()}`;
}

// Wat er terugkomt na "Banaan verwijderd · Zet terug": hetzelfde product, op dezelfde dag en bij dezelfde maaltijd. Op
// de server wordt dat een nieuwe rij. Stond het product samen met andere in één rij, dan bestaat die rij nog, met haar
// naam; dit product komt er los naast. Een foto komt nooit mee terug: die hoort bij de rij van toen. En wat al in Mijn
// maaltijden staat, hoeft er geen tweede keer in. Een registratie die nog op verbinding wachtte, had de server nooit:
// die komt terug zoals ze was.
export function opnieuwMetItem(rij,plaats){
 const data=rij?.data,items=Array.isArray(data?.items)?data.items:[];
 if(!items[plaats])return null;
 if(rij.wacht&&items.length===1)return data;
 const {asset_id,photoPath,...rest}=data;
 if(items.length>1)delete rest.name;
 return {...rest,datum:rij.log_date||data.datum,items:[items[plaats]],photoUrl:null,remember:false};
}
