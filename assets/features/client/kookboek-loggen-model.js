// Een recept uit het MDK-kookboek loggen: zuivere functies, zonder scherm en zonder netwerk.
// De recepten staan tussen de zoekresultaten van de voedingspagina (receptZoekItems); er is geen aparte knop meer.
// Het kookboek kent per recept drie porties (small, medium, large) met vaste waarden; er is geen gewicht
// en er zijn geen vezels. Een gelogd recept is daarom één item zonder gram, met de waarden van de gekozen portie.
// Taalkeuze (fase 2): de regel met de macro's en de melding gaan door t(). De titels van de recepten en de
// namen van de porties (Small, Medium, Large) komen uit het kookboek en blijven wat ze zijn; ook de naam
// waaronder een recept bewaard wordt, verandert niet.
import {t,taal} from '../../ui/taal.js';
export const PORTIES=[['small','Small'],['medium','Medium'],['large','Large']];
export const CATEGORIEEN=[['ontbijt','Ontbijt'],['lunch','Lunch'],['diner','Diner'],['snack','Snack'],['drink','Drank']];
// Loggen 2 kent vier maaltijdmomenten; een drankje hoort bij de snacks.
const MAALTIJD={ontbijt:'ontbijt',lunch:'lunch',diner:'diner',snack:'snack',drink:'snack'};
const WAARDEN=['kcal','eiwit','kh','vet'];

export const normaliseer=tekst=>String(tekst??'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/\s+/g,' ').trim();
const geldigePortie=p=>!!p&&WAARDEN.every(k=>typeof p[k]==='number'&&Number.isFinite(p[k])&&p[k]>=0);

// Wat de server stuurde, nagekeken. Een recept dat niet klopt valt weg; de rest van de lijst blijft bruikbaar.
export function leesRecepten(data){
 const lijst=Array.isArray(data?.recepten)?data.recepten:[],uit=[],gezien=new Set();
 for(const r of lijst){
  if(!r||typeof r.id!=='string'||!r.id||gezien.has(r.id)||typeof r.titel!=='string'||!r.titel.trim()||!MAALTIJD[r.categorie])continue;
  const porties=Object.fromEntries(PORTIES.filter(([naam])=>geldigePortie(r.porties?.[naam])).map(([naam])=>[naam,Object.fromEntries(WAARDEN.map(k=>[k,r.porties[naam][k]]))]));
  if(!Object.keys(porties).length)continue;
  gezien.add(r.id);uit.push({id:r.id,titel:r.titel.trim(),categorie:r.categorie,porties,zoek:normaliseer(r.titel)});
 }
 return uit;
}

export const portieNamen=recept=>PORTIES.map(([naam])=>naam).filter(naam=>recept?.porties?.[naam]);
// Het kookboek opent op medium; ontbreekt die, dan de kleinste portie die er wel is.
export const standaardPortie=recept=>recept?.porties?.medium?'medium':portieNamen(recept)[0]||null;
export const portieLabel=naam=>PORTIES.find(([n])=>n===naam)?.[1]||'';
export const maaltijdVoorCategorie=categorie=>MAALTIJD[categorie]||'snack';
// De categorie waarmee het venster opent: die van de maaltijd waar de klant op de plus tikte.
export const categorieVoorMaaltijd=maaltijd=>CATEGORIEEN.some(([c])=>c===maaltijd)?maaltijd:null;

// Zoeken op titel: elk woord moet erin staan. Een titel die met de zoektekst begint komt eerst; verder
// blijft de volgorde van het kookboek.
export function zoekRecepten(lijst,{tekst='',categorie=null}={}){
 const zoek=normaliseer(tekst),woorden=zoek?zoek.split(' '):[];
 const uit=(lijst||[]).filter(r=>(!categorie||r.categorie===categorie)&&woorden.every(w=>r.zoek.includes(w)));
 if(!zoek)return uit;
 const rang=r=>r.zoek.startsWith(zoek)?0:r.zoek.split(' ').some(deel=>deel.startsWith(woorden[0]))?1:2;
 return uit.map((r,i)=>[r,i]).sort((a,b)=>rang(a[0])-rang(b[0])||a[1]-b[1]).map(([r])=>r);
}

// Het item zoals het in nutrition_logs komt. Geen gram: de dag toont dan "1 portie". Vezels kent het kookboek niet.
export function receptItem(recept,portie){
 const p=recept?.porties?.[portie];
 if(!geldigePortie(p))throw new Error(t('Deze portie bestaat niet voor dit recept.'));
 return {name:`${recept.titel} (${portieLabel(portie)})`,kcal:p.kcal,eiwit:p.eiwit,vet:p.vet,kh:p.kh,vezels:0,source:'kookboek',confidence:'high',edited:false,sourceId:`${recept.id}:${portie}`};
}

// Eén cijfer na de komma; in het Engels met een punt.
const komma=n=>{const tekst=String(Math.round(n*10)/10);return taal()==='nl'?tekst.replace('.',','):tekst;};
export const portieRegel=p=>t('{eiwit}g eiwit · {kh}g KH · {vet}g vet',{eiwit:komma(p.eiwit),kh:komma(p.kh),vet:komma(p.vet)});

// Een recept als zoekresultaat tussen de voedingsmiddelen: dezelfde vorm als een item uit de voedingsdatabank,
// zodat food-search.js het mee rangschikt. De rij toont de standaardportie; de keuze van portie volgt na de tik.
export function receptZoekItems(recepten){
 return (recepten||[]).map(recept=>{
  const naam=standaardPortie(recept),p=recept.porties[naam];
  return {name:recept.titel,aliases:[],source:'kookboek',recept,portie:{display:portieLabel(naam)},macros:{kcal:p.kcal,eiwit:p.eiwit,vet:p.vet,kh:p.kh,vezels:0}};
 });
}

// Een recept met de gekozen portie als maaltijd voor Mijn maaltijden: één ingrediënt zonder gewicht.
export function receptMaaltijd(recept,portie){
 const {name,kcal,eiwit,vet,kh,vezels}=receptItem(recept,portie);
 return {name,items:[{name,grams:null,kcal,eiwit,vet,kh,vezels}]};
}
