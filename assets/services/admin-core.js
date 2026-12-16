import { AppError } from './core.js';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const messages = {
  AUTH_REQUIRED: 'Log opnieuw in.', ADMIN_REQUIRED: 'Deze actie is alleen voor beheerders.',
  PROFILE_NOT_FOUND: 'Het profiel bestaat niet meer. Herlaad de lijst.', COACH_NOT_FOUND: 'Deze coach is niet meer beschikbaar.',
  CLIENT_REQUIRED: 'Alleen een klant kan aan een coach worden toegewezen.', COACH_REQUIRED: 'Kies een profiel met de rol coach.',
  SELF_ASSIGNMENT: 'Een profiel kan niet aan zichzelf worden toegewezen.', SELF_ROLE_CHANGE: 'Je kunt je eigen beheerdersrol niet wijzigen.',
  LAST_ADMIN: 'De laatste beheerder kan niet worden gedegradeerd.', COACH_HAS_CLIENTS: 'Wijs eerst alle klanten van deze coach aan iemand anders toe.',
  VERSION_CONFLICT: 'Dit profiel is intussen gewijzigd. Herlaad het profiel en controleer je keuze.',
  REQUEST_CONFLICT: 'Dit verzoek-ID is al gebruikt voor een andere wijziging. Herlaad en probeer opnieuw.',
  VALIDATION: 'Controleer de ingevulde gegevens.',
};
function uuid(value, nullable = false) { if (nullable && value === null) return value; if (typeof value !== 'string' || !UUID.test(value)) throw new AppError(messages.VALIDATION, 'VALIDATION'); return value; }
export function createAdminServices({ client, getSession }) {
  async function guard() {
    if (!client) throw new AppError('De testomgeving is nog niet geconfigureerd.', 'CONFIG_REQUIRED');
    const session = await getSession();
    if (!session?.user?.id) throw new AppError(messages.AUTH_REQUIRED, 'AUTH_REQUIRED');
    // Een platformbeheerder kan ook een coach zijn (vlag platformbeheerder, 26/11/2026); de databank (require_admin)
    // beslist wie werkelijk beheert.
    if (!['coach', 'admin'].includes(session.role)) throw new AppError(messages.ADMIN_REQUIRED, 'ADMIN_REQUIRED');
    return session;
  }
  async function rpc(name, args) {
    const result = await client.rpc(name, args);
    if (result.error) {
      const code = Object.hasOwn(messages, result.error.message) ? result.error.message : result.error.code === '42501' ? 'ADMIN_REQUIRED' : 'ADMIN_SERVICE_ERROR';
      throw new AppError(messages[code] || 'De beheeractie is mislukt. Probeer opnieuw.', code);
    }
    if (result.data == null) throw new AppError('De beheeractie werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return result.data;
  }
  async function listAdminProfiles({ query = '', role = null, offset = 0, limit = 50 } = {}) {
    await guard();
    if (typeof query !== 'string' || query.trim().length > 120 || (role !== null && !['client', 'coach', 'admin'].includes(role)) || !Number.isSafeInteger(offset) || offset < 0 || !Number.isInteger(limit) || limit < 1 || limit > 100) throw new AppError(messages.VALIDATION, 'VALIDATION');
    const page = await rpc('admin_profiles', { p_query: query.trim(), p_role: role, p_offset: offset, p_limit: limit });
    if (!Array.isArray(page.items) || !Number.isSafeInteger(page.total) || page.total < 0) throw new AppError('De profielen konden niet worden bevestigd.', 'READ_UNCONFIRMED');
    return page;
  }
  async function listEligibleCoaches() {
    const result = [];
    for (let offset = 0;; offset += 100) {
      const page = await listAdminProfiles({ role: 'coach', offset, limit: 100 }); result.push(...page.items);
      if (page.items.length < 100 || offset + page.items.length >= page.total) return result;
    }
  }
  function mutation({ requestId, userId, expectedVersion }) {
    uuid(requestId); uuid(userId);
    if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1) throw new AppError(messages.VALIDATION, 'VALIDATION');
    return { p_request_id: requestId, p_user_id: userId, p_expected_version: expectedVersion };
  }
  async function assignCoach(input) {
    await guard(); const args = mutation(input); args.p_coach_id = uuid(input.coachId, true);
    const receipt = await rpc('admin_assign_coach', args);
    if (!receipt.profile?.id || !Number.isSafeInteger(receipt.profile.version)) throw new AppError('De coachtoewijzing werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return receipt.profile;
  }
  async function changeProfileRole(input) {
    await guard(); const args = mutation(input);
    if (!['client', 'coach'].includes(input.role)) throw new AppError(messages.VALIDATION, 'VALIDATION');
    args.p_role = input.role;
    const receipt = await rpc('admin_change_role', args);
    if (!receipt.profile?.id || !Number.isSafeInteger(receipt.profile.version)) throw new AppError('De rolwijziging werd niet bevestigd.', 'WRITE_UNCONFIRMED');
    return receipt.profile;
  }
  return Object.fromEntries(Object.entries({ listAdminProfiles, listEligibleCoaches, assignCoach, changeProfileRole }).map(([key, fn]) => [key, async (...args) => {
    try { return await fn(...args); } catch (error) { if (error instanceof AppError) throw error; throw new AppError('De beheerverbinding is mislukt. Probeer opnieuw.', 'ADMIN_SERVICE_ERROR'); }
  }]));
}
