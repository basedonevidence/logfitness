// Het eerste bericht van het MDK’tje bij een nieuw gesprek (22/12/2026, versie 1.1, werklijst nr. 7).
//
// Een voornaam, één feit van vandaag en één vraag. Vaste regels en vaste zinnen, geen AI: dat kost niets en er kan
// geen verzonnen feit in staan. De server geeft alle zinnen die nu passen, de belangrijkste eerst; de app toont de
// eerste die vandaag nog niet getoond is (elke soort hoogstens één keer per dag) en daarna altijd `later`.
//
// Zuiver: geen scherm, geen databank. Wat er in een zin staat, komt uit rijen van de klant zelf.
import {dagErbij,dagIngevuld} from './dagboek-kaart.js';
import {recordsVanTraining} from './training-rekenen.js';
import {dagOverzicht,itemsVan} from './voeding-rekenen.js';
import {actiefProgramma,volgendeWorkout} from '../features/client/today-model.js';
import {getalTekst,kap,oefenNaam,zeg} from './kaart-tekst.js';

export const OPENING_SOORTEN=Object.freeze(['nieuw','weg','getraind','gegeten','klaar','later']);
// Hoogstens zoveel tekens gaan er mee naar de chat (het veld `opening`).
export const OPENING_TEKENS=300;
// Wanneer een zin past: zoveel dagen niets zelf gelogd; zoveel kcal over; en na dit uur niet meer over eten.
export const OPENING=Object.freeze({wegDagen:7,kcalOver:150,avondUur:21});

// ---- de zinnen -----------------------------------------------------------------------------------------------------
// {naam} is de aanspreking ("Hey Sam, "); zonder voornaam valt ze weg en begint de zin met een hoofdletter.
const ZINNEN=Object.freeze({
 nieuw:['{naam}ik ben jouw MDK’tje. Ik denk mee over eten en training. Wat wil je als eerste weten?','{naam}I am your MDK’tje. I help you with food and training. What would you like to know first?'],
 weg:['{naam}fijn dat je er bent. Waar wil je vandaag mee beginnen?','{naam}good to see you. Where would you like to start today?'],
 getraind:['{naam}{training} zit erop. Wat ga je straks eten?','{naam}{training} is done. What are you going to eat later?'],
 record:['{naam}{training} zit erop, met een record op je {oefening}. Wat ga je straks eten?','{naam}{training} is done, with a record on your {oefening}. What are you going to eat later?'],
 gegeten:['{naam}je hebt vandaag nog {kcal} kcal. Zal ik iets voorstellen voor vanavond?','{naam}you have {kcal} kcal left today. Shall I suggest something for tonight?'],
 klaar:['{naam}{training} is je volgende training. Past die vandaag?','{naam}{training} is your next workout. Does it fit in today?'],
 later:['Waarmee kan ik nog helpen{achteraan}?','What else can I help you with{achteraan}?'],
});
const VELD=/\{(\w+)\}/g;
// Alleen het eerste woord, zoals in de welkomstzin van de chat (vraag-model.js). Een komma zou de zin breken.
const eersteWoord=naam=>kap(String(naam??'').replace(/[,{}]/g,' '),200).split(' ')[0].slice(0,40);
function zin(soort,taal,waarden={},voornaam=''){
 const naam=eersteWoord(voornaam),vul={...waarden,naam:naam?`Hey ${naam}, `:'',achteraan:naam?`, ${naam}`:''};
 const tekst=zeg(taal,...ZINNEN[soort]).replace(VELD,(_,veld)=>vul[veld]);
 return tekst.charAt(0).toUpperCase()+tekst.slice(1);
}

// ---- welke zinnen passen nu ------------------------------------------------------------------------------------------
const lijst=rijen=>Array.isArray(rijen)?rijen:[];
// Een record op het zwaarste gewicht zegt het meest, dan de herhalingen, dan het volume.
const VOORRANG=['gewicht','reps','volume'];
function recordNaam(records){
 for(const soort of VOORRANG){const raak=records.find(record=>record.regels.some(regel=>regel.soort===soort));if(raak)return oefenNaam(raak.naam);}
 return '';
}
const eigen=rij=>rij?.data?.logged_by!=='coach';

/**
 * `bronnen` (telkens de nieuwste eerst):
 *   trainingen   de laatste trainingen (program_id, workout_id, workout_name en logged_by volstaan)
 *   vandaagGetraind   de volledige rijen van vandaag, en `eerder`: alle trainingen, om een record te herkennen
 *   voeding      de laatste rijen (logged_by volstaat); `eten`: de volledige rijen van vandaag
 *   dagboek      de laatste check-ins; metingen: de laatste metingen
 *   doelData, programmas (volledige data van het actieve programma), voornaam
 */
export function openingenVan(bronnen,{vandaag,uur,taal='nl'}){
 const {voornaam='',doelData=null}=bronnen,uit=[],voeg=(soort,sjabloon,waarden)=>uit.push({soort,tekst:zin(sjabloon,taal,waarden,voornaam)});
 const dagboek=lijst(bronnen.dagboek).filter(rij=>dagIngevuld(rij.data)),logs=[...lijst(bronnen.trainingen),...lijst(bronnen.voeding),...lijst(bronnen.metingen),...dagboek];
 // Stappen die een telefoon vanzelf aanlevert, zijn geen log. Wat de coach invulde, is er geen van de klant zelf.
 const laatste=logs.filter(eigen).map(rij=>String(rij.log_date)).sort().at(-1);
 if(!logs.length)voeg('nieuw','nieuw');
 else if(laatste&&laatste<=dagErbij(vandaag,-OPENING.wegDagen))voeg('weg','weg');

 const getraind=lijst(bronnen.vandaagGetraind);
 if(getraind.length){
  const rij=getraind.reduce((a,b)=>Number(b.id)>Number(a.id)?b:a),record=recordNaam(recordsVanTraining(bronnen.eerder,rij));
  const training=kap(rij.data?.workout_name,60)||zeg(taal,'je training','your workout');
  voeg('getraind',record?'record':'getraind',{training,oefening:record});
 }
 const eten=lijst(bronnen.eten).filter(rij=>itemsVan(rij).length);
 if(eten.length&&uur<OPENING.avondUur){
  const {rest}=dagOverzicht(eten,doelData).stand.kcal;
  if(rest!==null&&rest>=OPENING.kcalOver)voeg('gegeten','gegeten',{kcal:getalTekst(rest,taal,0)});
 }
 if(!getraind.length){
  // Een programma zonder lijst trainingen (een kapotte rij) heeft niets dat klaarstaat.
  const programma=actiefProgramma(bronnen.programmas),volgende=Array.isArray(programma?.workouts)?volgendeWorkout(programma,lijst(bronnen.trainingen)):null;
  const training=kap(volgende?.workout_name,60);
  if(training)voeg('klaar','klaar',{training});
 }
 voeg('later','later');
 return uit;
}

// ---- terug van de app naar de chat --------------------------------------------------------------------------------------
// De app stuurt de getoonde zin mee met de eerste vraag, zodat een antwoord als "ja" begrepen wordt. De server
// aanvaardt enkel zijn eigen zinnen: zo kan niemand het MDK’tje iets laten zeggen wat het nooit zei. En de voornaam
// gaat eruit, want die gaat nooit naar de AI-dienst.
const letterlijk=tekst=>tekst.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/[’']/g,'[’\']');
const HERKEN=Object.values(ZINNEN).flat().map(sjabloon=>{
 const delen=sjabloon.split(VELD);// vaste tekst en veldnaam om beurten
 const bron=delen.map((deel,i)=>i%2===0?letterlijk(deel):deel==='naam'?'(?:Hey [^,]{1,40}, )?':deel==='achteraan'?'(?:, [^,]{1,40})?':deel==='kcal'?'[\\d.,]{1,9}':'.{1,60}').join('');
 return new RegExp(`^${bron}$`,'i');
});
/** De getoonde zin zonder de voornaam, of null als het geen zin van hierboven is. */
export function openingZonderNaam(tekst){
 if(typeof tekst!=='string'||tekst.length>OPENING_TEKENS)return null;
 const heel=tekst.replace(/\s+/g,' ').trim();
 if(!HERKEN.some(vorm=>vorm.test(heel)))return null;
 const zonder=heel.replace(/^Hey [^,]{1,40}, /,'').replace(/^(Waarmee kan ik nog helpen|What else can I help you with), [^,]{1,40}\?$/,'$1?');
 return zonder.charAt(0).toUpperCase()+zonder.slice(1);
}
