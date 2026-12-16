// Maakt de drie voorbeeldrapporten (Highlights, Verdieping, Compleet) met verzonnen, duidelijk
// synthetische gegevens. Alleen om de opmaak te beoordelen; niets hiervan komt in de app of in
// een echt rapport terecht. Gebruik: node scripts/report-samples.mjs <uitvoermap>
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { maakRapportPdf } from '../lib/server/report-pdf.mjs';
import { beschikbareGrafieken, bouwRapport, kiesHoogtepunten, TEMPLATES } from '../assets/features/coach/report-model.js';

const uit = process.argv[2] || '.local/rapport-voorbeelden';
const p = (date, value) => ({ date, value, source: 'voorbeeld' });
const dag = (van, n) => { const d = new Date(`${van}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const periode = { van: '2026-08-21', tot: '2026-09-17', dagen: 28 };
const dagen = Array.from({ length: 28 }, (_, i) => dag(periode.van, i));
const golf = (basis, stap, ruis, i) => Number((basis + stap * i + Math.sin(i * 1.7) * ruis).toFixed(1));

// Een klant in een cut: gewicht en vet dalen, kracht stijgt bij gelijke herhalingen.
const voortgang = {
  series: {
    weight: dagen.filter((_, i) => i % 7 !== 3 && i !== 12).map((d, i) => p(d, golf(84.6, -0.075, 0.25, i))),
    fatPct: [0, 7, 14, 21, 27].map(i => p(dagen[i], golf(22.8, -0.17, 0.1, i / 7))),
    muscleKg: [0, 14, 27].map(i => p(dagen[i], golf(64.1, 0.02, 0.05, i / 7))),
    energy: dagen.filter((_, i) => i % 3 !== 2).map((d, i) => p(d, Math.max(4, Math.min(9, Math.round(5.4 + i * 0.09 + Math.sin(i) * 0.9))))),
    sleep: dagen.filter((_, i) => i % 3 !== 2).map((d, i) => p(d, Number((6.6 + i * 0.03 + Math.sin(i * 0.8) * 0.4).toFixed(1)))),
    steps: dagen.filter((_, i) => i % 4 !== 1).map((d, i) => p(d, Math.round(7400 + i * 95 + Math.sin(i * 1.3) * 900))),
    protein: dagen.filter((_, i) => i % 5 !== 4).map((d, i) => p(d, Math.round(152 + Math.sin(i) * 9))),
    kcal: dagen.filter((_, i) => i % 5 !== 4).map((d, i) => p(d, Math.round(2140 + Math.sin(i * 0.9) * 110))),
    sessionVolume: [0, 2, 4, 7, 9, 11, 14, 16, 18, 21, 23, 25].map((i, n) => p(dagen[i], 4100 + n * 70)),
    mood: [], stress: [], leanKg: [], carbs: [], fat: [],
  },
  exercises: [{ id: 'ex_squat', name: 'Back squat' }, { id: 'ex_bench', name: 'Bankdrukken' }],
  strength: {
    ex_squat: {
      topSet: [0, 7, 14, 21, 25].map((i, n) => ({ ...p(dagen[i], 92.5 + n * 2.5), reps: 6, setNum: 3 })),
      e1rm: [0, 7, 14, 21, 25].map((i, n) => ({ ...p(dagen[i], Number(((92.5 + n * 2.5) * (1 + 6 / 30)).toFixed(1))), reps: 6, weight: 92.5 + n * 2.5, estimated: true, formula: 'epley' })),
    },
    ex_bench: { topSet: [2, 9, 16, 23].map((i, n) => ({ ...p(dagen[i], 70 + n * 1.25), reps: 8, setNum: 3 })) },
  },
};

// Een tweede klant met een lange dubbele voornaam en lange coachteksten, om te tonen dat er
// niets afgekapt wordt en dat de alinea's blijven staan zoals de coach ze typte.
const LANG = {
  naam: 'Alexandra-Wilhelmina',
  boodschap: 'Vier weken geleden stond je voor de keuze om het rustiger aan te doen of je ritme vast te houden in een periode met veel werk, een verhuis en twee weekends weg. Je hebt gekozen om te blijven opdagen.\n\nDat zie ik terug in bijna elke reeks hieronder. Niet omdat elke sessie perfect was, wel omdat je er ook stond op de dagen dat het niet vanzelf ging. Dat is het verschil tussen een goede maand en een maand die telt.',
  focus: 'De komende vier weken houden we hetzelfde aantal trainingen aan en leggen we de nadruk op je slaap. Zeven uur is haalbaar in jouw week, en het is de enige knop waar we nog niet echt aan gedraaid hebben. Alles wat daarna komt, bouwt daarop verder.',
};

function rapport(template, lang = false) {
  const lijst = beschikbareGrafieken(voortgang, periode, { gepland: 3, doel: 'cut', oefeningId: 'ex_squat' });
  const aantal = TEMPLATES.find(t => t.key === template).grafieken;
  const selectie = kiesHoogtepunten(lijst, aantal);
  const toelichting = {
    strength: 'Zelfde zes herhalingen, meer gewicht op de stang. Dat is echte kracht.',
    weight: 'Weekgemiddelden, geen dagcijfers. De lijn zegt meer dan één weging.',
    sessions: 'Drie per week afgesproken, drie per week gedaan. Daar draait alles om.',
    sleep: 'Iets meer slaap per nacht. Klein verschil, groot effect op je energie.',
  };
  const rap = bouwRapport({
    klant: { naam: lang ? LANG.naam : 'Jonas', email: lang ? 'alexandra@mdk.example.test' : 'jonas@mdk.example.test' },
    periode, template, grafieken: lijst, selectie,
    teksten: {
      perGrafiek: toelichting,
      boodschap: lang ? LANG.boodschap : 'Vier weken op rij drie trainingen, en je gewicht zakt precies zoals we het wilden. Niet met honger, wel met discipline.',
      focus: lang ? LANG.focus : 'Slaap voor 23 uur op weekdagen. De rest volgt vanzelf.',
    },
    coach: { naam: 'Maxime' },
  });
  // De voetnoot zegt eerlijk dat dit een selectie is; dat hoort ook in een voorbeeld te staan.
  rap.selectieVan = lijst.filter(g => g.beschikbaar).length;
  return rap;
}

await mkdir(uit, { recursive: true });
for (const [template, lang, achtervoegsel] of [
  ['highlights', false, 'highlights'], ['verdieping', false, 'verdieping'], ['compleet', false, 'compleet'],
  ['compleet', true, 'compleet-lange-teksten'],
]) {
  const { bytes, paginas } = await maakRapportPdf(rapport(template, lang));
  const bestand = path.join(uit, `mdk-voortgangsrapport-voorbeeld-${achtervoegsel}.pdf`);
  await writeFile(bestand, bytes);
  console.log(`${bestand}: ${paginas} pagina(s), ${Math.round(bytes.length / 1024)} kB`);
}
