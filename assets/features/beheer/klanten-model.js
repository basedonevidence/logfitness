// Rekenwerk voor de klantenpagina van het beheer (27/11/2026). Zonder DOM, zodat er een unittest op kan.
// Een klant heeft een zaak, hoogstens één eigen coach en nul of meer extra coaches.

const klein=tekst=>String(tekst||'').toLowerCase();

/** De klanten die bij het filter passen. coach: '' = alle, 'geen' = zonder eigen coach, anders het id van een coach
 *  (als eigen coach of als extra coach). */
export function filterKlanten(klanten,{zoek='',zaakId='',coach=''}={}){
 const z=klein(zoek).trim();
 return klanten.filter(k=>(!zaakId||k.zaakId===zaakId)
  &&(!coach||(coach==='geen'?!k.coachId:(k.coachId===coach||k.extraCoachIds.includes(coach))))
  &&(!z||klein(k.voornaam).includes(z)||klein(k.email).includes(z)));
}

/** De zaak van een selectie: het id als alle klanten in dezelfde zaak zitten, anders null. */
export function zaakVanSelectie(selectie){
 const zaken=new Set(selectie.map(k=>k.zaakId));
 return zaken.size===1?[...zaken][0]:null;
}

/** De coaches die je aan deze selectie kunt geven: accounts met de rol coach in de doelzaak. Zonder doelzaak (klanten
 *  van meerdere zaken en geen zaak gekozen) is er geen keuze. */
export function coachOpties(coaches,doelzaak){
 if(!doelzaak)return [];
 return coaches.filter(c=>c.role==='coach'&&c.zaakId===doelzaak);
}

/** Het verzoek voor de server uit wat in het venster gekozen is.
 *  zaak: '' = laten; hoofdcoach: 'laten' | 'geen' | id; extra: {coachId: 'laten'|'erbij'|'eraf'}. */
export function bouwToewijzing(selectie,{zaak='',hoofdcoach='laten',extra={}}={}){
 const verzoek={userIds:selectie.map(k=>k.id)};
 if(zaak)verzoek.zaakId=zaak;
 if(hoofdcoach==='geen')verzoek.hoofdcoach=null;else if(hoofdcoach!=='laten')verzoek.hoofdcoach=hoofdcoach;
 const erbij=Object.keys(extra).filter(id=>extra[id]==='erbij'),eraf=Object.keys(extra).filter(id=>extra[id]==='eraf');
 if(erbij.length)verzoek.extraErbij=erbij;
 if(eraf.length)verzoek.extraEraf=eraf;
 return verzoek;
}

/** Is er iets gekozen dat de server moet bewaren? */
export const heeftWijziging=verzoek=>'zaakId' in verzoek||'hoofdcoach' in verzoek||Boolean(verzoek.extraErbij?.length||verzoek.extraEraf?.length);

/** Wat de keuze betekent, in één of meer zinnen, voor boven de bewaarknop. */
export function beschrijfToewijzing(selectie,verzoek,{zaakNaam=()=>'',coachNaam=()=>''}={}){
 const n=selectie.length,wie=n===1?(selectie[0].voornaam||selectie[0].email):`${n} klanten`,ww=n===1?'krijgt':'krijgen';
 const zinnen=[];
 if(verzoek.zaakId)zinnen.push(`${wie} ${n===1?'gaat':'gaan'} naar ${zaakNaam(verzoek.zaakId)||'de gekozen zaak'}.`);
 if('hoofdcoach' in verzoek)zinnen.push(verzoek.hoofdcoach?`${wie} ${ww} ${coachNaam(verzoek.hoofdcoach)||'de gekozen coach'} als eigen coach. De vorige eigen coach ziet ${n===1?'deze klant':'deze klanten'} niet meer, tenzij hij extra coach is.`:`${wie} ${n===1?'heeft':'hebben'} daarna geen eigen coach.`);
 if(verzoek.extraErbij?.length)zinnen.push(`${verzoek.extraErbij.map(coachNaam).filter(Boolean).join(', ')} ${verzoek.extraErbij.length===1?'ziet':'zien'} ${n===1?'deze klant':'deze klanten'} voortaan ook.`);
 if(verzoek.extraEraf?.length)zinnen.push(`${verzoek.extraEraf.map(coachNaam).filter(Boolean).join(', ')} ${verzoek.extraEraf.length===1?'is':'zijn'} geen extra coach meer van ${n===1?'deze klant':'deze klanten'}.`);
 return zinnen.join(' ');
}
