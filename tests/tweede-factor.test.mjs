import test from 'node:test';
import assert from 'node:assert/strict';
import { createTweedeFactor, UITGEVER } from '../assets/services/tweede-factor-core.js';

// Een nagebootste mfa-laag van Supabase die bijhoudt wat er gevraagd werd.
function nep({ niveau = 'aal1', factoren = [], enroll, verify } = {}) {
  const log = [];
  const mfa = {
    getAuthenticatorAssuranceLevel: async () => ({ data: { currentLevel: niveau, nextLevel: factoren.some(f => f.status === 'verified') ? 'aal2' : 'aal1' }, error: null }),
    listFactors: async () => ({ data: { all: factoren, totp: factoren.filter(f => f.status === 'verified'), phone: [] }, error: null }),
    unenroll: async ({ factorId }) => { log.push(['weg', factorId]); return { data: { id: factorId }, error: null }; },
    enroll: async args => { log.push(['nieuw', args]); return enroll ? enroll(args) : { data: { id: 'f-nieuw', type: 'totp', totp: { qr_code: 'data:image/svg+xml;utf-8,<svg/>', secret: 'ABCDEFGH', uri: 'otpauth://x' } }, error: null }; },
    challengeAndVerify: async args => { log.push(['code', args]); return verify ? verify(args) : { data: { access_token: 'x' }, error: null }; },
  };
  return { tf: createTweedeFactor({ auth: { mfa } }), log };
}
const code = async fn => { try { await fn(); return null; } catch (fout) { return fout.code; } };

test('stand: niveau, ingestelde code en halve pogingen', async () => {
  const { tf } = nep({ factoren: [{ id: 'a', factor_type: 'totp', status: 'verified' }, { id: 'b', factor_type: 'totp', status: 'unverified' }, { id: 'c', factor_type: 'phone', status: 'verified' }] });
  const stand = await tf.stand();
  assert.equal(stand.niveau, 'aal1');
  assert.equal(stand.actief.id, 'a');
  assert.deepEqual(stand.onaf.map(f => f.id), ['b']);
  assert.equal((await nep().tf.stand()).actief, null);
});

test('instellen: halve pogingen eerst weg, dan een nieuwe code met MDK als uitgever', async () => {
  const { tf, log } = nep({ factoren: [{ id: 'oud1', factor_type: 'totp', status: 'unverified' }, { id: 'oud2', factor_type: 'totp', status: 'unverified' }] });
  const uit = await tf.startInstellen();
  assert.deepEqual(uit, { factorId: 'f-nieuw', qr: 'data:image/svg+xml;utf-8,<svg/>', geheim: 'ABCDEFGH' });
  assert.deepEqual(log.slice(0, 2), [['weg', 'oud1'], ['weg', 'oud2']]);
  assert.equal(log[2][0], 'nieuw');
  assert.equal(log[2][1].factorType, 'totp');
  assert.equal(log[2][1].issuer, UITGEVER);
});

test('instellen kan niet als er al een code is, en zegt het bij een fout', async () => {
  assert.equal(await code(() => nep({ factoren: [{ id: 'a', factor_type: 'totp', status: 'verified' }] }).tf.startInstellen()), 'AL_INGESTELD');
  assert.equal(await code(() => nep({ enroll: () => ({ data: null, error: { status: 429 } }) }).tf.startInstellen()), 'RATE_LIMIT');
  assert.equal(await code(() => nep({ enroll: () => ({ data: { id: 'x', totp: {} }, error: null }) }).tf.startInstellen()), 'INSTELLEN_MISLUKT');
});

test('bevestigen: alleen 6 cijfers gaan naar de dienst, foute codes krijgen een eigen melding', async () => {
  const { tf, log } = nep();
  assert.equal(await code(() => tf.bevestig('f1', '12345')), 'CODE_VORM');
  assert.equal(await code(() => tf.bevestig('f1', 'abcdef')), 'CODE_VORM');
  assert.equal(log.length, 0, 'een code in de verkeerde vorm gaat niet naar Supabase');
  assert.deepEqual(await tf.bevestig('f1', ' 123 456 '), { ok: true });
  assert.deepEqual(log, [['code', { factorId: 'f1', code: '123456' }]]);
  assert.equal(await code(() => tf.bevestig(null, '123456')), 'GEEN_FACTOR');
  assert.equal(await code(() => nep({ verify: () => ({ data: null, error: { code: 'mfa_verification_failed', status: 422 } }) }).tf.bevestig('f1', '123456')), 'CODE_FOUT');
  assert.equal(await code(() => nep({ verify: () => ({ data: null, error: { status: 429 } }) }).tf.bevestig('f1', '123456')), 'RATE_LIMIT');
  assert.equal(await code(() => nep({ verify: () => ({ data: null, error: { status: 500 } }) }).tf.bevestig('f1', '123456')), 'BEVESTIGEN_MISLUKT');
});

test('een onverwachte fout wordt een nette melding', async () => {
  const tf = createTweedeFactor({ auth: { mfa: { getAuthenticatorAssuranceLevel: async () => { throw new TypeError('netwerk'); } } } });
  assert.equal(await code(() => tf.stand()), 'NETWORK_ERROR');
  assert.equal(await code(() => createTweedeFactor(null).stand()), 'CONFIG_REQUIRED');
});
