import { supabase, huidigeSessie } from '../supabase.js';
import { createAdminServices } from './admin-core.js';
export const { listAdminProfiles, listEligibleCoaches, assignCoach, changeProfileRole } = createAdminServices({ client: supabase, getSession: huidigeSessie });
