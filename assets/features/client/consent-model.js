// Based on v1 consent.html + Code.gs handleConsentSubmission; see account-consent-source.md.
export const CONSENT_VERSION='2026-09-09-v2-draft';
export const SOURCE_VERSION='2026-06-10-draft';
// Deze twee teksten veranderen enkel op het woord van Max: het is wat klanten goedkeuren. Een versie in gewone woorden
// (nr. 22 van de werklijst) ligt klaar in de geschiedenis van dit bestand. Elke registratie bewaart in scope_text de tekst
// die er op dat moment stond.
export const CONSENT_SCOPES=[
 {key:'consent_1',title:'Gegevens voor je coaching',text:'Mijn coach mag mijn voedings-, trainings-, gewichts-, slaap- en welzijnsgegevens, waaronder gezondheidsgegevens, gebruiken voor mijn coaching. Hieronder valt computerondersteuning met AI voor samenvattingen en aandachtspunten. Mijn coach bepaalt de opvolging.'},
 {key:'consent_2_export',title:'Gegevens voor systeemverbetering',text:'MDK Coaching BV mag een gepseudonimiseerde kopie van mijn logs gebruiken voor verbetering van het coachingsysteem en algemene statistieken. Deze kopie bevat geen naam, e-mailadres, telefoonnummer, foto’s of vrije tekst. Alleen mijn coach kan de code aan mij koppelen. Deze keuze staat los van mijn coaching.'},
];
export function consentState(rows){
 return Object.fromEntries(CONSENT_SCOPES.map(({key})=>{
  const at=rows.findIndex(row=>['ja','nee'].includes(row.data?.[key]));
  if(at<0)return [key,{value:null,label:'Je koos nog niet',row:null}];
  const row=rows[at],value=row.data[key];
  const withdrawn=value==='nee'&&(row.data?.withdrawn_scopes?.includes(key)||rows.slice(at+1).some(old=>old.data?.[key]==='ja'));
  return [key,{value,label:value==='ja'?'Toegestaan':withdrawn?'Ingetrokken':'Niet toegestaan',row}];
 }));
}
export function consentEvent(choices,state,eventId){
 for(const {key} of CONSENT_SCOPES)if(!['ja','nee'].includes(choices[key]))throw Error('Kies voor beide onderwerpen of je toestemming geeft.');
 return {type:'consent',...Object.fromEntries(CONSENT_SCOPES.map(({key})=>[key,choices[key]])),versie:CONSENT_VERSION,source_versie:SOURCE_VERSION,bron:'app-account',client_event_id:eventId,withdrawn_scopes:CONSENT_SCOPES.filter(({key})=>state[key]?.value==='ja'&&choices[key]==='nee').map(({key})=>key),context:'MDK Personal Coaching · accountinstellingen',scope_text:Object.fromEntries(CONSENT_SCOPES.map(({key,text})=>[key,text]))};
}

// Toestemmingen voor de AI-functies van de klant zelf (13/11/2026). Ze staan als schakelaars op de pagina Meer.
// Een keuze is, net als de toestemmingen hierboven, een regel in `consents` die nooit overschreven wordt: de
// recentste telt. De tekst van een onderwerp is precies wat de klant naast de schakelaar leest.
// Sinds 26/11/2026 (overstap naar Anthropic, DPIA): standaard UIT. Gezondheidsgegevens vragen een uitdrukkelijke
// toestemming (art. 9 AVG): de klant zet de functie zelf aan. Een keuze van voor de overstap noemde nog OpenAI of
// DeepSeek en telt niet voor de onderwerpen die nu naar Anthropic gaan (MIN_AI_VERSIE).
export const AI_VERSIE='2026-11-26-anthropic';
// De ronde van het keuzevenster (27/11/2026, wens van Maxime): elke keuze draagt sindsdien `ronde`. Wie een functie
// uit heeft staan en sinds deze ronde nog niet koos, krijgt het venster één keer opnieuw (assets/ui/ai-keuze-eens.js).
// Dit is geen versie van de toestemming: een eerdere ja blijft gewoon gelden.
export const AI_RONDE=2;
export const MIN_AI_VERSIE=Object.freeze({ai_maaltijd:'2026-11-26-anthropic',ai_vraag:'2026-11-26-anthropic'});
export const AI_SCOPES=[
 // Sinds 25/11/2026 dekt deze schakelaar ook een foto die de klant naar het MDK’tje stuurt (toestel, oefening,
 // lichaam): de tekst zegt dat nu, en de versie hierboven is mee verhoogd. De sleutel blijft `ai_maaltijd`.
 // Sinds 27/11/2026 noemt de tekst ook schermafbeeldingen van andere apps en gezondheidsgegevens (mdktje-scherm.js)
 // en de dienst bij naam. De versie is daarvoor niet verhoogd: een eerdere keuze blijft gelden (beslissing voor Maxime).
 {key:'ai_maaltijd',title:'AI bekijkt mijn foto’s en schermafbeeldingen (via Anthropic, VS)'},
 // Sinds 19/11/2026 heeft elke klant een MDK’tje: de twee schakelaars hieronder staan dus bij elke klant.
 // Sinds 16/12/2026 vragen ook het AI-advies en het schemavoorstel van Kompas deze toestemming, en noemt de tekst het
 // advies. De versie is niet verhoogd: een eerdere ja blijft gelden (te bevestigen door Maxime).
 {key:'ai_vraag',title:'MDK’tje (ook voor mijn coach) en AI-advies gebruiken mijn logboek (Anthropic, VS)'},
 // Sinds 18/11/2026 (beslissing Maxime): een kopie van de gesprekken zonder naam, om het MDK’tje te verbeteren.
 // De server maakt die kopie alleen als deze schakelaar aan staat (lib/server/vraag-anoniem.mjs).
 {key:'mdktje_bewaren',title:'MDK bewaart mijn gesprekken met Jouw MDK’tje zonder mijn naam'},
];
// De stand per onderwerp uit de regels van de klant, de recentste eerst. Zonder (geldige) keuze: uit.
const geldigVoor=(row,key)=>!MIN_AI_VERSIE[key]||String(row?.data?.versie||'')>=MIN_AI_VERSIE[key];
export function aiToestemming(rows){
 const lijst=Array.isArray(rows)?rows:[];
 return Object.fromEntries(AI_SCOPES.map(({key})=>{
  const row=lijst.find(r=>['ja','nee'].includes(r?.data?.[key])&&geldigVoor(r,key))||null;
  return [key,{aan:row?row.data[key]==='ja':false,gekozen:Boolean(row),row}];
 }));
}
// Zelfde, voor regels in willekeurige volgorde (zo leest de server ze).
export const aiToestemmingUit=rows=>aiToestemming(Array.isArray(rows)?[...rows].sort((a,b)=>String(b?.created_at||'').localeCompare(String(a?.created_at||''))):[]);
// De regel die een keuze vastlegt.
// bron en context: waar de klant koos (standaard de schakelaar op Meer; ook het eenmalige keuzevenster, 26/11/2026).
export function aiKeuze(key,aan,eventId,{bron='app-meer',context='MDK Personal Coaching · Meer',vensterTekst=null}={}){
 const scope=AI_SCOPES.find(s=>s.key===key);
 if(!scope||typeof aan!=='boolean')throw Error('Deze keuze kan niet worden opgeslagen.');
 return {type:'ai-toestemming',[key]:aan?'ja':'nee',versie:AI_VERSIE,ronde:AI_RONDE,bron,standaard:'uit',client_event_id:eventId,context,scope_text:{[key]:scope.title},...(vensterTekst?{venster_tekst:vensterTekst}:{})};
}
