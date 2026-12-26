// De uitgerekende kaarten van versie 1.1 in de browser (22/12/2026, docs/api-app11.md): het Dagboek, Progressie, het
// eerste bericht van het MDK’tje en wat je vaak eet. De server rekent; hier staat enkel welk verzoek erbij hoort en
// welke kopie op het toestel blijft voor als er geen verbinding is (kopie.js).
//
// index.js laadt dit bestand pas als een pagina ernaar vraagt. Zonder DOM: alles komt van buiten, zodat Node het test.
import {taal as gekozenTaal} from '../ui/taal.js';
import {kaartVoorDag} from './dagboek-kaart.js';
import {etenVoorDag} from './eten-vaak.js';

// De kalenderdag van het toestel, niet die van de server: wie laat of in een ander land invult, ziet zijn eigen dag.
export const dagVanToestel=nu=>[nu.getFullYear(),nu.getMonth()+1,nu.getDate()].map(deel=>String(deel).padStart(2,'0')).join('-');

export function maakKaarten({logApi,metKopie,nu=()=>new Date(),taal=gekozenTaal}){
 const vandaag=()=>dagVanToestel(nu()),lees=(actie,vraag={})=>logApi.lees(actie,{...vraag,vandaag:vandaag(),taal:taal()});

 // Het Dagboek houdt een kopie per dag van de week, dus van de zeven bolletjes op de kaart, en de laatst geopende kaart.
 // Staat de gevraagde dag er niet bij, dan komt de kaart uit die laatste: met de juiste vragen en `afgeleid`.
 const LAATSTE='dagboek-kaart',plaats=datum=>`${LAATSTE}|${new Date(`${datum}T12:00:00Z`).getUTCDay()}`;
 const dagboekKaart=metKopie(datum=>lees('dagboek-kaart',{datum}),([datum])=>[plaats(datum),LAATSTE],
  (kaart,[datum],naam)=>naam===LAATSTE||kaart.datum===datum?kaartVoorDag(kaart,datum,vandaag()):undefined);

 // Een zin van de server staat in de taal van toen: per taal een eigen kopie.
 const progressie=actie=>metKopie(()=>lees(actie),()=>`${actie}|${taal()}`);
 const etenVaak=metKopie((datum,maaltijd)=>lees('eten-vaak',{datum,maaltijd}),([,maaltijd])=>`eten-vaak|${maaltijd}|${taal()}`,(antwoord,[datum])=>etenVoorDag(antwoord,datum));

 return {
  getDagboekKaart:(datum=vandaag())=>dagboekKaart(datum),
  // Zet enkel deze velden, leeg of null wist er een. Gooit zonder verbinding: de wachtrij van de pagina vangt dat op.
  bewaarDagboek:(datum,velden)=>logApi.dagboek(datum,velden,{taal:taal()}),
  getProgressie:progressie('progressie'),getProgressieGewicht:progressie('progressie-gewicht'),getProgressieKracht:progressie('progressie-kracht'),
  // Geen kopie: een zin over vandaag klopt morgen niet meer.
  getOpeningen:(uur=nu().getHours())=>lees('opening',{uur}),
  getEtenVaak:(datum,maaltijd)=>etenVaak(datum,maaltijd),
 };
}
