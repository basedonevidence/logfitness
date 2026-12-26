// Het keuzevenster voor de AI-functies (26/11/2026, wens Maxime): na de overstap naar Anthropic staat de AI
// standaard uit (uitdrukkelijke toestemming, DPIA M12). In plaats van een mail krijgt elke klant één keer dit venster:
// "Aanzetten" zet de fotoherkenning en Jouw MDK'tje aan, "Laat uit" zet ze uit. Beide keuzes worden bewaard
// zoals een schakelaar op Meer (een regel in consents), dus het venster komt daarna niet meer. Wie al een geldige
// keuze maakte (op Meer of met de knop in de chat), krijgt het niet. De gesprekskopie zonder naam (mdktje_bewaren)
// is een ander doel en blijft een aparte schakelaar op Meer.
// Sinds 27/11/2026 (wens van Maxime: "iedereen een pop-up zodat ze de AI-schakelaar direct aanzetten") komt het venster
// ook één keer bij wie een van de twee functies uit heeft staan en sindsdien nog niet koos: wie vroeger "nee" zei of op
// Meer iets uitzette. Wie alles aan heeft, ziet niets. Aanzetten zet aan wat uit staat; Laat uit bewaart een nieuwe nee
// voor wat uit staat en raakt niet aan wat aan staat. Daarna komt het venster niet meer (AI_RONDE in consent-model.js).
// Sinds 22/12/2026 (nr. 7 van de werklijst) komt het venster niet meer bij het openen van de app, maar op het moment dat
// de klant de AI voor het eerst nodig heeft: bij de eerste foto (of beschrijving) van eten, ook in de chat. De chat zelf
// vraagt haar toestemming in het gesprek (vraag.js), met een korte zin en de volledige uitleg hieronder achter "Lees meer".
// Wie wat gekozen heeft, de versie van de toestemming en wat er als bewijs bewaard wordt, zijn niet veranderd.
// Lukt lezen of bewaren niet, dan staat er geen keuze: de volgende keer vraagt de app het opnieuw, en de server weigert
// zonder toestemming.
import {aiKeuze,AI_RONDE} from '../features/client/consent-model.js';
import {leesAiToestemming,vergeetAiToestemming} from '../features/client/ai-toestemming.js';
import {t} from './taal.js';
import {privacyAdres} from './adressen.js';

export const VENSTER_SLEUTELS=Object.freeze(['ai_maaltijd','ai_vraag']);
// Letterlijk ook in de markup hieronder (de woordenboektest leest alleen letterlijke teksten); tests/ai-keuze.test.mjs bewaakt dat ze gelijk blijven.
export const VENSTER_TEKST='Met AI bekijkt de app je foto’s en schermafbeeldingen (maaltijden, training en gezondheidsgegevens zoals gewicht, stappen en slaap) en beantwoordt Jouw MDK’tje je vragen op basis van je logboek. Met Kompas krijg je er ook AI-advies en een schemavoorstel mee. Dat gebeurt via Claude van Anthropic (VS), zonder je naam of e-mailadres. Je kunt dit altijd wijzigen bij Meer.';
// De korte vraag in de chat (nr. 13 van de werklijst) gaat pas live als Maxime ze nagelezen heeft. Tot dan staat de
// volledige uitleg er meteen, zoals ze al live stond. Zegt Maxime ja: hier true, en ook in Toestemming.kt en
// MeerToestemming.swift.
export const KORTE_VRAAG=false;
const e=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);

// De functies waarvoor het venster nog een keuze vraagt: ze staan uit (nooit gekozen of nee) en de klant koos er
// sinds deze ronde nog niet voor.
export function teVragen(stand){
 if(!stand||VENSTER_SLEUTELS.some(k=>!stand[k]||stand[k].onbekend))return [];
 return VENSTER_SLEUTELS.filter(k=>!stand[k].aan&&!(Number(stand[k].row?.data?.ronde)>=AI_RONDE));
}
// Moet het venster komen? Alleen bij een klant met minstens één functie waarvoor nog te kiezen valt.
export function moetVragen(sessie,stand){
 return sessie?.profile?.role==='client'&&teVragen(stand).length>0;
}
// De regels die een keuze vastleggen: één per functie waarvoor gevraagd werd, net als de schakelaars.
export const keuzeRegels=(userId,aan,id=()=>crypto.randomUUID(),sleutels=VENSTER_SLEUTELS)=>VENSTER_SLEUTELS.filter(k=>sleutels.includes(k)).map(k=>({user_id:userId,data:aiKeuze(k,aan,id(),{bron:'app-keuzevenster',context:'MDK Personal Coaching · eenmalig keuzevenster',vensterTekst:VENSTER_TEKST})}));

// Vraagt de keuze als de klant ze nog niet maakte. Geeft 'ja' of 'nee' zodra hij koos, of false als er niets te vragen
// viel (al gekozen, geen klant, niet te lezen). Eén venster tegelijk, ook bij een dubbele tik.
let bezig=null;
export function vraagAiKeuze({diensten=null,doc=document}={}){
 bezig||=(async()=>{
  const d=diensten||await import('../services/index.js');
  const sessie=await d.getSession();if(!sessie?.user?.id)return false;
  const stand=await leesAiToestemming(sessie.user.id,d.listAllRecords);
  if(!moetVragen(sessie,stand))return false;
  return toon(doc,sessie,d,teVragen(stand));
 })().catch(()=>false).finally(()=>{bezig=null;});
 return bezig;
}

function toon(doc,sessie,d,sleutels){
 return new Promise(klaar=>{
  if(!doc.querySelector('link[href="/assets/ui/ai-keuze.css"]')){const stijl=doc.createElement('link');stijl.rel='stylesheet';stijl.href='/assets/ui/ai-keuze.css';doc.head.append(stijl);}
  const venster=doc.createElement('dialog');venster.className='ai-keuze';venster.id='ai-keuze';venster.setAttribute('aria-labelledby','ai-keuze-titel');
  venster.innerHTML=`<h2 id="ai-keuze-titel">${e(t('Jouw MDK’tje en AI'))}</h2><p class="ai-keuze-tekst">${e(t('Met AI bekijkt de app je foto’s en schermafbeeldingen (maaltijden, training en gezondheidsgegevens zoals gewicht, stappen en slaap) en beantwoordt Jouw MDK’tje je vragen op basis van je logboek. Met Kompas krijg je er ook AI-advies en een schemavoorstel mee. Dat gebeurt via Claude van Anthropic (VS), zonder je naam of e-mailadres. Je kunt dit altijd wijzigen bij Meer.'))}</p><a class="ai-keuze-privacy" href="${privacyAdres()}">${e(t('Privacybeleid'))}</a><p class="ai-keuze-fout" role="alert" hidden></p><div class="ai-keuze-knoppen"><button type="button" class="knop" id="ai-keuze-ja" autofocus>${e(t('Aanzetten'))}</button><button type="button" class="knop knop--stil" id="ai-keuze-nee">${e(t('Laat uit'))}</button></div>`;
  // Een keuze is verplicht: Escape sluit het venster niet.
  venster.addEventListener('cancel',ev=>ev.preventDefault());
  doc.body.append(venster);venster.showModal();
  const fout=venster.querySelector('.ai-keuze-fout'),knoppen=[...venster.querySelectorAll('button')];
  const kies=async aan=>{
   if(knoppen.some(k=>k.disabled))return;knoppen.forEach(k=>k.disabled=true);fout.hidden=true;
   try{
    for(const regel of keuzeRegels(sessie.user.id,aan,undefined,sleutels))await d.saveRecord('consents',regel);
    vergeetAiToestemming();venster.close();venster.remove();klaar(aan?'ja':'nee');
   }catch{
    knoppen.forEach(k=>k.disabled=false);fout.textContent=t('Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw.');fout.hidden=false;
   }
  };
  venster.querySelector('#ai-keuze-ja').onclick=()=>kies(true);
  venster.querySelector('#ai-keuze-nee').onclick=()=>kies(false);
 });
}
