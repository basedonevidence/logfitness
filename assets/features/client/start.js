// De start van een klantpagina: de aanmelding ophalen. Lukt dat niet (de verbinding hapert), dan komt er een
// melding met een knop om opnieuw te proberen, in plaats van een pagina die op "Laden…" blijft staan of een
// formulier dat niets doet (analyse van 13/11, K3). De pagina stopt daar; opnieuw proberen laadt ze opnieuw.
import {renderError} from '../../ui/shell.js';
import {t} from '../../ui/taal.js';

// De eigen melding en de knop volgen de taalkeuze (assets/ui/taal.js); een melding van de datalaag blijft zoals ze is.
export const startFoutHtml=bericht=>`${renderError(bericht||t('De pagina kon niet starten. Probeer het opnieuw.'))}<button type="button" class="knop knop--stil" data-opnieuw>${t('Opnieuw proberen')}</button>`;
// verberg: wat zonder aanmelding niets kan (een formulier, de totalen) gaat uit beeld.
export function toonStartFout(doel,bericht,{herlaad=()=>location.reload(),verberg=[]}={}){
 for(const el of verberg)if(el)el.hidden=true;
 doel.innerHTML=startFoutHtml(bericht);
 doel.hidden=false;
 doel.querySelector('[data-opnieuw]').onclick=herlaad;
}
export async function startSessie(vereisSessie,doel,opties){
 try{const sessie=await vereisSessie();if(sessie)return sessie;}
 catch(fout){toonStartFout(doel,fout?.message,opties);}
 // Zonder sessie gaat de pagina naar het inlogscherm, of staat de melding er. Wat hierna komt, loopt niet meer.
 return new Promise(()=>{});
}
