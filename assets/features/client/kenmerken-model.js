// Drie kenmerken die een klant zelf invult op de pagina Meer (18/11/2026, beslissing Maxime): geslacht,
// geboortejaar en beroep. Invullen hoeft niet. Ze gaan mee met de kopie zonder naam van zijn gesprekken met het
// MDK’tje. Pure logica, zonder DOM: de browser en de server gebruiken dezelfde controle.
export const GESLACHTEN=Object.freeze([['man','Man'],['vrouw','Vrouw'],['anders','Anders']]);
export const KENMERK_GRENZEN=Object.freeze({beroepTekens:60,minLeeftijd:14,maxLeeftijd:100});
const leeg=waarde=>waarde==null||String(waarde).trim()==='';

// Kijkt na wat de klant invulde. Geeft {ok:true,rij} met lege velden als null, of {ok:false,fout}.
export function geldigeKenmerken(invoer,jaarNu=new Date().getFullYear()){
 const bron=invoer&&typeof invoer==='object'?invoer:{};
 const geslacht=leeg(bron.geslacht)?null:String(bron.geslacht).trim().toLowerCase();
 if(geslacht!==null&&!GESLACHTEN.some(([sleutel])=>sleutel===geslacht))return {ok:false,fout:'Kies een geslacht uit de lijst.'};
 let geboortejaar=null;
 if(!leeg(bron.geboortejaar)){
  const tekst=String(bron.geboortejaar).trim();
  geboortejaar=/^\d{4}$/.test(tekst)?Number(tekst):NaN;
  if(!Number.isInteger(geboortejaar)||jaarNu-geboortejaar<KENMERK_GRENZEN.minLeeftijd||jaarNu-geboortejaar>KENMERK_GRENZEN.maxLeeftijd)return {ok:false,fout:'Vul je geboortejaar in met vier cijfers, bijvoorbeeld 1990.'};
 }
 const beroep=leeg(bron.beroep)?null:String(bron.beroep).replace(/\s+/g,' ').trim();
 if(beroep!==null&&beroep.length>KENMERK_GRENZEN.beroepTekens)return {ok:false,fout:`Hou je beroep onder ${KENMERK_GRENZEN.beroepTekens} tekens.`};
 return {ok:true,rij:{geslacht,geboortejaar,beroep}};
}

// De leeftijd in jaren uit het geboortejaar. Zonder geboortedag is dat op een jaar na juist.
export function leeftijdUit(geboortejaar,jaarNu=new Date().getFullYear()){
 const jaar=Number(geboortejaar),leeftijd=jaarNu-jaar;
 return Number.isInteger(jaar)&&leeftijd>=KENMERK_GRENZEN.minLeeftijd&&leeftijd<=KENMERK_GRENZEN.maxLeeftijd?leeftijd:null;
}
