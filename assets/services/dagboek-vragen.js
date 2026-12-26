// De extra vragen van het Dagboek (22/12/2026, versie 1.1, werklijst nrs. 15 en 24).
//
// De kaart van vandaag heeft één vraag ("Hoe voel je je vandaag?") en vier vaste rijen: slaap, stappen, gewicht en
// iets voor je coach. Al de rest is een extra vraag. Ze komt op de kaart omdat de coach ze vraagt, omdat de klant
// ze zelf aanzette, of omdat hij ze de laatste weken al vaak invulde.
//
// Hier staat welke extra vragen er zijn, in welke volgorde ze op de kaart komen, en welke velden van de check-in
// erbij horen. Zuiver: geen scherm, geen databank, geen imports. De namen op het scherm maakt de app zelf.

const v=(id,groep,velden=[id],extra={})=>Object.freeze({id,groep,velden:Object.freeze(velden),...extra});
// `groep` is het kopje onder "Wat wil je bijhouden?". `nietVoor`: niet tonen als het geslacht in "Over jou" dit is.
export const DAGBOEK_VRAGEN=Object.freeze([
 v('stemming','hoofd'),v('stress','hoofd'),
 v('inslapen','slaap'),v('doorslapen','slaap'),v('wakker','slaap'),v('slaapScore','slaap'),
 v('water','lichaam'),v('honger','lichaam'),v('spierherstel','lichaam'),v('stoelgang','lichaam',['toiletFreq','bristol']),
 v('morningWood','lichaam',['morningWood'],{nietVoor:'vrouw'}),v('cyclus','lichaam',['cyclus'],{nietVoor:'man'}),
 v('rhr','hartslag'),v('hrv','hartslag'),
 v('training','training',['training','trainingDetails']),
]);
export const DAGBOEK_VRAAG_IDS=Object.freeze(DAGBOEK_VRAGEN.map(vraag=>vraag.id));

// Elk veld dat een check-in kan dragen. De laatste zes vraagt de nieuwe kaart niet meer, maar een app van voor
// versie 1.1 vult ze nog in, en in oude dagen staan ze ook.
export const DAGBOEK_VELDEN=Object.freeze(['energie','slaap','stappen','gewicht','notities',...DAGBOEK_VRAGEN.flatMap(vraag=>vraag.velden),'helderheid','ontbijt','lunch','diner','tussendoor']);

// Een lijst zoals ze bij het account (C3) of in de doelenrij (C8) staat, opgekuist: alleen bekende vragen, elk één
// keer, in de vaste volgorde. Geen lijst is null: dan heeft er niemand gekozen. Een lege lijst is wel een keuze.
export const dagboekVragenUit=lijst=>Array.isArray(lijst)?DAGBOEK_VRAAG_IDS.filter(id=>lijst.includes(id)):null;
// Mag deze lijst zo bewaard worden: alleen bekende vragen, zonder dubbele.
export const geldigeDagboekVragen=lijst=>Array.isArray(lijst)&&lijst.every(id=>DAGBOEK_VRAAG_IDS.includes(id))&&new Set(lijst).size===lijst.length;

// Welke vragen horen bij iemand: zonder geslacht (of met een ander antwoord) blijft alles te kiezen.
export const vragenVoor=geslacht=>DAGBOEK_VRAGEN.filter(vraag=>!geslacht||vraag.nietVoor!==geslacht);

// --- de coach (C8) --------------------------------------------------------------------------------------------
// De vragen die de coach aan deze klant stelt, uit de doelenrij die vandaag geldt.
export const coachVragenVan=doelData=>dagboekVragenUit(doelData?.dagboek_vragen)??[];

// Van het blok in de klantpagina naar de nieuwe doelenversie: de gekozen vragen, en al de rest van de vorige
// versie blijft staan (zoals bewaarKeuze in beginscherm-doelen.js). Geen grens op het aantal: Max kiest vrij.
export function metCoachVragen(vorige,ids){
 if(!geldigeDagboekVragen(ids)){const fout=new Error('Kies alleen vragen uit de lijst.');fout.veld='dagboek_vragen';throw fout;}
 const uit={...(vorige||{}),dagboek_vragen:dagboekVragenUit(ids)};
 // Deze versie is van de coach, ook als de vorige van een Kompas-lid was.
 delete uit.authored_by;
 return uit;
}
