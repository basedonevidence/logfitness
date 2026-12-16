import {AI_SCOPES,aiKeuze} from './consent-model.js';
import {vergeetAiToestemming} from './ai-toestemming.js';
import {t} from '../../ui/taal.js';

// Het advies en het schemavoorstel van Kompas (16/12/2026). De server weigert zonder toestemming met deze code; de
// pagina toont dan wat er naar de AI-dienst gaat, met een knop die de schakelaar van het MDK’tje aanzet en daarna
// verdergaat met wat de klant vroeg. `bewaar` is saveRecord uit assets/services.
export const KOMPAS_AI_UIT='KOMPAS_AI_TOESTEMMING';
export const KOMPAS_AI_TEKST='Voor AI-advies en een schemavoorstel gaan je logboek en je antwoorden, ook je beperkingen, naar Claude van Anthropic (VS), zonder je naam. Dezelfde schakelaar zet ook Jouw MDK’tje aan. Uitzetten kan altijd op de pagina Meer.';
export function toonKompasAiAan(plaats,{userId,bewaar,verder}){
 const doc=plaats.ownerDocument,maak=(tag,klas,tekst)=>{const el=doc.createElement(tag);el.className=klas;el.textContent=tekst;return el;};
 const blok=maak('div','kompas-ai-aan',''),knop=maak('button','knop',t('AI aanzetten')),fout=maak('p','kompas-ai-fout','');
 knop.type='button';fout.hidden=true;fout.setAttribute('role','alert');
 blok.append(maak('p','kompas-ai-scope',t(AI_SCOPES.find(s=>s.key==='ai_vraag').title)),maak('p','kompas-ai-tekst',t(KOMPAS_AI_TEKST)),knop,fout);
 knop.onclick=async()=>{
  if(knop.disabled)return;
  knop.disabled=true;fout.hidden=true;
  try{await bewaar('consents',{user_id:userId,data:aiKeuze('ai_vraag',true,crypto.randomUUID(),{bron:'app-kompas',context:'MDK Personal Coaching · Kompas',vensterTekst:KOMPAS_AI_TEKST})});}
  catch{knop.disabled=false;fout.textContent=t('Je keuze is niet bewaard. Controleer je verbinding en probeer opnieuw.');fout.hidden=false;return;}
  vergeetAiToestemming();blok.remove();verder();
 };
 plaats.replaceChildren(blok);
 return blok;
}
