// Mijn maaltijden kiezen op de voedingspagina: zuivere functies, zonder scherm en zonder netwerk.
// Een bewaarde maaltijd is een naam met ingrediënten (services/meal-model.js). Bij het toevoegen aan een dag
// kiest de klant een aantal porties; elk ingrediënt schaalt mee.
import {normalizeMeal} from '../../services/meal-model.js';
import {normaliseer} from './food-search.js';
import {t,taal} from '../../ui/taal.js';

export const PORTIES=Object.freeze({min:0.25,max:4,stap:0.25,hoogste:20});
const WAARDEN=['kcal','eiwit','kh','vet','vezels'];
const rond1=n=>Math.round(n*10)/10;
// komma() is de Nederlandse schrijfwijze en gaat ook in de naam die bewaard wordt (een recept maal 1,5): die
// verandert niet met de taal. Voor wat alleen op het scherm staat, is er decimaal(): in het Engels met een punt.
export const komma=n=>String(rond1(n)).replace('.',',');
export const decimaal=n=>taal()==='nl'?komma(n):String(rond1(n));

// Wat de databank gaf, nagekeken. Een rij die niet klopt valt weg; de rest van de lijst blijft bruikbaar.
// extraZoek (fase 4): een functie die bij een rij namen de namen in de taal van de klant geeft, zodat een
// Engelstalige klant een ingrediënt uit de voedingslijst ook op zijn Engelse naam vindt. Zonder die functie is
// de zoektekst exact wat ze was.
export function leesMaaltijden(rijen,extraZoek=null){
 const uit=[];
 for(const rij of Array.isArray(rijen)?rijen:[]){
  if(!rij||rij.id==null)continue;
  let maaltijd;
  try{maaltijd=normalizeMeal(rij.data);}catch{continue;}
  const namen=[maaltijd.name,...maaltijd.items.map(item=>item.name)];
  uit.push({id:String(rij.id),naam:maaltijd.name,items:maaltijd.items,zoek:normaliseer([...namen,...(extraZoek?extraZoek(namen):[])].join(' '))});
 }
 return uit;
}

// Zoeken op de naam van de maaltijd of van een ingrediënt: elk woord moet erin staan. De volgorde blijft
// die van de bibliotheek (nieuwste eerst).
export function zoekMaaltijden(lijst,tekst=''){
 const woorden=normaliseer(tekst).split(' ').filter(Boolean);
 return (lijst||[]).filter(maaltijd=>woorden.every(woord=>maaltijd.zoek.includes(woord)));
}

export const geldigePorties=n=>typeof n==='number'&&Number.isFinite(n)&&n>0&&n<=PORTIES.hoogste;

// De totalen van de maaltijd bij een aantal porties. Een waarde die ontbreekt telt als 0.
export function maaltijdTotalen(maaltijd,porties=1){
 const som=sleutel=>(maaltijd?.items||[]).reduce((n,item)=>n+(Number(item[sleutel])||0),0)*porties;
 return {kcal:Math.round(som('kcal')),eiwit:rond1(som('eiwit')),kh:rond1(som('kh')),vet:rond1(som('vet')),vezels:rond1(som('vezels'))};
}
export const totalenRegel=totalen=>t('{eiwit}g eiwit · {kh}g KH · {vet}g vet',{eiwit:decimaal(totalen.eiwit),kh:decimaal(totalen.kh),vet:decimaal(totalen.vet)});

// De items zoals ze in nutrition_logs komen: elk ingrediënt geschaald naar het aantal porties. Een ingrediënt
// zonder gewicht (een recept uit het kookboek) krijgt het aantal porties in zijn naam, anders is op de dag
// niet te zien dat het er twee waren.
export function maaltijdItems(maaltijd,porties=1){
 if(!geldigePorties(porties))throw new Error(t('Kies een aantal porties groter dan 0.'));
 return maaltijd.items.map(item=>{
  const zonderGewicht=item.grams==null;
  const uit={name:zonderGewicht&&porties!==1?`${item.name} × ${komma(porties)}`.slice(0,200):item.name};
  if(!zonderGewicht)uit.grams=rond1(item.grams*porties);
  for(const sleutel of WAARDEN)uit[sleutel]=rond1((Number(item[sleutel])||0)*porties);
  return {...uit,source:'saved',confidence:'user',edited:porties!==1};
 });
}
