// De pagina Meer (nr. 22 van de werklijst, 22/12/2026): één rij per onderwerp. Drie onderwerpen openen als eigen deel
// van dezelfde pagina, met een eigen adres (meer.html?deel=hulp), zodat de terugknop van de telefoon werkt.
// Pure logica, zonder DOM; de opmaak staat in more.js.
import {t} from '../../ui/taal.js';
import {datumTekst,isDag,isGisteren} from '../../ui/datum.js';
import {MAIL_ADRES,privacyAdres} from '../../ui/adressen.js';
import {GESLACHTEN} from './kenmerken-model.js';

export const DELEN=Object.freeze(['hulp','over-jou','mdktje']);
export const deelAdres=deel=>`/app/meer.html?deel=${deel}`;
export function deelUit(zoek){const deel=new URLSearchParams(zoek||'').get('deel');return DELEN.includes(deel)?deel:'';}
export const deelNaam=deel=>deel==='hulp'?t('Hulp'):deel==='over-jou'?t('Over jou'):deel==='mdktje'?t('Wat het MDK’tje mag zien'):t('Meer');

// De onderregel van een rij. `undefined`: nog niet geladen, of het laden lukte niet; dan staat er waar de rij over gaat.
export function coachRegel(feedback,vandaag){
 if(feedback===undefined)return t('Berichten en je volgende stap');
 const dag=feedback?.log_date;
 if(!isDag(dag))return t('Nog geen bericht');
 return dag===vandaag?t('Laatste bericht vandaag'):isGisteren(dag,vandaag)?t('Laatste bericht gisteren'):t('Laatste bericht op {datum}',{datum:datumTekst(dag,vandaag)});
}
export function overJouRegel(kenmerken){
 if(!kenmerken)return t('Geslacht, geboortejaar, beroep');
 const geslacht=GESLACHTEN.find(([sleutel])=>sleutel===kenmerken.geslacht)?.[1];
 const deel=[geslacht?t(geslacht):'',kenmerken.geboortejaar||''].filter(Boolean).join(', ');
 return deel||kenmerken.beroep||t('Nog niets ingevuld');
}
// stand: wat aiToestemmingUit() geeft.
export function magZienRegel(stand){
 if(!stand)return t('Kies zelf wat je deelt');
 const logboek=stand.ai_vraag?.aan===true,fotos=stand.ai_maaltijd?.aan===true;
 return logboek&&fotos?t('Je logboek en je foto’s'):logboek?t('Enkel je logboek'):fotos?t('Enkel je foto’s'):t('Nu niets');
}

// De rijen in de volgorde van de schets, in drie kaarten. De zevende rij, Uitloggen, staat er los onder.
export function meerRijen({feedback,kenmerken,stand,vandaag}={}){
 return [
  [{sleutel:'coach',naam:t('Van je coach'),regel:coachRegel(feedback,vandaag),adres:'/app/feedback.html'},
   {sleutel:'hulp',naam:t('Hulp'),regel:t('Hoe werkt het, of iets werkt niet'),adres:deelAdres('hulp')}],
  [{sleutel:'over-jou',naam:t('Over jou'),regel:overJouRegel(kenmerken),adres:deelAdres('over-jou')},
   {sleutel:'mdktje',naam:t('Wat het MDK’tje mag zien'),regel:magZienRegel(stand),adres:deelAdres('mdktje')}],
  [{sleutel:'account',naam:t('Account en gegevens'),regel:t('Wachtwoord, downloaden, verwijderen'),adres:'/app/account.html'},
   {sleutel:'privacy',naam:t('Privacy'),regel:t('Wat we bewaren en hoe lang'),adres:privacyAdres()}],
 ];
}

// De vragen van Hulp uit /data/hulp.json: {versie, mail, vragen:[{nl:{v,a},en:{v,a}}]}. Een vraag zonder vertaling
// staat er in het Nederlands; een onvolledige vraag valt weg. Zonder geldig mailadres geldt dat van de privacypagina.
const tekst=waarde=>typeof waarde==='string'?waarde.trim():'';
export function leesHulp(data,taal='nl'){
 const vragen=(Array.isArray(data?.vragen)?data.vragen:[]).map(vraag=>[vraag?.[taal],vraag?.nl].find(kant=>tekst(kant?.v)&&tekst(kant?.a))).filter(Boolean).map(({v,a})=>({vraag:tekst(v),antwoord:tekst(a).split(/\n+/).map(tekst).filter(Boolean)}));
 return {vragen,mail:/^[^\s@?&]+@[^\s@?&]+\.[a-z]{2,}$/i.test(tekst(data?.mail))?tekst(data.mail):MAIL_ADRES};
}
