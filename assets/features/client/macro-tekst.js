// De macro's van een product of een maaltijd in één zin, op elk scherm dezelfde (22/12/2026, nr. 5):
// "1,3 g eiwit, 27 g koolhydraten, 0,4 g vet, 3 g vezels". Zuivere functies, zonder scherm.
import {t,taal,getal} from '../../ui/taal.js';

const rond1=n=>Math.round(n*10)/10;
// komma() is de Nederlandse schrijfwijze en gaat ook in de naam die bewaard wordt (een recept maal 1,5): die
// verandert niet met de taal. Voor wat alleen op het scherm staat, is er decimaal(): in het Engels met een punt.
export const komma=n=>String(rond1(n)).replace('.',',');
export const decimaal=n=>taal()==='nl'?komma(n):String(rond1(n));
// Kcal: een heel getal, met een punt bij duizend ("1.250 kcal"; in het Engels een komma).
export const kcalTekst=kcal=>`${getal(Math.round(Number(kcal)||0))} kcal`;

// Zonder vezels als de bron ze niet kent, zoals een recept uit het kookboek. Een waarde die ontbreekt telt als 0.
export function macroTekst(waarden,{vezels=true}={}){
 const van=sleutel=>decimaal(Number(waarden[sleutel])||0),eiwit=van('eiwit'),kh=van('kh'),vet=van('vet');
 return vezels
  ?t('{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet, {vezels} g vezels',{eiwit,kh,vet,vezels:van('vezels')})
  :t('{eiwit} g eiwit, {kh} g koolhydraten, {vet} g vet',{eiwit,kh,vet});
}
