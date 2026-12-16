import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const lees=pad=>readFileSync(new URL(`../${pad}`,import.meta.url),'utf8');

// De inlogmail in de taal van de klant (taalkeuze fase 4, 19/11/2026). Het sjabloon is een Go-sjabloon van
// Supabase Auth en is hier niet uit te voeren; het is met een echte Auth-container getest (zie
// docs/inlogmail-tweetalig-2026-11-19.md). Deze test bewaakt de vorm: Nederlands letterlijk zoals het was, Engels
// alleen bij user_metadata.taal 'en', en dezelfde tekst in het stappenplan voor het gehoste project.
const VOORHEEN='<!doctype html><html lang="nl"><body><h1>Je MDK-inlogcode</h1><p>Vul deze eenmalige code in de app in:</p><p><strong>{{ .Token }}</strong></p><p>Heb je deze code niet aangevraagd? Dan hoef je niets te doen.</p></body></html>';
const VOORWAARDE='{{ if eq (printf "%v" .Data.taal) "en" }}';
const delen=sjabloon=>{
 const m=sjabloon.match(/^\{\{ if eq \(printf "%v" \.Data\.taal\) "en" \}\}([\s\S]*)\{\{ else \}\}([\s\S]*)\{\{ end \}\}\n?$/);
 assert.ok(m,'het sjabloon is één voorwaarde: Engels, anders Nederlands');
 return {en:m[1],nl:m[2]};
};

test('de inlogmail: Nederlands letterlijk zoals voorheen, Engels alleen als de klant Engels koos',()=>{
 const sjabloon=lees('supabase/templates/magic_link.html'),{en,nl}=delen(sjabloon);
 assert.equal(nl,VOORHEEN,'het Nederlandse deel is het vorige sjabloon, teken voor teken');
 assert.equal(en,'<!doctype html><html lang="en"><body><h1>Your MDK login code</h1><p>Enter this one-time code in the app:</p><p><strong>{{ .Token }}</strong></p><p>Did you not request this code? Then you do not need to do anything.</p></body></html>');
 // Dezelfde opbouw in beide talen: alleen de tekst en de taal van het document verschillen.
 const vorm=html=>html.replace(/>[^<]+</g,'><').replace(/lang="[a-z]+"/,'lang=""');
 assert.equal(vorm(en),vorm(nl));
 // Precies één voorwaarde, en de gegevens van de gebruiker worden alleen vergeleken, nooit afgedrukt.
 assert.equal(sjabloon.split('{{').length-1,5,'de voorwaarde, twee keer de code, else en end');
 assert.equal(sjabloon.split('.Data').length-1,1);
 assert.equal(sjabloon.split('{{ .Token }}').length-1,2);
 for(const deel of [en,nl]){assert.doesNotMatch(deel,/—|–/);assert.doesNotMatch(deel,/\p{Extended_Pictographic}/u);assert.doesNotMatch(deel,/Don.t Die/i);}
});

test('de inlogmail: het onderwerp volgt dezelfde regel, lokaal en in het stappenplan voor het gehoste project',()=>{
 const onderwerp=`${VOORWAARDE}Your MDK login code{{ else }}Je MDK-inlogcode{{ end }}`;
 const config=lees('supabase/config.toml');
 const blok=config.slice(config.indexOf('[auth.email.template.magic_link]'));
 assert.ok(blok.startsWith(`[auth.email.template.magic_link]\nsubject = '${onderwerp}'\ncontent_path = "./supabase/templates/magic_link.html"`),'het onderwerp staat als letterlijke TOML-tekst (enkele aanhalingstekens) in config.toml');
 // Wat Maxime in het dashboard plakt, is exact wat lokaal getest is.
 const plan=lees('docs/inlogmail-tweetalig-2026-11-19.md');
 assert.ok(plan.includes(`   \`\`\`text\n   ${onderwerp}\n   \`\`\``),'het onderwerp in het stappenplan');
 assert.ok(plan.includes(`   \`\`\`html\n   ${lees('supabase/templates/magic_link.html').trim()}\n   \`\`\``),'de inhoud in het stappenplan');
 assert.ok(plan.includes('Je MDK-inlogcode / Your MDK login code'),'het tweetalige onderwerp als uitweg');
});
