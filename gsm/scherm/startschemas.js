// De schema's waarmee iemand die pas begint meteen kan trainen: twee trainingen voor het hele lichaam, om af te wisselen.
// Elke training heeft een oefening voor de benen, een om te duwen, een om te trekken, een voor de achterkant van het
// lichaam en een voor de buik. Een gewicht staat er niet bij: dat kiest iedereen zelf.
//
// De id's komen uit data/exercises.json; tests/gsm-startschemas.test.mjs kijkt na of ze bestaan en een video hebben.
const OEFENINGEN = Object.freeze({
  fitness: [
    ['ex_028', 'ex_110', 'ex_019', 'ex_137', 'ex_034'], // Leg Press, Machine Chest Press, Seated Cable Row, Leg Curl, Plank
    ['ex_041', 'ex_121', 'ex_016', 'ex_125', 'ex_100'], // Goblet Squat, Shoulder Press Machine, Lat Pulldown, Hyperextension, Dead Bug
  ],
  thuis: [
    ['ex_10493', 'ex_054', 'ex_149', 'ex_141', 'ex_034'], // Prisoner Squat, Push-up (Knie), Superman, Glute Bridge, Plank
    ['ex_415', 'ex_054', 'ex_164', 'ex_141', 'ex_104'], // Walking Lunge, Push-up (Knie), Bird Dog, Glute Bridge, Side Plank
  ],
});
const NAMEN = Object.freeze({ fitness: 'Beginnen in de fitness', thuis: 'Beginnen thuis' }), TRAININGEN = Object.freeze(['Training A', 'Training B']);
const SETS = 3, HERHALINGEN = '8–12', SECONDEN = '20–30 seconden', OP_TIJD = new Set(['ex_034', 'ex_104']);

export const STARTKEUZES = Object.freeze(Object.keys(OEFENINGEN));
export const STARTOEFENINGEN = Object.freeze([...new Set(Object.values(OEFENINGEN).flat(2))]);
// `lijst` is data/exercises.json, `t` vertaalt de namen van het schema. Een oefening heet zoals in de lijst, en in het
// Engels zoals ze daar heet.
export function maakStartschema(keuze, { lijst, taal = 'nl', t = tekst => tekst, uuid = () => crypto.randomUUID() }) {
  const oefening = id => {
    const er = lijst.find(rij => rij.id === id); if (!er) throw new Error(`Deze oefening bestaat niet meer: ${id}`);
    return { exercise_id: er.id, exercise_name: taal === 'en' && er.name_en || er.name_nl, spiergroep: er.spiergroep, equipment: er.equipment, sets: SETS, reps_target: OP_TIJD.has(id) ? SECONDEN : HERHALINGEN, weight_target_kg: null, notes: '', rest_seconds: null, rpe_target: null };
  };
  return {
    program_id: uuid(), program_name: t(NAMEN[keuze]), description: '', status: 'actief', source: 'kompas', request_id: uuid(),
    workouts: OEFENINGEN[keuze].map((ids, i) => ({ workout_id: uuid(), workout_name: t(TRAININGEN[i]), workout_focus: '', duration_min: null, rpe_range: '', exercises: ids.map(oefening) })),
  };
}
