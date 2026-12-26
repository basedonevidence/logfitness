// Een dag zoals je ze zegt (22/12/2026, nr. 5 van de werklijst): "vandaag", "gisteren", "20 december", en met het
// jaar erbij als het niet dit jaar was. `dag` en `vandaag` zijn JJJJ-MM-DD. Zonder DOM.
import {t,locale} from './taal.js';
const middag=dag=>new Date(`${dag}T12:00:00Z`);
export const isDag=dag=>/^\d{4}-\d{2}-\d{2}$/.test(String(dag??''))&&!Number.isNaN(+middag(dag));
const dagEerder=dag=>new Date(+middag(dag)-86400000).toISOString().slice(0,10);
export function datumTekst(dag,vandaag){
 if(!isDag(dag))return '';
 return new Intl.DateTimeFormat(locale(),{day:'numeric',month:'long',...(String(dag).slice(0,4)===String(vandaag).slice(0,4)?{}:{year:'numeric'}),timeZone:'UTC'}).format(middag(dag));
}
export const isGisteren=(dag,vandaag)=>isDag(dag)&&isDag(vandaag)&&dag===dagEerder(vandaag);
export const dagTekst=(dag,vandaag)=>dag===vandaag?t('vandaag'):isGisteren(dag,vandaag)?t('gisteren'):datumTekst(dag,vandaag);
// De dag van een tijdstip in België.
export const dagVanTijd=iso=>{const tijd=new Date(iso);return Number.isNaN(+tijd)?'':new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Brussels',year:'numeric',month:'2-digit',day:'2-digit'}).format(tijd);};
