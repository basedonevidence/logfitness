import test from 'node:test';
import assert from 'node:assert/strict';
import {CONSENT_SCOPES,CONSENT_VERSION,SOURCE_VERSION,consentState,consentEvent} from '../assets/features/client/consent-model.js';

test('missing choices remain unknown and partial old rows preserve independent scope history',()=>{
 assert.equal(consentState([]).consent_1.value,null);
 const result=consentState([{data:{consent_1:'nee'}},{data:{consent_1:'ja',consent_2_export:'ja'}}]);
 assert.equal(result.consent_1.label,'Ingetrokken');assert.equal(result.consent_2_export.value,'ja');
});
test('refusal is not a grant and malformed legacy values are not interpreted as refusal',()=>{
 assert.equal(consentState([{data:{consent_1:'nee'}}]).consent_1.label,'Niet toegestaan');
 assert.equal(consentState([{data:{consent_1:'maybe'}}]).consent_1.value,null);
});
test('consent event records independent choices, exact wording, version and withdrawal without mutating prior state',()=>{
 const state=consentState([{data:{consent_1:'ja',consent_2_export:'nee'}}]);
 const event=consentEvent({consent_1:'nee',consent_2_export:'ja'},state,'event-example');
 assert.deepEqual(event.withdrawn_scopes,['consent_1']);assert.equal(event.consent_2_export,'ja');
 assert.equal(event.versie,CONSENT_VERSION);assert.equal(event.source_versie,SOURCE_VERSION);
 assert.equal(event.scope_text.consent_1,CONSENT_SCOPES[0].text);assert.equal(state.consent_1.value,'ja');
 assert.equal('id' in event,false);assert.equal('email' in event,false);
});
test('unanswered choices cannot silently become consent or refusal',()=>{
 assert.throws(()=>consentEvent({consent_1:'ja'},consentState([]),'event'),/Kies/);
});
