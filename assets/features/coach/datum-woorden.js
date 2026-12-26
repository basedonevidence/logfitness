// Datums en kleine getallen in gewone woorden, voor de schermen van de coach (22/12/2026). Geen DOM, geen taalkeuze:
// de coachkant is Nederlands. Een datum is altijd JJJJ-MM-DD.
const MAANDEN=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
const WEEKDAGEN=['zondag','maandag','dinsdag','woensdag','donderdag','vrijdag','zaterdag'];
const GETALLEN=['nul','één','twee','drie','vier','vijf','zes','zeven','acht','negen','tien'];
const middag=datum=>new Date(`${datum}T12:00:00Z`);

export const dagenTussen=(van,tot)=>Math.round((middag(tot)-middag(van))/86400000);
export const weekdag=datum=>WEEKDAGEN[middag(datum).getUTCDay()];
export const getalWoord=n=>GETALLEN[n]??String(n);
const hoofdletter=tekst=>tekst.charAt(0).toUpperCase()+tekst.slice(1);

// "20 december", met het jaar erbij als het een ander jaar is dan vandaag.
export function datumVoluit(datum,vandaag){
 const d=middag(datum),jaar=d.getUTCFullYear();
 return `${d.getUTCDate()} ${MAANDEN[d.getUTCMonth()]}${vandaag&&String(jaar)!==vandaag.slice(0,4)?` ${jaar}`:''}`;
}
// In een zin: "vandaag", "gisteren", "zondag" (hoogstens zes dagen terug), anders "17 december".
export function dagInZin(datum,vandaag){
 const dagen=dagenTussen(datum,vandaag);
 return dagen===0?'vandaag':dagen===1?'gisteren':dagen>1&&dagen<7?weekdag(datum):`op ${datumVoluit(datum,vandaag)}`;
}
// Als titel van een regel of een dag: "Vandaag" of "Maandag 21 december".
export const dagTitel=(datum,vandaag)=>datum===vandaag?'Vandaag':hoofdletter(`${weekdag(datum)} ${datumVoluit(datum,vandaag)}`);
