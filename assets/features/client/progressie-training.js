// Progressie, Training (22/12/2026, werklijst nrs. 16 en 26, bijgestuurd door Max op 23/12): hoe vaak je per week traint, met
// je afspraak als stippellijn, en het totale volume per week. Voor een Kompas-lid staat hier ook "Mijn training-data", dat
// vroeger onder het programma stond.
import {t,meervoud} from '../../ui/taal.js';
import {dagTekst} from '../../ui/datum.js';
import {escapeHtml as e} from '../../ui/shell.js';
import {doelenVan} from '../../services/doelen-rekenen.js';
import {dagTerug} from './progressie-model.js';
import {trainingWeken} from './progressie-detail-model.js';
import {totaalVolume} from './volume-model.js';
import {groteStaven} from './progressie-grafiek.js';
import {cijfer,leeg,weekTekst} from './progressie-tekst.js';
import {paneelPlek,vulPaneel} from './progressie-paneel.js';

export async function trainingenPerWeekScherm({bron,vandaag}){
 const [overzicht,trainingen,rij,lid]=await Promise.all([bron.overzicht().catch(()=>null),bron.trainingen(),bron.doelRij().catch(()=>null),bron.kompas().catch(()=>false)]);
 const paneel=lid?paneelPlek('training'):'',klaar=(root,signal)=>{if(lid)vulPaneel(root,'training',bron,signal);};
 if(!trainingen.length)return {html:`${leeg(t('Na je eerste training zie je hier hoe vaak je per week traint.'),t('Naar je training'),'/app/programma.html')}${paneel}`,klaar};
 const weken=trainingWeken(trainingen,vandaag),dezeWeek=weken.at(-1),hoogste=Math.max(0,...weken.map(w=>w.volume)),kg=volume=>`${cijfer(volume,0)} kg`;
 // De afspraak met je coach, of hoeveel trainingen je schema telt: de server zegt welke van de twee geldt.
 const perWeek=overzicht?.kaarten?.training?.grafiek?.doel??null;
 const rand={links:dagTekst(weken[0].start,vandaag),rechts:weken.length>1?t('deze week'):''},bij=w=>weekTekst(w.start,w.huidig,vandaag);
 const aantal=groteStaven(weken.map(w=>({waarde:w.aantal,tekst:String(w.aantal),nu:w.huidig,lees:meervoud(w.aantal,'1 training','{n} trainingen'),bij:bij(w)})),{lijnen:[{waarde:perWeek,soort:'doel'}],...rand,label:`${t('Trainingen per week, de laatste {n} weken',{n:weken.length})}: ${weken.map(w=>w.aantal).join(', ')}${perWeek?`. ${t('afspraak: {n} per week',{n:cijfer(perWeek)})}`:''}`});
 const volume=groteStaven(weken.map(w=>({waarde:w.volume,nu:w.huidig,lees:kg(w.volume),bij:bij(w)})),{...rand,label:`${t('Totaal volume per week, de laatste {n} weken',{n:weken.length})}: ${weken.map(w=>kg(w.volume)).join(', ')}`});
 const volumeZin=`<p class="prog-uitleg prog-uitleg--kop">${e(dezeWeek.volume===hoogste?t('deze week {kg} kg',{kg:cijfer(hoogste,0)}):t('deze week {kg} kg, het meest was {hoogste} kg',{kg:cijfer(dezeWeek.volume,0),hoogste:cijfer(hoogste,0)}))}</p>`;
 const dertig=totaalVolume(trainingen.filter(r=>String(r.log_date)>=dagTerug(vandaag,29))),jaar=vandaag.slice(0,4),ditJaar=trainingen.filter(r=>String(r.log_date).slice(0,4)===jaar).length,doelJaar=doelenVan(rij?.data).workouts;
 const blok=(kop,beeld,zin='')=>beeld?`<section class="prog-blok"><h2 class="prog-kopje">${kop}</h2>${zin}${beeld}</section>`:'';
 return {
  html:`${blok(t('Trainingen per week'),aantal)}${blok(t('Totaal volume per week'),volume,volumeZin)}<dl class="prog-feiten">${dertig>0?`<div><dt>${t('Totaal volume, laatste 30 dagen')}</dt><dd>${e(kg(dertig))}</dd></div>`:''}<div><dt>${t('Trainingen dit jaar')}</dt><dd>${e(doelJaar?t('{n} van {doel}',{n:cijfer(ditJaar,0),doel:cijfer(doelJaar,0)}):cijfer(ditJaar,0))}</dd></div></dl>${paneel}`,
  klaar,
 };
}
