// Wat er van anderen in de telefoonversie zit, met de licentie erbij. De bouw schrijft het naar /licenties.txt; de
// privacypagina van de app verwijst ernaar.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

// Deze pakketten zitten al gebundeld in assets/vendor (scripts/build.mjs), dus de bouw ziet ze niet zelf.
const IN_VENDOR = ['@supabase/supabase-js', '@supabase/auth-js', '@supabase/functions-js', '@supabase/phoenix', '@supabase/postgrest-js', '@supabase/realtime-js', '@supabase/storage-js', 'iceberg-js', 'tslib', 'qrcode', 'dijkstrajs', 'zxing-wasm'];
const BESTANDEN = [
  ['LogFitness', 'LICENSE'],
  ['De oefenlijst (data/exercises.json)', 'data/OEFENLIJST-BRONNEN.md'],
  ['De tekeningen van de oefeningen (data/exercise-art)', 'data/exercise-art/ATTRIBUTION.md'],
  ['De spierkaart (data/spierkaart)', 'data/spierkaart/LICENSE.md'],
  ['Het lettertype Bebas Neue', 'assets/fonts/BEBAS-LICENSE.txt'],
];

function pakket(root, naam) {
  const map = path.join(root, 'node_modules', naam), over = JSON.parse(readFileSync(path.join(map, 'package.json'), 'utf8'));
  const bestand = readdirSync(map).filter(n => /^(licen[cs]e|copying|copyright)/i.test(n)).sort()[0], adres = over.homepage || over.repository?.url || over.repository || '';
  return { kop: `${naam} ${over.version} (${over.license})`, tekst: bestand ? readFileSync(path.join(map, bestand), 'utf8') : `Licentie: ${over.license}. ${adres}` };
}
export function licenties({ root, broncode, invoer = [] }) {
  const namen = new Set(IN_VENDOR);
  for (const pad of invoer) { const naam = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(pad)?.[1]; if (naam) namen.add(naam); }
  const delen = BESTANDEN.filter(([, bestand]) => existsSync(path.join(root, bestand))).map(([kop, bestand]) => ({ kop, tekst: readFileSync(path.join(root, bestand), 'utf8') }));
  delen.splice(1, 0, { kop: 'De oefenvideo’s, eigen figuren, eigen oefeningen en voedingslijst van MDK Personal Coaching', tekst: 'CC BY-SA 4.0 (https://creativecommons.org/licenses/by-sa/4.0/). Je mag ze gebruiken en aanpassen, met vermelding van "MDK Personal Coaching" en onder dezelfde licentie. De naam MDK, het logo en het MDK’tje horen daar niet bij.' });
  delen.push({ kop: 'Het lettertype Hanken Grotesk', tekst: 'Copyright 2021 The Hanken Grotesk Project Authors (https://github.com/marcologous/hanken-grotesk).\nSIL Open Font License, versie 1.1: dezelfde tekst als bij Bebas Neue hierboven.' });
  delen.push(...[...namen].sort().map(naam => pakket(root, naam)));
  delen.push({ kop: 'zxing-cpp, in zxing_reader.wasm (Apache-2.0)', tekst: 'https://github.com/zxing-cpp/zxing-cpp. De tekst van de Apache-licentie 2.0 staat hierboven bij @opentelemetry/api.' });
  const lijn = '='.repeat(78);
  return `LogFitness, de versie voor op je telefoon.\nDe broncode van deze versie: ${broncode}\n\n${delen.map(({ kop, tekst }) => `${lijn}\n${kop}\n${lijn}\n\n${tekst.trim()}\n`).join('\n')}`;
}
