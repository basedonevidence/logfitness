import test from 'node:test';
import assert from 'node:assert/strict';
import {validateNewClient,normalizeEmail,normalizeVoornaam,CoachClientError} from '../lib/server/coach-client-model.mjs';

test('een nieuwe klant vraagt een geldig e-mailadres en een voornaam',()=>{
 assert.deepEqual(validateNewClient({email:'  Nieuw.Klant@Voorbeeld.BE ',voornaam:'  Jan  Peter '}),{email:'nieuw.klant@voorbeeld.be',voornaam:'Jan Peter',uitlegmail:true});
 // De uitlegmail staat standaard aan; alleen false zet ze uit, en alleen ja/nee mag (26/11/2026).
 assert.equal(validateNewClient({email:'a@b.be',voornaam:'A',uitlegmail:false}).uitlegmail,false);
 assert.throws(()=>validateNewClient({email:'a@b.be',voornaam:'A',uitlegmail:'nee'}),/ongeldige velden/);
 for(const [body,melding] of [
  [{email:'',voornaam:'Jan'},/e-mailadres van je klant in/],
  [{email:'geen-adres',voornaam:'Jan'},/geldig e-mailadres/],
  [{email:'jan@voorbeeld',voornaam:'Jan'},/geldig e-mailadres/],
  [{email:'jan @voorbeeld.be',voornaam:'Jan'},/geldig e-mailadres/],
  [{email:`${'a'.repeat(250)}@voorbeeld.be`,voornaam:'Jan'},/geldig e-mailadres/],
  [{email:'jan@voorbeeld.be',voornaam:'   '},/voornaam van je klant in/],
  [{email:'jan@voorbeeld.be',voornaam:'x'.repeat(81)},/onder 80 tekens/],
 ]) assert.throws(()=>validateNewClient(body),melding);
});

test('het verzoek aanvaardt niets meer dan e-mailadres en voornaam',()=>{
 // Een coach mag geen rol of een andere coach meesturen.
 assert.throws(()=>validateNewClient({email:'jan@voorbeeld.be',voornaam:'Jan',role:'admin'}),/ongeldige velden/);
 assert.throws(()=>validateNewClient({email:'jan@voorbeeld.be',voornaam:'Jan',coach_id:'iemand-anders'}),/ongeldige velden/);
 for(const body of [null,'tekst',[]]) assert.throws(()=>validateNewClient(body),/ongeldige gegevens/);
});

test('stuurtekens en regelovergangen komen nooit in de naam of het adres terecht',()=>{
 assert.equal(normalizeVoornaam('Jan\nPeter'),'Jan Peter');
 assert.equal(normalizeVoornaam('Jan\tPeter'),'Jan Peter');
 assert.equal(normalizeVoornaam('Jan\u0000Peter'),'Jan Peter');
 assert.equal(normalizeEmail('JAN@VOORBEELD.BE'),'jan@voorbeeld.be');
 assert.equal(normalizeEmail('jan@voorbeeld.be\n'),'jan@voorbeeld.be');
 const error=(()=>{try{normalizeEmail('x');}catch(failure){return failure;}})();
 assert.ok(error instanceof CoachClientError);
 assert.equal(error.status,400);assert.equal(error.code,'VALIDATION');
});
