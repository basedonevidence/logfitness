import { supabase, runtime } from './supabase.js';
import { createAuth } from './services/auth-core.js';
import { createTweedeFactor } from './services/tweede-factor-core.js';
export const { vraagCode, verifieerCode, logInMetWachtwoord, kiesWachtwoord } = createAuth(supabase);
export const tweedeFactor = createTweedeFactor(supabase);
export async function logUit() { const { signOut } = await import('./services/index.js'); return signOut(); }
export { runtime };
