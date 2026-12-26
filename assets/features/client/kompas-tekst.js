// De tekst van Kompas in de taal van de klant (taalkeuze fase 3, 19/11/2026).
//
// De modellen van Kompas (kompas-model.js, kompas-advice-model.js, kompas-targets-model.js) en de controles van de
// schemabouwer (features/coach/program-domain.js) worden ook door de server en het coachportaal geladen. Ze blijven
// daarom Nederlands en laden taal.js niet. Dit bestand hoort alleen bij de klant-app: het maakt van hun lijsten en
// meldingen de tekst die de klant leest. In het Nederlands geeft elke functie exact terug wat het model gaf.
//
// Niet vertaald: de naam van een schema, een training en een oefening, en wat de klant zelf typte.
import {t,taal,meervoud,heeftVertaling} from '../../ui/taal.js';
import {GOALS,EXPERIENCE,EQUIPMENT,statusLabel} from './kompas-model.js';
import {KOMPAS_TARGET_FIELDS} from './kompas-targets-model.js';

const naam=(lijst,sleutel)=>lijst.find(([k])=>k===sleutel)?.[1]||sleutel;

// "2 trainingen, 3 oefeningen" onder de naam van een schema (programSummary in kompas-model.js).
export function schemaSamenvatting(program){
 const trainingen=program?.workouts||[];
 const oefeningen=trainingen.reduce((som,w)=>som+(w.exercises?.length||0),0);
 return `${meervoud(trainingen.length,'{n} training','{n} trainingen')}, ${meervoud(oefeningen,'{n} oefening','{n} oefeningen')}`;
}
// De regel boven de bouwer: doel, dagen, ervaring en materiaal (intakeSummary in kompas-model.js).
export function intakeTekst(intake){
 if(!intake)return '';
 return [t(naam(GOALS,intake.goal)),t('{n}× per week',{n:intake.days_per_week}),t(naam(EXPERIENCE,intake.experience)).split(' (')[0],(intake.equipment||[]).map(sleutel=>t(naam(EQUIPMENT,sleutel))).join(', ')].filter(Boolean).join(' · ');
}
// Het doel van een schema op de kaart in de lijst; leeg als de klant geen doel koos.
export function doelTekst(program){
 const sleutel=program?.intake?.goal;
 return sleutel?t(GOALS.find(([k])=>k===sleutel)?.[1]||''):'';
}
// De pil op de kaart van een schema dat niet actief is (statusLabel in kompas-model.js).
export const statusTekst=status=>t(statusLabel(status));

// --- Meldingen -----------------------------------------------------------------------------------------------
// De controles gooien hun melding in het Nederlands. Hier krijgt de klant ze in zijn taal. Een melding die hier
// niet herkend wordt (van de server of van de datalaag), blijft staan zoals ze is.
const veldTekst=veld=>{const m=veld.match(/^Training (\d+): naam$/);return m?t('Training {n}: naam',{n:m[1]}):t(veld);};
const GETAL='(-?\\d+(?:\\.\\d+)?)';
// De vormen van validateProgramDraft (program-domain.js): `${veld}: …`, met het veld en de grenzen ingevuld.
const SCHEMA_VORMEN=[
 [/^(.+): vul dit veld in, maximaal (\d+) tekens\.$/,m=>t('{veld}: vul dit veld in, maximaal {max} tekens.',{veld:veldTekst(m[1]),max:m[2]})],
 [/^(.+): maximaal (\d+) tekens\.$/,m=>t('{veld}: maximaal {max} tekens.',{veld:veldTekst(m[1]),max:m[2]})],
 [/^(.+): vul een getal in\.$/,m=>t('{veld}: vul een getal in.',{veld:veldTekst(m[1])})],
 [new RegExp(`^(.+): gebruik een geheel getal tussen ${GETAL} en ${GETAL}\\.$`),m=>t('{veld}: gebruik een geheel getal tussen {min} en {max}.',{veld:veldTekst(m[1]),min:m[2],max:m[3]})],
 [new RegExp(`^(.+): gebruik een getal tussen ${GETAL} en ${GETAL}\\.$`),m=>t('{veld}: gebruik een getal tussen {min} en {max}.',{veld:veldTekst(m[1]),min:m[2],max:m[3]})],
 // Vooraan staat de naam die de klant aan de training gaf: die blijft zoals ze is.
 [/^(.*): kies 1 tot 50 oefeningen\.$/,m=>t('{naam}: kies 1 tot 50 oefeningen.',{naam:m[1]})],
];
// Een melding van de schemabouwer of van de intake (validateProgramDraft, validateIntake).
export function schemaFout(melding){
 if(taal()==='nl'||typeof melding!=='string')return melding;
 if(heeftVertaling(melding))return t(melding);
 for(const [vorm,maak] of SCHEMA_VORMEN){const m=melding.match(vorm);if(m)return maak(m);}
 return melding;
}
// Een melding bij het bewaren van de eigen voedingsdoelen (validateKompasTargets in kompas-targets-model.js).
export function doelFout(melding){
 if(taal()==='nl'||typeof melding!=='string')return melding;
 for(const veld of KOMPAS_TARGET_FIELDS){
  const heel=veld.step===1;
  if(melding!==`${veld.label}: kies een getal tussen 0 en ${veld.max}${heel?' zonder decimalen':''}.`)continue;
  const waarden={veld:t(veld.label),max:veld.max};
  return heel?t('{veld}: kies een getal tussen 0 en {max} zonder decimalen.',waarden):t('{veld}: kies een getal tussen 0 en {max}.',waarden);
 }
 return t(melding);
}
