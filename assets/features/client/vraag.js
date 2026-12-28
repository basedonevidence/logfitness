import {requireSession,askQuestion,questionStatus,getTargets,listPrograms,listAllRecords,saveKompasTargets,saveKompasProgram,listChats,getChat,saveChat,deleteChat,saveRecord,getOpeningen} from '../../services/index.js';
import {dagVanToestel} from '../../services/kaarten.js';
import {AI_SCOPES,aiKeuze} from './consent-model.js';
import {eisFotoAi,vergeetAiToestemming} from './ai-toestemming.js';
import {VENSTER_TEKST,KORTE_VRAAG} from '../../ui/ai-keuze-eens.js';
import {mountShell,renderError} from '../../ui/shell.js';
import {vloeiWissel} from '../../ui/vloei.js';
import {t,locale} from '../../ui/taal.js';
import {privacyAdres} from '../../ui/adressen.js';
import {vertaalVasteTekst} from './vaste-tekst.js';
import {antwoordInTaal} from './vraag-taal.js';
import {leesVraag,knipGesprek,leesBewaard,leesBewaardId,bewaarbaar,vraagPlaats,veegMag,welkomBericht,WELKOM_MERK,INGEKORT_NOTITIE,gesprekTitel,voorOpslag,uitOpslag,gesprekDatum,restTekst,nieuwBijOpenen,kiesOpening,leesGetoond,metGetoond,openingBijVraag,OPENING_MERK,VRAAG_GRENZEN} from './vraag-model.js';
import {doelenInvoer,doelenOngewijzigd,geldigVoorstel} from './mdktje-voorstel.js';
import {mdktjeSpeler,mdktjeHtml,kleinStand} from '../../ui/mdktje.js';
import {geldigeActie,ACTIE_ZIN} from './mdktje-actie.js';
import {kaartVan} from './mdktje-training.js';
import {overnameKaart} from './mdktje-overname.js';
import {createMealTextFlow} from './meal-text-flow.js';
import {MEAL_LABELS} from './meal-review-model.js';
import {createPhotoFlow} from './photo-flow.js';
import {verkleinFoto} from './foto-klein.js';
import {FOTO_TEKST,FOTO_GRENZEN,leesFotoInfo} from './mdktje-foto.js';

// Jouw MDK’tje (eerder "Vraag je raak"): een chat met het MDK’tje. Alleen een titel met het gesprek eronder, op
// één scherm. Het botje staat naast de titel en bij elk antwoord; terwijl het antwoord onderweg is, denkt het na.
// Het MDK’tje kan een aanpassing voorstellen aan de voedingsdoelen of aan een eigen Kompas-schema: de kaart met
// de knop Toepassen staat dan in het antwoord, en pas die tik wijzigt iets (langs de gewone weg van de app).
// De ingang is een tegel op het beginscherm van elke klant, en voor een Kompas-lid ook een link in het
// Kompas-gedeelte (kop van het datapaneel en de Kompas-pagina); geen tab in het menu. De pagina hoort bij het
// tabblad Vandaag, zoals de andere pagina's achter een kaart van het beginscherm. Het gesprek staat alleen in deze
// browser (hoogstens een dag, en weg bij uitloggen); naar de server gaat alleen de tekst ervan.
// Sinds 19/11/2026 is de chat er voor elke klant (beslissing Maxime). Een voorstel met de knop Toepassen krijgt
// alleen een Kompas-lid: voor een klant in begeleiding stuurt de server er nooit een mee.
// Het scherm staat vast: de pagina zelf kan niet scrollen, meeveren of verschuiven (zie vraag.css).
document.documentElement.classList.add('vraag-vast');
await mountShell({active:'vandaag'});
const main=document.querySelector('main'),root=document.getElementById('content'),kop=main.querySelector('.vraag-kop'),nieuw=document.getElementById('vraag-nieuw'),knopGesprekken=document.getElementById('vraag-gesprekken');
// Koos de klant Engels, dan krijgt de vaste tekst van de pagina (titel, knoppen naast de titel) hier haar vertaling.
// Alle tekst hieronder gaat door t(): in het Nederlands geeft die exact de Nederlandse tekst terug. Niet vertaald:
// wat de klant typte, de titel van een gesprek (zijn eerste vraag), wat het MDK’tje antwoordt en de namen van
// schema's, workouts en oefeningen op een voorstel.
vertaalVasteTekst(document,[main]);
let sleutel=null,gebruiker=null,sessieNu=null,isKlant=false,berichten=[],sinds=Date.now(),bezig=false,beschikbaar=true,getoond=0,wachtGetoond=false;
// Kan deze gebruiker een voorstel krijgen? Alleen een Kompas-lid; de server zegt het bij de status.
let magVoorstel=false;
// Gesprekken (17/11/2026): elk gesprek met een vraag van de klant staat ook in de databank, zodat hij het terugvindt
// onder Gesprekken, op elk toestel. `gesprek` is het gesprek dat nu open staat (zijn id in de databank, of nog geen);
// `gesprekken` is de lijst, of null als die niet te lezen is: dan werkt de chat zoals vroeger, alleen in deze browser.
// `rest` is hoeveel vragen er vandaag nog kunnen, of null als de server het niet meldt.
let gesprek={id:null},gesprekken=null,paneelOpen=false,rest=null,rij=Promise.resolve();
// Het botje naast de titel: altijd aanwezig. Zijn basis volgt het gesprek: hij denkt na zolang een antwoord
// onderweg is, leest mee terwijl de klant typt, en staat anders in zijn rust. Daarbovenop speelt hij één keer een
// animatie bij wat er gebeurt: zwaaien bij het openen, praten bij een antwoord, een lampje bij een voorstel, een
// vinkje na Toepassen, schouders ophalen als het antwoord niet doorkomt.
const kopBotje=mdktjeSpeler({grootte:44});document.getElementById('vraag-botje')?.replaceChildren(kopBotje.element);
// Tijdens het welkom van de eerste keer denkt alleen het kleine figuurtje bij het bericht na; dat in de kop zwaait.
let welkomBezig=false;
const botjeBasis=()=>bezig&&!welkomBezig?'denkt':root.querySelector('#vraag-tekst')?.value.trim()?'typen':'rust';
// Een toestel waar de vinger de aanwijzer is, toont bij het typen een toetsenbord op het scherm.
const AANRAKING=window.matchMedia?.('(pointer:coarse)').matches===true;
let rustTop=null,focusSinds=null,peil=null,gezet='',naarBoven=0;

const opslag=()=>{try{return window.localStorage;}catch{return null;}};
function bewaarHier(){try{if(!sleutel)return;if(berichten.length)opslag()?.setItem(sleutel,bewaarbaar(berichten,sinds,gesprek.id));else opslag()?.removeItem(sleutel);}catch{/* opslag vol of geblokkeerd: het gesprek blijft dan alleen in beeld */}}
function bewaar(){bewaarHier();naarDatabank();}
// Het gesprek gaat na elk antwoord (en na Toepassen of Niet nu) naar de databank. De opdrachten lopen na elkaar,
// elk voor zijn eigen gesprek: wie meteen een nieuw gesprek begint, verliest het vorige niet. Lukt het bewaren
// niet, dan blijft het gesprek in deze browser staan en probeert de volgende wijziging het opnieuw.
function naarDatabank(){
 if(gesprekken===null)return;
 const inhoud=voorOpslag(berichten),titel=gesprekTitel(berichten),dit=gesprek;
 if(!inhoud||!titel)return;
 rij=rij.then(async()=>{
  dit.id=await saveChat({id:dit.id,titel,berichten:inhoud});
  gesprekken=[{id:dit.id,titel,updated_at:new Date().toISOString()},...gesprekken.filter(g=>g.id!==dit.id)];
  if(dit===gesprek){bewaarHier();tekenKop();}
 }).catch(()=>{/* blijft in deze browser */});
}
function el(tag,klasse,tekst){const n=document.createElement(tag);if(klasse)n.className=klasse;if(tekst!==undefined)n.textContent=tekst;return n;}

// Eén scherm: het hoofdvak krijgt precies de hoogte die overblijft; het gesprek scrolt in zijn eigen vak.
// Bij het typen ligt het vak als vaste laag op het zichtbare deel van het venster, over merkbalk en menu heen,
// zodat titel, gesprek en invoer samen boven het toetsenbord staan, hoe ver iOS het beeld ook opschuift.
// De maten voor de rust komen van de pagina zelf en niet van het venster: de body staat vast op het venster
// (vraag.css), dus zijn hoogte is de hoogte waar ook het menu onderaan tegen staat.
// Ook een veld in het gesprek zelf telt (de sets van een training): dan staat het scherm boven het toetsenbord.
const inGesprek=doel=>Boolean(doel?.matches?.('#vraag-lijst input'));
const veldActief=()=>document.activeElement?.id==='vraag-tekst'||inGesprek(document.activeElement);
function maten(){
 const vv=window.visualViewport,nav=document.querySelector('.mdk-navigation'),venster=document.body.offsetHeight||window.innerHeight;
 // De plaats in rust is alleen te meten als het vak niet als vaste laag over het scherm ligt.
 if(!main.classList.contains('vraag-scherm--toetsenbord'))rustTop=main.offsetTop;
 const balk=document.querySelector('.mdk-brandbar');
 return {vensterHoogte:venster,zichtbareHoogte:vv?.height??venster,zichtbareTop:vv?.offsetTop??0,schaal:vv?.scale??1,mainTop:rustTop??(balk?balk.offsetTop+balk.offsetHeight:0),
  // Het menu als balk onderaan; een zijbalk (hoog) neemt onderaan niets weg.
  menuHoogte:nav&&nav.offsetHeight<venster/2?nav.offsetHeight:0,veldActief:veldActief(),aanraking:AANRAKING,sindsFocusMs:focusSinds===null?Infinity:performance.now()-focusSinds};
}
function zet(plaats){
 const stand=`${plaats.toetsenbord}|${plaats.top}|${plaats.hoogte}|${plaats.krap}`;
 if(stand===gezet)return false;
 gezet=stand;
 main.classList.toggle('vraag-scherm--toetsenbord',plaats.toetsenbord);
 main.classList.toggle('vraag-scherm--krap',plaats.krap);
 main.style.top=plaats.toetsenbord?`${plaats.top}px`:'';
 main.style.height=`${plaats.hoogte}px`;
 return true;
}
function pasHoogte(){
 let m=maten(),plaats=vraagPlaats(m),anders=zet(plaats);
 // Terug in rust is de plaats onder de merkbalk pas na het zetten opnieuw te meten.
 if(!plaats.toetsenbord&&main.offsetTop!==m.mainTop){m=maten();plaats=vraagPlaats(m);anders=zet(plaats)||anders;}
 // In rust hoort het beeld bovenaan te staan. iOS laat het na het toetsenbord soms verschoven staan: dan gaat
 // het terug naar boven. Hoogstens een paar keer per keer typen, zodat dit nooit tegen iOS in blijft duwen.
 if(plaats.toetsenbord)naarBoven=0;
 else if(!m.veldActief&&naarBoven<3&&Math.abs(m.schaal-1)<=0.01&&(window.scrollY||m.zichtbareTop)){naarBoven++;try{window.scrollTo(0,0);}catch{/* blijft dan staan */}}
 // Alleen als het vak echt veranderde, springt het gesprek naar het laatste bericht: wie tijdens het typen
 // terugleest, wordt niet telkens naar onder getrokken.
 if(anders)naarOnder();
}
// Wie een set invult, houdt dat veld in beeld; anders springt het gesprek naar het laatste bericht.
function naarOnder(){const lijst=root.querySelector('#vraag-lijst');if(!lijst)return;if(inGesprek(document.activeElement)){document.activeElement.scrollIntoView({block:'nearest'});return;}lijst.scrollTop=lijst.scrollHeight;}

const getalTekst=n=>n===null||n===undefined?t('geen'):new Intl.NumberFormat(locale(),{maximumFractionDigits:1}).format(n);
const STAND_TEKST={toegepast:t('Toegepast.'),geweigerd:t('Niet toegepast.'),verouderd:t('Niet meer geldig: er is intussen iets gewijzigd. Vraag het opnieuw.')};

// Een voorstel toepassen: langs dezelfde weg als wanneer de klant het zelf in de app aanpast. Eerst nakijken of
// de doelen of het schema nog zijn zoals toen het voorstel gemaakt werd; anders is het voorstel verouderd.
async function pasToe(voorstel){
 if(voorstel.soort==='doelen'){
  const nu=await getTargets(gebruiker);
  if(!doelenOngewijzigd(voorstel,nu?.data))return 'verouderd';
  await saveKompasTargets(doelenInvoer(voorstel,nu?.data));
  return 'toegepast';
 }
 const laatste=(await listPrograms(gebruiker)).find(rij=>rij.data?.program_id===voorstel.programma_id);
 if(!laatste||laatste.id!==voorstel.basis_id)return 'verouderd';
 // Dezelfde code bij een nieuwe poging, zodat een verloren antwoord geen tweede versie oplevert.
 voorstel.request_id??=crypto.randomUUID();
 await saveKompasProgram({...structuredClone(voorstel.programma),request_id:voorstel.request_id});
 return 'toegepast';
}

// De kaart van een voorstel in het antwoord: wat er verandert, waarom, en de knop Toepassen.
function voorstelKaart(voorstel){
 const kaart=el('section','vraag-voorstel');kaart.dataset.stand=voorstel.stand||'open';kaart.dataset.soort=voorstel.soort;
 kaart.append(el('p','vraag-voorstel-kop',voorstel.soort==='doelen'?t('Voorstel: voedingsdoelen'):t('Voorstel: {schema}, {workout}',{schema:voorstel.schema,workout:voorstel.workout})));
 const lijst=el('ul','vraag-voorstel-regels');
 for(const regel of voorstel.regels){
  const li=el('li');
  if(voorstel.soort==='doelen')li.append(el('span','vraag-voorstel-naam',t(regel.label)),el('span','vraag-voorstel-waarde',`${getalTekst(regel.van)} → ${getalTekst(regel.naar)} ${regel.eenheid}`));
  else li.append(el('span','vraag-voorstel-naam',regel.vervangen_door?`${regel.oefening} → ${regel.vervangen_door}`:regel.oefening),el('span','vraag-voorstel-waarde',regel.vervangen_door&&regel.van===regel.naar?regel.naar:`${regel.van} → ${regel.naar}`));
  lijst.append(li);
 }
 kaart.append(lijst);
 if(voorstel.reden)kaart.append(el('p','vraag-voorstel-reden',voorstel.reden));
 const melding=el('p','vraag-voorstel-stand');melding.setAttribute('role','status');
 if(voorstel.stand&&voorstel.stand!=='open'){melding.textContent=STAND_TEKST[voorstel.stand]||'';kaart.append(melding);return kaart;}
 const knoppen=el('div','vraag-voorstel-knoppen'),ja=el('button','vraag-voorstel-ja',t('Toepassen')),nee=el('button','vraag-voorstel-nee',t('Niet nu'));
 ja.type='button';nee.type='button';ja.onmousedown=houFocus;nee.onmousedown=houFocus;
 const klaar=stand=>{voorstel.stand=stand;if(stand!=='open')delete voorstel.programma;bewaar();teken();};
 ja.onclick=async()=>{
  if(ja.disabled)return;ja.disabled=true;nee.disabled=true;ja.textContent=t('Bezig…');melding.textContent='';melding.classList.remove('vraag-voorstel-stand--fout');
  try{const stand=await pasToe(voorstel);klaar(stand);if(stand==='toegepast')kopBotje.speel('toegepast');}
  catch(error){ja.disabled=false;nee.disabled=false;ja.textContent=t('Toepassen');melding.textContent=t(error?.message)||t('Toepassen is niet gelukt. Probeer opnieuw.');melding.classList.add('vraag-voorstel-stand--fout');}
 };
 nee.onclick=()=>klaar('geweigerd');
 knoppen.append(ja,nee);kaart.append(knoppen,melding);
 return kaart;
}

// --- Loggen via de chat (24/11/2026) ---------------------------------------------------------------------------------
// Voeding: het MDK’tje zet klaar wat de klant zei; het blad van "Voeding beschrijven" toont de producten met hun
// gram. Pas "Toevoegen aan dag" in dat blad zet iets in het logboek. Het blad onthoudt bij welke kaart het hoort: opent de
// klant intussen een andere, dan komt wat bewaard is toch op de juiste kaart te staan.
let blad=null;
// Wat er gebeurt als de klant in een van de twee bladen (beschrijving of foto) op "Toevoegen aan dag" tikte.
async function voedingGelogd(bewaard,actie){
 if(!actie||!bewaard)return;
 const som=veld=>(Array.isArray(bewaard.items)?bewaard.items:[]).reduce((totaal,item)=>totaal+(Number(item[veld])||0),0);
 Object.assign(actie,{stand:'gelogd',resultaat:{naam:String(bewaard.name||'').slice(0,200),maaltijd:bewaard.maaltijd,kcal:Math.round(som('kcal')),eiwit:Math.round(som('eiwit'))}});
 bewaar();teken();kopBotje.speel('toegepast');
}
function voedingBlad(){
 blad??=createMealTextFlow({session:sessieNu,onSaved:(bewaard,_,actie)=>voedingGelogd(bewaard,actie),onFout:toonFout});
 return blad;
}
// --- Een foto doorsturen (24/11/2026, mdktje-foto.js) -------------------------------------------------------------
// `bijlage` is de foto die klaarstaat om te versturen. Een foto van eten gaat naar het gewone blad van een
// maaltijdfoto (upload, herkenning, porties nakijken); dat blad hangt aan een knop die de klant niet ziet.
// De foto zelf staat alleen zolang deze pagina open is in het gesprek; bewaard wordt alleen de beschrijving.
let bijlage=null,fotoKan=false,fotoBlad=null,fotoKaart=null,laatsteFoto=null;
const fotoBeelden=new WeakMap();
const CAMERA='<svg aria-hidden="true" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h3l2-3h6l2 3h3v14H4z"/><circle cx="12" cy="13" r="4"/></svg>';
function fotoBladVan(){
 if(fotoBlad)return fotoBlad;
 const vak=el('div'),knop=el('button');vak.hidden=true;knop.type='button';vak.append(knop);document.body.append(vak);
 fotoBlad=createPhotoFlow({session:sessieNu,trigger:knop,onSaved:bewaard=>voedingGelogd(bewaard,fotoKaart),onFout:toonFout});
 return fotoBlad;
}
function wisBijlage(){if(bijlage?.url)URL.revokeObjectURL(bijlage.url);bijlage=null;}
function tekenBijlage(){
 const strook=root.querySelector('#vraag-bijlage'),knop=root.querySelector('#vraag-foto');if(!strook)return;
 knop.hidden=!fotoKan;knop.disabled=bezig;
 strook.hidden=!bijlage||paneelOpen;
 if(!bijlage){strook.replaceChildren();return;}
 if(strook.dataset.url===bijlage.url)return;
 strook.dataset.url=bijlage.url;
 const beeld=el('img','vraag-bijlage-beeld');beeld.src=bijlage.url;beeld.alt=t('Je foto');
 const weg=el('button','vraag-bijlage-weg','×');weg.type='button';weg.setAttribute('aria-label',t('Foto weghalen'));weg.onmousedown=houFocus;
 weg.onclick=()=>{wisBijlage();teken();};
 strook.replaceChildren(beeld,el('span','vraag-bijlage-tekst',t('Foto klaar. Typ er een vraag bij of verstuur.')),weg);
}
async function kiesFoto(bestand){
 if(!bestand||bezig)return;toonFout('');
 try{
  // De eerste foto: mag de AI foto's bekijken? Wie dat nog nooit koos, krijgt eerst het venster met de uitleg
  // (22/12/2026). Zonder ja komt de foto niet klaar te staan en gaat ze nergens heen.
  await eisFotoAi(gebruiker,listAllRecords);
  let klein=await verkleinFoto(bestand,{langsteZijde:FOTO_GRENZEN.langsteZijde});
  // Blijft de foto te groot voor één verzoek, dan nog een maat kleiner.
  if(klein.dataUrl.length>FOTO_GRENZEN.maxTekens)klein=await verkleinFoto(bestand,{langsteZijde:1000,kwaliteit:0.7});
  if(klein.dataUrl.length>FOTO_GRENZEN.maxTekens)throw Error(t('Deze foto is te groot. Kies een andere foto.'));
  wisBijlage();bijlage={...klein,url:URL.createObjectURL(klein.bestand)};teken();
 }catch(error){toonFout(error.message);}
}
function openVoeding(actie){
 if(actie.foto){
  const fotoblad=fotoBladVan();
  // Loopt er nog iets met een foto, dan toont het blad eerst dat; deze kaart blijft klaarstaan.
  if(fotoblad.bezig()){fotoblad.hervat();return;}
  fotoKaart=actie;
  if(laatsteFoto?.actie===actie&&!laatsteFoto.gestart){laatsteFoto.gestart=true;fotoblad.verwerkBestand(laatsteFoto.bestand);return;}
  // De foto staat nog klaar in het blad (de klant sloot het zonder toe te voegen): dan gaat het daar verder.
  if(!fotoblad.hervat()){actie.stand='gesloten';bewaar();teken();toonFout(t('Deze foto staat niet meer klaar. Stuur ze opnieuw.'));}
  return;
 }
 if(actie.tekst)voedingBlad().verwerkTekst(actie.tekst,{maaltijd:actie.maaltijd||null,bij:actie});else voedingBlad().open({bij:actie});
}
function voedingKaart(actie){
 const kaart=el('section','vraag-actie vraag-voeding');kaart.dataset.soort='voeding';kaart.dataset.stand=actie.stand;
 if(actie.stand==='gelogd'){
  const link=el('a','vraag-actie-link',t('Bekijk je dag'));link.href='/app/voeding.html';
  kaart.append(el('p','vraag-actie-kop',t('Toegevoegd aan je dag')),el('p','vraag-actie-regel',`${t(MEAL_LABELS[actie.resultaat.maaltijd])} · ${actie.resultaat.naam} · ${actie.resultaat.kcal} kcal · ${t('{n} g eiwit',{n:actie.resultaat.eiwit})}`),link);
  return kaart;
 }
 kaart.append(el('p','vraag-actie-kop',t('Voeding loggen')));
 if(actie.foto)kaart.append(el('p','vraag-actie-regel',t('Foto van je eten')));
 else if(actie.tekst)kaart.append(el('p','vraag-actie-regel',actie.tekst));
 if(actie.stand==='gesloten'){kaart.append(el('p','vraag-voorstel-stand',t('Niet toegevoegd.')));return kaart;}
 const knoppen=el('div','vraag-voorstel-knoppen'),ja=el('button','vraag-voorstel-ja',actie.tekst||actie.foto?t('Porties nakijken'):t('Beschrijven')),nee=el('button','vraag-voorstel-nee',t('Niet nu'));
 ja.type='button';nee.type='button';ja.onmousedown=houFocus;nee.onmousedown=houFocus;ja.onclick=()=>openVoeding(actie);nee.onclick=()=>{actie.stand='gesloten';bewaar();teken();};
 knoppen.append(ja,nee);kaart.append(knoppen);
 return kaart;
}
const actieKaart=actie=>actie.soort==='overname'?overnameKaart(actie,{gebruiker,bewaar,gebaar:naam=>kopBotje.speel(naam),hertekend:()=>teken()}):actie.soort==='voeding'?voedingKaart(actie):kaartVan(actie,{gebruiker,bewaar,gebaar:naam=>kopBotje.speel(naam)});
// De twee suggesties in het lege invoerveld bij een nieuw gesprek (27/11/2026: tot dan twee knoppen boven de chat).
// Een tik start hetzelfde als wanneer de klant het vraagt, zonder dat er een vraag naar de assistent gaat.
function snelStart(soort){
 if(bezig)return;
 const actie=soort==='training'?{soort:'training',stand:'kies'}:{soort:'voeding',tekst:'',stand:'open'};
 berichten.push({role:'user',content:soort==='training'?t('Ik ga nu trainen'):t('Ik wil eten loggen')},{role:'assistant',content:t(soort==='training'?ACTIE_ZIN.training:ACTIE_ZIN.voedingLeeg),acties:[actie]});
 if(berichten.length===2)sinds=Date.now();
 toonFout('');bewaar();teken();
 if(soort==='voeding')openVoeding(actie);
}

// Elk bericht houdt zijn vak, en daarin blijft de kaart van een training die loopt gewoon staan (28/12/2026). De rest wordt opnieuw gemaakt.
const vakVan=new WeakMap();
function bericht(b,wacht=false,erbij=false,nr=0){
 const {role,content,voorstellen,acties}=b,delen=[];
 if(role==='assistant'){
  // Het botje staat bij elk antwoord; bij "Even denken…" denkt het na. Sinds 26/11/2026 wisselen twee figuurtjes
  // elkaar af (`nr` = het hoeveelste antwoord in het gesprek).
  const wie=el('span','vraag-wie');wie.innerHTML=mdktjeHtml({grootte:22,stand:kleinStand(wacht?'wipt':'kalm',nr)});wie.append(el('span','','MDK’tje'));delen.push(wie);
 }
 // Een foto van de klant: het beeld zolang de pagina open is, anders alleen het woord. Stuurde hij er geen
 // vraag bij, dan staat het beeld er alleen.
 const metFoto=role==='user'&&Boolean(b.foto),beeldUrl=metFoto?fotoBeelden.get(b):null;
 if(beeldUrl){const beeld=el('img','vraag-foto-beeld');beeld.src=beeldUrl;beeld.alt=t('Je foto');beeld.onload=naarOnder;delen.push(beeld);}
 else if(metFoto&&content!==t(FOTO_TEKST)&&content!==FOTO_TEKST)delen.push(el('span','vraag-foto-merk',t(FOTO_TEKST)));
 if(!(beeldUrl&&(content===t(FOTO_TEKST)||content===FOTO_TEKST)))delen.push(el('span','vraag-tekst',content));
 for(const voorstel of Array.isArray(voorstellen)?voorstellen:[])delen.push(voorstelKaart(voorstel));
 for(const actie of Array.isArray(acties)?acties:[])delen.push(actieKaart(actie));
 const vak=vakVan.get(b)??el('article');vakVan.set(b,vak);
 vak.className=`vraag-bericht vraag-bericht--${role}${wacht?' vraag-bericht--wacht':''}${erbij?' vraag-bericht--nieuw':''}`;
 zetKinderen(vak,delen);
 return vak;
}
// Wat blijft, blijft op zijn plaats. replaceChildren haalt ook dat even van de pagina, en dan is de klant die een set invult zijn vak en
// zijn toetsenbord kwijt.
function zetKinderen(ouder,kinderen){
 for(const kind of [...ouder.childNodes])if(!kinderen.includes(kind))kind.remove();
 kinderen.forEach((kind,i)=>{if(ouder.childNodes[i]!==kind)ouder.insertBefore(kind,ouder.childNodes[i]??null);});
}

// De knoppen naast de titel: met de lijst uit de databank staat daar Gesprekken (Nieuw gesprek zit dan in de lijst);
// zonder lijst staat daar Nieuw gesprek, zoals vroeger.
function tekenKop(){
 const gevraagd=berichten.some(b=>b.role==='user');
 knopGesprekken.hidden=gesprekken===null||bezig||(!gesprekken.length&&!gevraagd);
 // Nieuw gesprek heeft pas zin als de klant zelf iets vroeg; met alleen het welkom valt er niets te wissen.
 nieuw.hidden=gesprekken!==null||!gevraagd||bezig;
}
function nieuwGesprek(){berichten=[];gesprek={id:null};sinds=Date.now();getoond=0;bewaarHier();toonFout('');if(magPraten)opent(haalOpeningen());}
// Gesprekken is een eigen pagina bovenop de chat, zoals in de apps (23/12/2026): "‹ Jouw MDK’tje", de titel, Nieuw gesprek,
// en de gesprekken met hun eerste vraag als titel en wanneer ze laatst gewijzigd zijn. Verwijderen vraagt een tweede tik.
// De pagina is een stap in de geschiedenis: ook de terugknop van de telefoon gaat eerst terug naar de chat.
// `gesprekBeurt` telt elke keer dat ze open- of dichtgaat en elke tik op een gesprek: wat daarna pas laadt, komt te laat (28/12/2026).
let gesprekBeurt=0;
function toonPaneel(open){
 if(open===paneelOpen)return;
 gesprekBeurt++;paneelOpen=open;toonFout('');teken();
 if(open&&!history.state?.gesprekken)history.pushState({...history.state,gesprekken:true},'');
 if(!open&&history.state?.gesprekken)history.back();
 vloeiWissel(root.querySelector(open?'#vraag-paneel':'#vraag-lijst'),open?1:-1);
}
function openPaneel(){toonPaneel(true);root.querySelector('#vraag-paneel h1')?.focus({preventScroll:true});}
function naarChat(){toonPaneel(false);knopGesprekken.focus({preventScroll:true});}
addEventListener('popstate',event=>{
 const open=event.state?.gesprekken===true;
 if(open===paneelOpen||(open&&(gesprekken===null||bezig)))return;
 if(open)openPaneel();else naarChat();
});
function tekenPaneel(){
 const paneel=root.querySelector('#vraag-paneel');if(!paneel)return;
 for(const id of ['#vraag-lijst','#vraag-form'])root.querySelector(id).hidden=paneelOpen;
 kop.hidden=paneelOpen;paneel.hidden=!paneelOpen;
 if(!paneelOpen){paneel.replaceChildren();return;}
 const terug=el('button','terug',t('Jouw MDK’tje')),titel=el('h1','',t('Gesprekken'));
 terug.type='button';terug.id='vraag-terug';terug.dataset.veeg='';terug.setAttribute('aria-label',t('Terug naar {naam}',{naam:t('Jouw MDK’tje')}));terug.onclick=naarChat;
 titel.tabIndex=-1;
 const begin=el('button','knop vraag-paneel-nieuw',t('Nieuw gesprek'));begin.type='button';begin.id='vraag-paneel-nieuw';
 begin.onclick=()=>{nieuwGesprek();toonPaneel(false);root.querySelector('#vraag-tekst').focus();};
 const rijen=(gesprekken||[]).map(g=>{
  const vak=el('div','vraag-gesprek');vak.dataset.id=g.id;if(g.id===gesprek.id)vak.setAttribute('aria-current','true');
  const open=el('button','vraag-gesprek-open');open.type='button';open.append(el('strong','',g.titel),el('small','',gesprekDatum(g.updated_at,Date.now(),{vertaal:t,locale:locale()})));
  open.onclick=()=>openGesprek(g.id);
  const weg=el('button','vraag-gesprek-weg',t('Verwijder'));weg.type='button';
  const vraagWeg=zeker=>{if(zeker)weg.dataset.zeker='ja';else delete weg.dataset.zeker;weg.textContent=zeker?t('Zeker?'):t('Verwijder');weg.setAttribute('aria-label',zeker?t('Zeker? Tik nog eens om te verwijderen'):t('Verwijder het gesprek {titel}',{titel:g.titel}));};
  vraagWeg(false);
  weg.onclick=async()=>{
   if(weg.dataset.zeker!=='ja'){vraagWeg(true);setTimeout(()=>{if(weg.isConnected)vraagWeg(false);},4000);return;}
   weg.disabled=g.weg=true;
   try{await deleteChat(g.id);gesprekken=gesprekken.filter(x=>x.id!==g.id);if(g.id===gesprek.id)nieuwGesprek();toonFout('');}
   catch(error){g.weg=false;toonFout(t(error.message));}
   teken();root.querySelector('#vraag-paneel h1')?.focus({preventScroll:true});
  };
  vak.append(open,weg);return vak;
 });
 paneel.replaceChildren(terug,titel,begin,...(rijen.length?rijen:[el('p','vraag-paneel-leeg',t('Je hebt nog geen eerdere gesprekken.'))]));
}
async function openGesprek(id){
 if(id===gesprek.id){naarChat();return;}
 const beurt=++gesprekBeurt;
 try{
  const bewaard=await getChat(id),inhoud=uitOpslag(bewaard?.berichten);
  if(beurt!==gesprekBeurt||!gesprekken.some(g=>g.id===id&&!g.weg))return;   // of de klant verwijderde het intussen
  if(!inhoud.length){gesprekken=gesprekken.filter(g=>g.id!==id);throw Error(t('Dit gesprek bestaat niet meer.'));}
  berichten=inhoud;gesprek={id};sinds=Date.now();getoond=berichten.length;bewaarHier();naarChat();
 }catch(error){if(beurt!==gesprekBeurt)return;teken();toonFout(t(error.message)||t('Dit gesprek laadt niet. Probeer het zo opnieuw.'));}
}

function teken(){
 const lijst=root.querySelector('#vraag-lijst'),stuur=root.querySelector('#vraag-verstuur');
 // Het gesprek wordt telkens opnieuw getekend; alleen wat er sinds de vorige keer bij kwam, komt met een korte beweging in beeld.
 const nrVan=tot=>berichten.slice(0,tot).filter(x=>x.role==='assistant').length;
 zetKinderen(lijst,[...berichten.map((b,i)=>bericht(b,false,i>=getoond,nrVan(i))),...(bezig?[bericht({role:'assistant',content:berichten.at(-1)?.foto===true?t('Ik bekijk je foto…'):t('Even denken…')},true,!wachtGetoond,nrVan(berichten.length))]:[])]);
 getoond=berichten.length;wachtGetoond=bezig;kopBotje.zetBasis(botjeBasis());
 lijst.setAttribute('aria-busy',String(bezig));
 if(bezig&&paneelOpen){toonPaneel(false);return;}
 tekenKop();tekenPaneel();
 // Dicht bij de grens van de dag zegt de pagina hoeveel vragen er nog kunnen; zijn ze op, dan gaat de knop dicht.
 const over=root.querySelector('#vraag-rest'),overTekst=restTekst(rest,{vertaal:t});over.textContent=overTekst;over.hidden=!overTekst||paneelOpen;
 tekenTips();
 stuur.disabled=bezig||!beschikbaar||rest===0;stuur.textContent=bezig?'…':'↑';
 root.querySelector('#vraag-tekst').disabled=!beschikbaar;
 tekenBijlage();
 naarOnder();
}
// De suggesties staan in het lege invoerveld zolang de klant in dit gesprek nog niets vroeg en niets typte, als één
// zin op de plaats van de voorbeeldtekst: "Typ je vraag hier, log eten of sport" (27/11/2026, wens van Maxime: geen
// tweede regel meer). "log eten" en "sport" zijn een tik; de rest van de zin laat de tik door naar het veld.
// Past de zin niet op één regel (een smalle telefoon), dan loopt hij door op een tweede en is het veld zolang zo hoog.
function tekenTips(){
 const tips=root.querySelector('#vraag-tips'),veld=root.querySelector('#vraag-tekst');if(!tips)return;
 const weg=!isKlant||!beschikbaar||bezig||paneelOpen||Boolean(bijlage)||veld.value!==''||berichten.some(b=>b.role==='user');
 if(tips.hidden!==weg)tips.hidden=weg;
 // De zin met de suggesties staat op de plaats van de voorbeeldtekst: die is er zolang niet.
 const voorbeeld=weg?t('Typ je vraag hier'):'';if(veld.placeholder!==voorbeeld)veld.placeholder=voorbeeld;
 const ruimte=weg?0:tips.offsetHeight+2;
 if(Number(veld.dataset.tips||0)!==ruimte){veld.dataset.tips=String(ruimte);pasVeld();}
}
function toonFout(tekst){const f=root.querySelector('#vraag-fout');f.textContent=tekst||'';f.hidden=!tekst;naarOnder();}
// Het invoerveld groeit mee tot een paar regels, zodat een langere vraag leesbaar blijft zonder het gesprek weg te duwen.
function pasVeld(){const veld=root.querySelector('#vraag-tekst');veld.style.height='auto';
 // De rand telt mee in de hoogte: anders is het veld twee beeldpunten te laag en valt er in een leeg veld iets te scrollen.
 veld.style.height=`${Math.min(120,Math.max(48,Number(veld.dataset.tips||0),veld.scrollHeight+veld.offsetHeight-veld.clientHeight))}px`;naarOnder();}

async function verstuur(event){
 event?.preventDefault();if(bezig||!beschikbaar)return;
 // Met een foto erbij hoeft er geen vraag te staan: dan is de foto de vraag.
 const veld=root.querySelector('#vraag-tekst'),foto=bijlage,vraag=foto&&!veld.value.trim()?{ok:true,tekst:t(FOTO_TEKST)}:leesVraag(veld.value);
 if(!vraag.ok){toonFout(t(vraag.fout));veld.focus();return;}
 const mijn={role:'user',content:vraag.tekst,...(foto?{foto:true}:{})};
 // De zin waarmee het MDK’tje begon, gaat mee met de eerste vraag: zo begrijpt het een antwoord als "ja".
 const opening=openingBijVraag(berichten);
 if(foto){fotoBeelden.set(mijn,foto.url);bijlage=null;}
 toonFout('');berichten.push(mijn);if(berichten.length===1)sinds=Date.now();
 const getypt=veld.value;veld.value='';pasVeld();bezig=true;teken();
 let gebaar='storing',nieuweVoeding=null;
 try{
  const {antwoord,afgekapt,voorstellen,acties,foto:gezien,rest:over}=await askQuestion(knipGesprek(berichten),{...(foto?{foto:foto.dataUrl}:{}),...(opening?{opening}:{})});
  if(Number.isInteger(over))rest=over;
  // Wat de server op de foto zag, blijft bij de vraag staan: zo weet de assistent het ook in het vervolg.
  if(foto){const info=leesFotoInfo(gezien);if(info)mijn.foto=info;}
  const kaarten=(Array.isArray(voorstellen)?voorstellen:[]).filter(geldigVoorstel);
  // De vaste zinnen die de server zelf in een antwoord schrijft, leest wie Engels koos in het Engels (vraag-taal.js).
  // Een actie (voeding klaargezet, training gestart) komt als kaart in het antwoord, zoals een voorstel.
  const doen=(Array.isArray(acties)?acties:[]).filter(geldigeActie);
  const tekst=antwoordInTaal(antwoord);
  berichten.push({role:'assistant',content:afgekapt?`${tekst}\n\n${t(INGEKORT_NOTITIE)}`:tekst,...(kaarten.length?{voorstellen:kaarten}:{}),...(doen.length?{acties:doen}:{})});bewaar();
  gebaar=kaarten.length||doen.length?'voorstel':'antwoord';
  // Voeding klaargezet: het blad met de porties opent meteen.
  nieuweVoeding=doen.find(a=>a.soort==='voeding')||null;
  if(nieuweVoeding?.foto&&foto)laatsteFoto={actie:nieuweVoeding,bestand:foto.bestand,gestart:false};
 }catch(error){
  // Niets kwijt: de vraag gaat terug in het invoerveld en de klant kan opnieuw versturen.
  // De meldingen van de chatroute komen in het Nederlands binnen; het woordenboek kent ze op hun exacte tekst.
  berichten.pop();veld.value=getypt;pasVeld();toonFout(t(error.message));
  // Ook de foto staat weer klaar.
  if(foto)bijlage=foto;
 }
 // Van nadenken rechtstreeks naar het gebaar bij het antwoord, en daarna naar zijn rust (of meelezen).
 bezig=false;kopBotje.speel(gebaar,{basis:botjeBasis()});teken();
 if(nieuweVoeding)openVoeding(nieuweVoeding);
}

// --- Het MDK’tje begint zelf (22/12/2026, nr. 7 en 13 van de werklijst) ------------------------------------------------
// Een leeg gesprek begint met één bericht: de voornaam, iets van vandaag en één vraag. De zinnen komen van de server, die
// er geen AI voor gebruikt. Er staan geen knoppen onder: de klant typt gewoon zijn antwoord. Elke soort zin staat er
// hoogstens één keer per dag, daarna een gewone "Waarmee kan ik nog helpen?" (kiesOpening in vraag-model.js).
// Lukt het ophalen niet (geen verbinding, een oudere server), dan is het zoals vroeger: `begroet` hieronder.
// `magPraten`: de chat staat aan en de klant gaf toestemming. Anders staat er enkel de vraag om die toestemming.
let magPraten=false,openingBeurt=0;
const haalOpeningen=()=>getOpeningen().then(antwoord=>antwoord?.openingen||null,()=>null);
// Geeft true als er niets meer hoeft te gebeuren, en false als er geen zin was om te tonen.
async function opent(belofte){
 const beurt=++openingBeurt,openingen=await belofte;
 // Vroeg de klant intussen zelf iets of opende hij een ander gesprek, dan komt het bericht te laat en blijft het weg.
 if(beurt!==openingBeurt||!magPraten||bezig||berichten.length)return true;
 const dag=dagVanToestel(new Date()),plaats=OPENING_MERK+gebruiker;
 let vandaagGetoond=null;try{vandaagGetoond=opslag()?.getItem(plaats);}catch{/* dan telt elke soort als nieuw */}
 const opening=kiesOpening(openingen,leesGetoond(vandaagGetoond,dag));
 if(!opening)return false;
 berichten.push({role:'assistant',content:opening.tekst,opening:true});sinds=Date.now();bewaarHier();
 // Wie dit kreeg, heeft het welkom van de eerste keer niet meer nodig.
 try{opslag()?.setItem(plaats,metGetoond(vandaagGetoond,dag,opening.soort));opslag()?.setItem(WELKOM_MERK+gebruiker,'1');}catch{/* opslag geblokkeerd: dan kan dezelfde zin terugkomen */}
 teken();
 return true;
}
// Een zin van gisteren klopt vandaag niet meer ("je hebt vandaag nog 1.449 kcal"). Stond er nog niets anders in het
// gesprek, dan begint het opnieuw, ook als de app na een nacht uit de achtergrond komt.
const openingVerlopen=()=>berichten.length===1&&berichten[0].opening===true&&dagVanToestel(new Date(sinds))!==dagVanToestel(new Date());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&magPraten&&!bezig&&openingVerlopen()){nieuwGesprek();teken();}});

// Zonder opening begint het MDK’tje de eerste keer dat een klant de chat opent met een vast welkom: het denkt kort na
// en groet met de voornaam. Eén keer per klant in deze browser; het bericht blijft in dit gesprek staan en gaat niet mee
// naar de assistent. Wie al een gesprek heeft, ziet gewoon zijn gesprek.
const WELKOM_WACHT_MS=900;
async function begroet(sessie){
 const merk=WELKOM_MERK+gebruiker;
 try{if(berichten.length||opslag()?.getItem(merk))return;}catch{return;}
 // Wie al gesprekken heeft in de databank, kent het MDK’tje al, ook op een nieuw toestel.
 if(gesprekken?.length){try{opslag()?.setItem(merk,'1');}catch{/* dan kijkt de databank het de volgende keer opnieuw na */}return;}
 bezig=true;welkomBezig=true;teken();
 await new Promise(klaar=>setTimeout(klaar,WELKOM_WACHT_MS));
 bezig=false;welkomBezig=false;
 if(!berichten.length){
  berichten.push({role:'assistant',content:welkomBericht(sessie.profile?.voornaam||sessie.user.user_metadata?.voornaam,{voorstellen:magVoorstel,vertaal:t})});sinds=Date.now();bewaar();
  try{opslag()?.setItem(merk,'1');}catch{/* zonder opslag begroet het MDK’tje bij een volgend bezoek opnieuw */}
 }
 teken();
}

// Een knop in het chatscherm die bij een tik de focus niet uit het invoerveld haalt.
function houFocus(event){event.preventDefault();}
function bouw(){
 root.replaceChildren();
 const lijst=el('div','vraag-lijst');lijst.id='vraag-lijst';lijst.setAttribute('role','log');lijst.setAttribute('aria-live','polite');lijst.setAttribute('aria-label',t('Gesprek'));
 const fout=el('p','vraag-fout');fout.id='vraag-fout';fout.setAttribute('role','alert');fout.hidden=true;
 const form=el('form','vraag-form');form.id='vraag-form';form.noValidate=true;
 const veld=el('textarea');veld.id='vraag-tekst';veld.name='vraag';veld.rows=1;veld.maxLength=VRAAG_GRENZEN.vraagTekens;veld.placeholder=t('Typ je vraag hier');veld.autocapitalize='sentences';veld.setAttribute('aria-label',t('Jouw vraag'));veld.oninput=()=>{tekenTips();pasVeld();toonFout('');kopBotje.zetBasis(botjeBasis());};
 const stuur=el('button','vraag-stuur','↑');stuur.type='submit';stuur.id='vraag-verstuur';stuur.setAttribute('aria-label',t('Verstuur'));
 // De verzendknop neemt de focus niet over: het invoerveld houdt ze, dus het toetsenbord blijft open en het
 // scherm verspringt niet onder de vinger.
 stuur.onmousedown=houFocus;
 // De fotoknop: de klant kiest zelf tussen zijn camera en zijn foto's (geen capture-attribuut).
 const fotoKnop=el('button','vraag-foto-knop');fotoKnop.type='button';fotoKnop.id='vraag-foto';fotoKnop.hidden=true;fotoKnop.innerHTML=CAMERA;fotoKnop.setAttribute('aria-label',t('Foto meesturen'));fotoKnop.onmousedown=houFocus;
 const kiezer=el('input');kiezer.type='file';kiezer.accept='image/*';kiezer.id='vraag-foto-kiezer';kiezer.hidden=true;
 fotoKnop.onclick=()=>{if(bezig)return;kiezer.value='';kiezer.click();};
 kiezer.onchange=()=>kiesFoto(kiezer.files[0]);
 const strook=el('div','vraag-bijlage');strook.id='vraag-bijlage';strook.hidden=true;
 // De suggesties in het lege veld: één zin in de kleur van een voorbeeldtekst, met twee stukken die een tik zijn.
 // Een tik op de rest van de zin zet de cursor in het veld. Ze nemen de focus niet over, dus een open toetsenbord blijft open.
 const vak=el('div','vraag-veld'),tips=el('div','vraag-tips');tips.id='vraag-tips';tips.hidden=true;tips.setAttribute('role','group');tips.setAttribute('aria-label',t('Snel starten'));
 const tipKnop=(soort,tekst,naam)=>{const knop=el('button','vraag-tip',tekst);knop.type='button';knop.dataset.snel=soort;knop.setAttribute('aria-label',naam);knop.onmousedown=houFocus;knop.onclick=()=>snelStart(soort);return knop;};
 // "log eten of sport" blijft bij elkaar: op een smal scherm breekt de zin na de komma.
 const keuzes=el('span','vraag-tip-groep');keuzes.append(tipKnop('voeding',t('log eten'),t('Eten loggen')),el('span','vraag-tip-of',t('of')),tipKnop('training',t('sport'),t('Training starten')));
 tips.append(el('span','vraag-tip-tekst',t('Typ je vraag hier,')),keuzes);
 vak.append(veld,tips);
 form.append(fotoKnop,vak,stuur);form.onsubmit=verstuur;
 const paneel=el('div','vraag-paneel');paneel.id='vraag-paneel';paneel.hidden=true;
 const over=el('p','vraag-rest');over.id='vraag-rest';over.setAttribute('role','status');over.hidden=true;
 root.append(lijst,paneel,over,fout,strook,kiezer,form);
 nieuw.onmousedown=houFocus;
 nieuw.onclick=()=>{nieuwGesprek();teken();veld.focus();};
 // Ook deze knop neemt de focus niet over: met het toetsenbord open zou het scherm anders onder de vinger
 // verspringen en gaat de tik verloren.
 knopGesprekken.onmousedown=houFocus;
 knopGesprekken.onclick=openPaneel;
 teken();
}

// De toestemming vraagt het MDK’tje zelf, als bericht in het gesprek (22/12/2026, nr. 7 en 13 van de werklijst): kort, in
// gewone woorden. "Lees meer" klapt de volledige uitleg open: de tekst van de schakelaar op Meer, de uitleg van het
// keuzevenster en het privacybeleid. Die volledige uitleg is ook wat er als bewijs bewaard wordt; aan de versie van de
// toestemming verandert niets, dus wie al koos, kiest niet opnieuw. Tot de tik op de knop is er geen invoerveld en
// weigert de server elke vraag: zonder ja gaat er niets naar de AI-dienst.
// Na het bewaren laadt de chat opnieuw; lukt het niet, dan blijft de knop staan met de melding.
function toonAanzetten(sessie){
 const scope=AI_SCOPES.find(s=>s.key==='ai_vraag');
 const blok=el('section','vraag-toestemming');blok.id='vraag-toestemming';blok.setAttribute('aria-label',t('Toestemming'));
 const vraag=bericht({role:'assistant',content:KORTE_VRAAG?t('Mag ik je logboek lezen? Dan denk ik mee over je training en je eten. Je logboek gaat daarvoor naar Anthropic, in de VS. Je kan dit altijd weer uitzetten bij Meer.'):t(VENSTER_TEKST)});
 const meer=el('button','vraag-toestemming-meer',t('Lees meer'));meer.type='button';meer.id='vraag-toestemming-meer';meer.setAttribute('aria-expanded','false');meer.setAttribute('aria-controls','vraag-toestemming-volledig');
 const volledig=el('div','vraag-toestemming-volledig');volledig.id='vraag-toestemming-volledig';volledig.hidden=KORTE_VRAAG;
 const privacy=el('a','vraag-toestemming-link',t('Privacybeleid'));privacy.href=privacyAdres();
 volledig.append(...(KORTE_VRAAG?[el('p','',t(VENSTER_TEKST))]:[]),el('p','',t('Dit zet je aan: {tekst}.',{tekst:t(scope.title)})),privacy);
 meer.onclick=()=>{volledig.hidden=!volledig.hidden;meer.setAttribute('aria-expanded',String(!volledig.hidden));meer.textContent=volledig.hidden?t('Lees meer'):t('Minder tonen');};
 vraag.append(...(KORTE_VRAAG?[meer]:[]),volledig);
 const knop=el('button','knop vraag-aanzetten',t('MDK’tje aanzetten'));knop.type='button';knop.id='vraag-aanzetten';
 knop.onclick=async()=>{
  if(knop.disabled)return;knop.disabled=true;toonFout('');
  try{await saveRecord('consents',{user_id:sessie.user.id,data:aiKeuze('ai_vraag',true,crypto.randomUUID(),{bron:'app-chat',context:'MDK Personal Coaching · Jouw MDK’tje',vensterTekst:VENSTER_TEKST})});vergeetAiToestemming();await start();}
  catch(error){knop.disabled=false;toonFout(t(error.message)||t('Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw.'));}
 };
 blok.append(vraag,knop);
 const form=root.querySelector('#vraag-form');if(form){form.hidden=true;form.before(blok);}else root.append(blok);
 for(const id of ['vraag-tips','vraag-foto'])root.querySelector(`#${id}`)?.setAttribute('hidden','');
}

async function start(){
 root.innerHTML=`<p class="stil">${t('Laden…')}</p>`;
 try{
  const sessie=await requireSession();if(!sessie)return;
  gebruiker=sessie.user.id;sessieNu=sessie;isKlant=sessie.profile?.role==='client';sleutel=`mdk2-vraag-${sessie.user.id}`;
  // Wie het MDK’tje opent (een tik op de tegel of op een link in de app), begint altijd een nieuw gesprek
  // (24/11/2026, wens van Maxime). Het vorige gesprek staat onder Gesprekken. Wie de pagina herlaadt of ernaar
  // terugkeert (terugknop, de app die uit de achtergrond komt), houdt het lopende gesprek.
  if(nieuwBijOpenen(performance.getEntriesByType?.('navigation')?.[0]?.type)){try{opslag()?.removeItem(sleutel);}catch{/* dan blijft het vorige gesprek staan */}}
  berichten=leesBewaard(opslag()?.getItem(sleutel));gesprek={id:berichten.length?leesBewaardId(opslag()?.getItem(sleutel)):null};
  if(berichten.length){try{sinds=JSON.parse(opslag().getItem(sleutel)).sinds;}catch{sinds=Date.now();}}
  if(openingVerlopen())berichten=[];
  // Het eerste bericht wordt meteen mee opgehaald, zodat het er staat zodra het scherm er staat.
  const openingen=isKlant&&!berichten.length?haalOpeningen():null;
  const status=await questionStatus();
  // Elke klant heeft een MDK’tje (19/11/2026). De status zegt of deze klant een voorstel kan krijgen: dat bepaalt
  // alleen het welkom van de eerste keer; of er een kaart komt, beslist de server bij elk antwoord.
  beschikbaar=status.beschikbaar===true;rest=Number.isInteger(status.rest)?status.rest:null;magVoorstel=status.voorstellen===true;fotoKan=beschikbaar&&status.foto===true;
  bouw();
  magPraten=isKlant&&beschikbaar&&status.toestemming!==false;
  const geopend=magPraten&&openingen?opent(openingen):Promise.resolve(false);
  // De eerdere gesprekken uit de databank. Lukt dat niet (geen verbinding, of de tabel bestaat nog niet), dan
  // werkt de chat zoals vroeger, met alleen het gesprek in deze browser.
  try{gesprekken=await listChats();}catch{gesprekken=null;}
  teken();kopBotje.speel('groet');
  // Sinds 26/11/2026 zet de klant Jouw MDK’tje zelf aan (uitdrukkelijke toestemming): tot dan is er alleen de knop.
  if(beschikbaar&&isKlant&&status.toestemming===false){toonAanzetten(sessie);return;}
  // Wie op de pagina Gesprekken herlaadt of een andere taal kiest, staat daar nog.
  if(history.state?.gesprekken&&gesprekken!==null)toonPaneel(true);
  if(!beschikbaar)toonFout(t('Jouw MDK’tje staat nog niet aan. Stel je vraag voorlopig aan je coach.'));
  else geopend.then(klaar=>klaar?null:begroet(sessie)).catch(()=>{bezig=false;welkomBezig=false;teken();});
 }catch(error){
  root.innerHTML=renderError(t(error.message)||t('Dit laadt niet. Controleer je verbinding.'))+`<button id="vraag-retry" type="button" class="knop knop--stil" style="margin-top:12px">${t('Opnieuw proberen')}</button>`;
  document.getElementById('vraag-retry').onclick=start;
 }
}
// Opnieuw meten bij elke wijziging van het venster of het toetsenbord, en kort daarna nog eens: het
// zichtbare deel loopt op iOS soms achter op de gebeurtenis zelf, of de gebeurtenis komt niet.
const herMeet=()=>{pasHoogte();setTimeout(pasHoogte,120);setTimeout(pasHoogte,400);setTimeout(pasHoogte,1000);};
// Zolang het invoerveld de focus heeft, wordt een paar keer per seconde nagemeten. Dat vangt een gemiste
// gebeurtenis op, een toetsenbord dat van hoogte wisselt, en het einde van de wachttijd op het toetsenbord.
function bijFocus(event){
 if(event.target?.id==='vraag-tekst'||inGesprek(event.target)){focusSinds=performance.now();peil??=setInterval(pasHoogte,250);}
 herMeet();
}
function naFocus(){
 if(!veldActief()){focusSinds=null;if(peil){clearInterval(peil);peil=null;}}
 herMeet();
}
pasHoogte();
// Bij een andere breedte (het toestel draaien) of een letter die later binnenkomt, past de zin in het lege veld misschien op
// één regel in plaats van twee, of omgekeerd: dan krijgt het veld opnieuw de juiste hoogte.
window.addEventListener('resize',()=>{tekenTips();herMeet();});
window.addEventListener('orientationchange',herMeet);
document.fonts?.ready?.then(()=>tekenTips());
window.visualViewport?.addEventListener('resize',herMeet);
window.visualViewport?.addEventListener('scroll',pasHoogte);
document.addEventListener('focusin',bijFocus);
// Bij het verlaten van het veld is de nieuwe focus pas een tel later bekend.
document.addEventListener('focusout',()=>setTimeout(naFocus,0));
// Vegen buiten het gesprek laat de pagina niet meeveren of verschuiven; binnen het gesprek en het invoerveld
// mag vegen alleen als daar echt iets te scrollen valt.
// Inzoomen mag (22/12/2026, nr. 11): twee vingers gaan altijd door, en wie ingezoomd is, schuift het beeld met één vinger.
document.addEventListener('touchmove',event=>{
 const doel=event.target instanceof Element?event.target:null;
 if(event.touches?.length>1||(window.visualViewport?.scale??1)>1.01)return;
 // Een blad boven de chat (de porties, het blad na een training) scrolt zelf.
 if(doel?.closest('dialog'))return;
 const lijst=doel?.closest('#vraag-lijst, #vraag-paneel, #vraag-toestemming'),veld=doel?.closest('#vraag-tekst'),vak=lijst||veld;
 if(!veegMag({inLijst:Boolean(lijst),inVeld:Boolean(veld),scrollHoogte:vak?.scrollHeight??0,vakHoogte:vak?.clientHeight??0})&&event.cancelable)event.preventDefault();
},{passive:false});
await start();
pasHoogte();
