// Voor tests: een klant die alle AI-functies zelf aanzette (sinds 26/11/2026 staan ze standaard uit).
import {AI_SCOPES,aiKeuze} from '../assets/features/client/consent-model.js';
export const ALLE_AI_JA=Object.freeze(AI_SCOPES.map(({key},i)=>({data:aiKeuze(key,true,`test-ja-${i}`),created_at:'2026-11-26T08:00:00Z'})));
