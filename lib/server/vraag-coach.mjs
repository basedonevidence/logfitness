// De coach van de klant in Jouw MDK’tje (beslissing Maxime, 28/12/2026): het MDK’tje noemt de voornaam van de eigen
// coach. Tot dan verwees het elke klant naar "Max", ook een klant van een andere coach.
//
// De masterprompt en de vaste grenzen (vraag-masterprompt.mjs) zijn geschreven met "Max" op de plaats van de coach.
// Dat blijft zo: het is Maxime zijn tekst. voorCoach() zet er de naam van de eigen coach in, vlak voor de regels naar
// de AI-dienst gaan. Heet de coach Max, dan blijft elke regel zoals ze geschreven is, op één na voor een klant in
// begeleiding: die leest "Jij wordt begeleid door Max" in plaats van "door je MDK-coach".
//
// De voornaam van de coach gaat dus mee naar de AI-dienst, zoals "Max" dat altijd deed. Naam, e-mailadres en id van de
// klant gaan nog altijd niet mee.

export const JE_COACH='je coach';

// Het naamveld van een coach bevat soms meer dan een voornaam ("Noor Peeters", "Maxime coach"). Het eerste woord telt,
// zoals in de rapportmail (report-mail.mjs). Het woord "coach" is geen naam: dat slaan we hier over. Alleen letters,
// een streepje of een weglatingsteken: zo komt er hoogstens één woord in de regels voor het model. '' = geen bruikbaar
// woord. Of het echt een voornaam is, zien we niet: "PT Noor" geeft "PT".
export function coachVoornaam(veld){
 if(typeof veld!=='string')return '';
 const woord=veld.trim().split(/\s+/).map(deel=>deel.replace(/[.,;:]+$/,'')).find(deel=>/\p{L}/u.test(deel)&&deel.toLowerCase()!=='coach')||'';
 return woord.length<=40&&/^\p{L}+(?:[-'’]\p{L}+)*$/u.test(woord)?woord:'';
}

// Twee zinnen zeggen "hij" over de coach. Van een andere coach weten we niet of dat klopt: daar staat dan geen "hij".
const HIJ=[['met Max, hij past het aan','met Max, die past het aan'],['dat beslist hij."','dat beslist Max."']];
const VASTE_TEKST='  Vaste tekst in het ',MAX=/\bMax\b/g;

// naam: undefined = de tekst zoals ze geschreven is; '' = deze klant heeft geen coach met een naam. Dan staat er
// "je coach" tussen aanhalingstekens (zo spreekt het MDK’tje de klant aan) en "zijn coach" in de regels zelf.
// De vaste tekst over privacy zegt wie de kopie zonder naam kan lezen. Dat is niet de coach maar MDK.
export function voorCoach(regels,naam){
 const bron=String(regels);if(naam===undefined)return bron;
 const vanMax=naam==='Max';
 return bron.split('\n').map(regel=>{
  if(regel.startsWith(VASTE_TEKST))return vanMax?regel:regel.replace(MAX,'MDK');
  let uit=regel;
  if(!vanMax)for(const [van,naar] of HIJ)uit=uit.replace(van,naar);
  if(naam)uit=uit.replace('begeleid door je MDK-coach."',()=>`begeleid door ${naam}."`);
  return uit.split('"').map((stuk,i)=>stuk.replace(MAX,()=>naam||(i%2?JE_COACH:'zijn coach'))).join('"');
 }).join('\n');
}

// De regels voor een klant in begeleiding zeggen "zijn coach". Deze regel erbij zegt hoe die heet. In een vaste tekst
// kan "je coach" staan, en die moet het model letterlijk teruggeven: daar geldt deze regel dus niet.
export const coachRegel=naam=>`- De coach van deze klant heet ${naam}. Gaat je antwoord over zijn coach, noem dan die voornaam en schrijf niet "je coach". Een vaste tekst geef je altijd letterlijk, ook als daar "je coach" in staat.`;

// Leest de voornaam van een coach met de servicesleutel: een klant mag het profiel van zijn coach niet lezen.
export const coachLezer=serverClient=>async coachId=>{
 const uit=await serverClient.from('profiles').select('voornaam').eq('id',coachId).maybeSingle();
 if(uit.error)throw Error('coach niet gelezen');
 return uit.data?.voornaam??null;
};
