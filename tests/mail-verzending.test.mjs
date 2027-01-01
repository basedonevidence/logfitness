// Wat er echt naar de mailserver gaat (28/12/2026). De andere testen vervangen de verzender; hier loopt de echte mailcode
// (nodemailer) tegen een mailserver op deze computer. Er vertrekt nooit iets naar buiten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { nepMailserver } from './helpers/nep-mailserver.mjs';
import { MailOnzeker, verstuurRapport } from '../lib/server/report-mail.mjs';
import { verstuurMail } from '../lib/server/uitleg-mail.mjs';

const CODE = 'abcdefghijklmnop';
const PDF = Buffer.from('%PDF-1.4 proefrapport');
const RAPPORT = {
  ontvanger: 'testklant@mdk.example.test', onderwerp: 'Jouw MDK-voortgangsrapport', bericht: '', naam: 'Testklant',
  coachNaam: 'Testcoach', periode: '1 dec - 27 dec 2026', bestandsnaam: 'rapport.pdf', pdf: PDF,
};
const UITLEG = { ontvanger: 'testklant@mdk.example.test', onderwerp: 'Je app', tekst: 'Dag', html: '<p>Dag</p>' };
/** De twee soorten mail die met dezelfde instellingen vertrekken. */
const SOORTEN = [['rapport', env => verstuurRapport(RAPPORT, { env })], ['uitlegmail', env => verstuurMail(UITLEG, { env })]];

async function metServer(opties, proef) {
  const server = await nepMailserver({ wachtwoord: CODE, ...opties });
  try { await proef(server); } finally { await server.stop(); }
}

test('het rapport komt aan bij de mailserver, met de PDF als bijlage', () => metServer({}, async server => {
  await verstuurRapport(RAPPORT, { env: server.env(CODE) });
  assert.equal(server.berichten.length, 1);
  assert.match(server.berichten[0], /^To: testklant@mdk\.example\.test$/m);
  assert.match(server.berichten[0], /Content-Type: application\/pdf; name=rapport\.pdf/);
  assert.ok(server.berichten[0].includes(PDF.toString('base64')), 'precies deze PDF');
}));

for (const [soort, verstuur] of SOORTEN) {
  test(`${soort}: een app-wachtwoord van Google mag geplakt worden zoals het op het scherm staat`, () => metServer({}, async server => {
    const vormen = ['abcd efgh ijkl mnop', 'abcd\u00a0efgh\u00a0ijkl\u00a0mnop', `${CODE}\n`, ` ${CODE} `];
    for (const vorm of vormen) await verstuur(server.env(vorm));
    assert.deepEqual(server.wachtwoorden, vormen.map(() => CODE));
    assert.equal(server.berichten.length, vormen.length);
  }));

  test(`${soort}: een ander wachtwoord blijft letter voor letter zoals het is`, async () => {
    // De tweede telt ook zestien letters, maar niet in groepjes van vier.
    for (const wachtwoord of [' Mijn geheim, 12 ', 'paars fiets dak zon']) await metServer({ wachtwoord }, async server => {
      await verstuur(server.env(wachtwoord));
      assert.deepEqual(server.wachtwoorden, [wachtwoord]);
    });
  });

  test(`${soort}: valt de verbinding weg nadat het bericht vertrok, dan is het onzeker en niet zomaar te herhalen`, () => metServer({ valtWeg: true }, async server => {
    await assert.rejects(verstuur(server.env(CODE)), MailOnzeker);
    assert.equal(server.berichten.length, 1, 'de mailserver had het bericht al');
  }));

  test(`${soort}: een geweigerd wachtwoord of adres is een gewone fout, want er vertrok niets`, async () => {
    // De laatste weigering noemt een time-out, maar het is een antwoord: de mailserver nam niets aan.
    const gevallen = [[{}, 'verkeerd'], [{ weigering: '550 5.1.1 Onbekend adres' }, CODE], [{ weigering: '451 4.4.1 Lookup timed out' }, CODE]];
    for (const [opties, code] of gevallen) await metServer(opties, async server => {
      await assert.rejects(verstuur(server.env(code)), fout => !(fout instanceof MailOnzeker));
      assert.equal(server.berichten.length, 0);
    });
  });
}
