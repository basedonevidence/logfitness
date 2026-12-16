import {supabase} from '../supabase.js';
import {requireSession,metKopie} from './index.js';
import {normalizeMeal} from './meal-model.js';
import {metVertaling} from './taal-brug.js';
// Mijn maaltijden krijgen een kopie op het toestel (09/12/2026), zodat de klant ze ook zonder verbinding kan loggen.
export const listPersonalMeals=metVertaling(metKopie(async function listPersonalMeals(){const s=await requireSession();if(!s)throw Error('Log opnieuw in.');const rows=[];for(let start=0;;start+=200){const {data,error}=await supabase.from('personal_meals').select('id,data,created_at').eq('user_id',s.user.id).order('created_at',{ascending:false}).order('id').range(start,start+199);if(error)throw Error('Je maaltijdbibliotheek kon niet laden. Probeer opnieuw.');rows.push(...data);if(data.length<200)return rows;}},()=>'personal-meals'));
export const savePersonalMeal=metVertaling(async function savePersonalMeal(raw){const {data,error}=await supabase.rpc('save_personal_meal',{p_data:normalizeMeal(raw)});if(error)throw Error('Je maaltijd kon niet in je bibliotheek worden bewaard. Probeer opnieuw.');return data;});
export const deletePersonalMeal=metVertaling(async function deletePersonalMeal(id){const s=await requireSession();if(!s)throw Error('Log opnieuw in.');const {error}=await supabase.from('personal_meals').delete().eq('id',id).eq('user_id',s.user.id);if(error)throw Error('Verwijderen is niet bevestigd. Probeer opnieuw.');});
