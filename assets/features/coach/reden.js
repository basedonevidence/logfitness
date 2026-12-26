// De reden in woorden (22/12/2026, nr. 20 en nr. 8): waarom een klant bij "Vraagt aandacht" staat, en wat de klant het
// laatst deed. De klantenlijst en de klantpagina lezen allebei dit bestand, zodat ze hetzelfde zeggen. Geen DOM.
//
// Beslist door Max op 22 december 2026: aandacht na 7 dagen zonder iets te loggen. Loggen is iets wat met de hand
// gebeurt, door de klant of door de coach. Stappen of slaap die het toestel zelf doorstuurt, tellen niet: anders
// lijkt iemand bezig die de app al weken niet opende.
import {sessiesPerOefening,dagTerug} from '../../services/training-rekenen.js';
import {dagenTussen,dagInZin,getalWoord} from './datum-woorden.js';

export const STIL_NA=7;           // dagen zonder iets te loggen
export const GELIJK_VANAF=4;      // zoveel trainingen na elkaar met dezelfde zwaarste set
export const GELIJK_DAGEN=28;     // zover kijken we terug: ook een oefening van één keer per week komt zo aan vier
const NOG_BEZIG=14;               // langer niet gedaan: dan zegt ze niets over nu
const LANG_STIL=30;               // langer stil dan dit: onderaan in de lijst
const SOORTEN=['training','voeding','dagboek','meting'];
const DATUM=/^\d{4}-\d{2}-\d{2}$/;
const isDatum=waarde=>typeof waarde==='string'&&DATUM.test(waarde);
const leeg=waarde=>waarde===undefined||waarde===null||String(waarde).trim()==='';

// Vulde iemand deze dagboekrij met de hand in? Een toestel schrijft enkel zijn eigen velden en laat er een merkteken
// bij achter (assets/services/gezondheid-regels.js). Staat er iets anders, of paste iemand een cijfer aan, dan wel.
const GEEN_ANTWOORD=new Set(['type','datum','_gezondheid','_migration','email','timestamp','remember']);
export function zelfIngevuld(data){
 const velden=data?._gezondheid?.velden;
 if(!velden||typeof velden!=='object')return true;
 return Object.entries(data).some(([veld,waarde])=>!GEEN_ANTWOORD.has(veld)&&!leeg(waarde)&&typeof waarde!=='object'&&velden[veld]!==String(waarde).trim());
}

// De laatste dag per soort, uit rijen die al geladen zijn.
export function logUitRijen({workouts=[],nutrition=[],daily=[],metrics=[],weekly=[]}={},vandaag){
 const laatste=(rijen,datumVan=rij=>rij.log_date)=>rijen.reduce((max,rij)=>{const datum=datumVan(rij);return isDatum(datum)&&datum<=vandaag&&(!max||datum>max)?datum:max;},null);
 const uitDagboek=daily.filter(rij=>zelfIngevuld(rij.data));
 return {
  // "Ja, krachttraining" in het dagboek telt als training, zoals overal in de app.
  training:nieuwste(laatste(workouts),laatste(uitDagboek.filter(rij=>/^ja(?:\b|,)/i.test(String(rij.data?.training||'').trim())))),
  voeding:laatste(nutrition),
  dagboek:nieuwste(laatste(uitDagboek),laatste(weekly)),
  meting:laatste(metrics),
 };
}
function nieuwste(...datums){return datums.filter(isDatum).sort().at(-1)||null;}
// Twee antwoorden samen: per soort de nieuwste dag.
export const samenLog=(a,b)=>Object.fromEntries(SOORTEN.map(soort=>[soort,nieuwste(a?.[soort],b?.[soort])]));
export const laatsteDag=log=>nieuwste(...SOORTEN.map(soort=>log?.[soort]));

export function stilTekst(dagen){
 if(dagen>=365)return 'Meer dan een jaar niets gelogd';
 if(dagen>=60)return `${Math.floor(dagen/30)} maanden niets gelogd`;
 return `${dagen} dagen niets gelogd`;
}

// Een oefening waarvan de zwaarste set al een paar trainingen na elkaar dezelfde is: zelfde kg en zelfde herhalingen.
// Enkel oefeningen met gewicht. Zijn er meerdere, dan de langste reeks, en daarna de zwaarste. De lijst en de
// klantpagina kijken even ver terug, ook al heeft de klantpagina meer geladen: zo staat er op beide hetzelfde getal.
export const gelijkVanaf=vandaag=>dagTerug(vandaag,GELIJK_DAGEN-1);
export function gelijkeOefening(rijen,vandaag){
 const van=gelijkVanaf(vandaag),nogBezig=dagTerug(vandaag,NOG_BEZIG-1);let beste=null;
 for(const oefening of sessiesPerOefening(rijen.filter(rij=>rij.log_date>=van&&rij.log_date<=vandaag))){
  const {sessies}=oefening,nu=sessies.at(-1);if(!nu||nu.datum<nogBezig||!(nu.top.kg>0))continue;
  let keer=0;
  for(let i=sessies.length-1;i>=0&&sessies[i].top.kg===nu.top.kg&&sessies[i].top.reps===nu.top.reps;i--)keer++;
  if(keer<GELIJK_VANAF)continue;
  if(!beste||keer>beste.keer||(keer===beste.keer&&nu.top.kg>beste.kg))beste={naam:oefening.naam,keer,kg:nu.top.kg};
 }
 return beste&&{naam:beste.naam,keer:beste.keer};
}
export const gelijkTekst=gelijk=>`${gelijk.naam} blijft ${getalWoord(gelijk.keer)} trainingen gelijk`;

// Hoeveel dagen iemand klant is. Zonder bruikbare datum weten we het niet: null.
function dagenKlant(client,vandaag){
 const gemaakt=client?.created_at;if(!gemaakt||!Number.isFinite(Date.parse(gemaakt)))return null;
 const dag=isDatum(gemaakt)?gemaakt:new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels'}).format(new Date(gemaakt));
 return dagenTussen(dag,vandaag);
}

// Waarom deze klant aandacht vraagt, of null.
// `bekend` is onwaar als een deel van de gegevens niet geladen is: dan zeggen we niets over stilte.
// `terug` is ingevuld als er maar zoveel dagen teruggekeken is: dan weten we niet of er ooit iets gelogd werd.
export function redenVan({client,log,gelijk=null,vandaag,bekend=true,terug=null}){
 const laatste=laatsteDag(log),dagen=laatste?dagenTussen(laatste,vandaag):null;
 if(laatste&&dagen<STIL_NA)return gelijk?{soort:'gelijk',dagen,tekst:gelijkTekst(gelijk)}:null;
 if(!bekend)return null;
 if(laatste)return {soort:'stil',dagen,tekst:stilTekst(dagen)};
 const klant=dagenKlant(client,vandaag);
 if(klant!==null&&klant<STIL_NA)return null;
 return terug?{soort:'stil',dagen:terug,tekst:`Al ${terug} dagen niets gelogd`}:{soort:'nooit',dagen:klant,tekst:'Nog niets gelogd'};
}

// Eén regel over wat de klant het laatst deed: "Trainde gisteren", "Logde vandaag eten", "Nieuw sinds deze week".
export function laatstTekst({client,log,vandaag,bekend=true,terug=null}){
 const laatste=laatsteDag(log),dagen=laatste?dagenTussen(laatste,vandaag):null;
 if(laatste&&dagen<STIL_NA){
  if(log.training&&dagenTussen(log.training,vandaag)<STIL_NA)return `Trainde ${dagInZin(log.training,vandaag)}`;
  const wanneer=dagInZin(laatste,vandaag);
  if(log.voeding===laatste)return `Logde ${wanneer} eten`;
  if(log.dagboek===laatste)return `Vulde ${wanneer} het dagboek in`;
  return `Nieuwe meting ${wanneer}`;
 }
 if(!bekend)return 'Gegevens niet geladen';
 const reden=redenVan({client,log,vandaag,terug});
 return reden?reden.tekst:'Nieuw sinds deze week';
}

// Wie eerst: wie pas stilviel, dan een oefening die gelijk blijft, dan wie al lang stil is of nooit begon. Binnen een
// groep de kortste stilte eerst: daar kan een bericht nog het meest doen.
const groep=reden=>reden.soort==='gelijk'?1:reden.dagen!==null&&reden.dagen<=LANG_STIL?0:2;
export const aandachtVolgorde=(a,b)=>groep(a.reden)-groep(b.reden)||(a.reden.dagen??Infinity)-(b.reden.dagen??Infinity)||String(a.client.voornaam||a.client.email||'').localeCompare(String(b.client.voornaam||b.client.email||''));
