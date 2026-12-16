import {supabase} from '../supabase.js';
import {geldigeKenmerken} from '../features/client/kenmerken-model.js';
import {metVertaling} from './taal-brug.js';
// Geslacht, geboortejaar en beroep van de klant zelf (tabel klant_kenmerken, sinds 18/11/2026). Alleen de klant
// leest en schrijft zijn eigen rij. De gegevens gaan mee met de kopie zonder naam van zijn gesprekken met het
// MDK’tje; invullen hoeft niet.
const LEEG=Object.freeze({geslacht:null,geboortejaar:null,beroep:null});
async function eigenId(){
 const {data,error}=await supabase.auth.getSession();if(error||!data.session?.user?.id)throw Error('Log opnieuw in.');
 return data.session.user.id;
}
export const getKenmerken=metVertaling(async function getKenmerken(){
 const uit=await supabase.from('klant_kenmerken').select('geslacht,geboortejaar,beroep').eq('user_id',await eigenId()).maybeSingle();
 if(uit.error)throw Error('Je gegevens laden niet. Probeer het zo opnieuw.');
 return {...LEEG,...(uit.data||{})};
});
export const saveKenmerken=metVertaling(async function saveKenmerken(invoer){
 const na=geldigeKenmerken(invoer);if(!na.ok)throw Error(na.fout);
 const uit=await supabase.from('klant_kenmerken').upsert({user_id:await eigenId(),...na.rij},{onConflict:'user_id'}).select('geslacht,geboortejaar,beroep').single();
 if(uit.error)throw Error('Je gegevens zijn niet bewaard. Probeer het zo opnieuw.');
 return {...LEEG,...uit.data};
});
