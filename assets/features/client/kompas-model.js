// Pure Kompas helpers: intake validation, builder edits and program summaries. No DOM, no network.
export const GOALS=[['kracht','Sterker worden'],['spiermassa','Spiermassa opbouwen'],['vetverlies','Vet verliezen'],['conditie','Conditie en gezondheid'],['algemeen','Fit blijven']];
export const EXPERIENCE=[['beginner','Beginner (minder dan 1 jaar)'],['gemiddeld','Gemiddeld (1 tot 3 jaar)'],['gevorderd','Gevorderd (3 jaar of meer)']];
export const EQUIPMENT=[['gym','Volledige gym'],['barbell','Barbell en rek'],['dumbbells','Dumbbells'],['kettlebell','Kettlebell'],['machines','Machines'],['bands','Weerstandsbanden'],['lichaamsgewicht','Alleen lichaamsgewicht']];
const keys=list=>new Set(list.map(([key])=>key));
export function validateIntake(raw={}){
 const goal=String(raw.goal||'').trim(),experience=String(raw.experience||'').trim();
 // Doel is optioneel sinds okt '26 (wens Max): leeg = geen specifiek doel.
 if(goal&&!keys(GOALS).has(goal))throw Error('Kies je doel.');
 if(!keys(EXPERIENCE).has(experience))throw Error('Kies je ervaring.');
 const days=Number(raw.days_per_week);
 if(!Number.isInteger(days)||days<1||days>7)throw Error('Kies 1 tot 7 trainingsdagen per week.');
 const equipment=[...new Set((Array.isArray(raw.equipment)?raw.equipment:[]).map(String))];
 if(!equipment.length||equipment.some(item=>!keys(EQUIPMENT).has(item)))throw Error('Kies minstens één soort materiaal.');
 const limitations=String(raw.limitations||'').trim(),notes=String(raw.notes||'').trim();
 if(limitations.length>600||notes.length>600)throw Error('Houd beperkingen en wensen elk onder 600 tekens.');
 return {goal,experience,days_per_week:days,equipment,limitations,notes};
}
export function intakeSummary(intake){
 if(!intake)return '';
 const label=(list,key)=>list.find(([k])=>k===key)?.[1]||key;
 return [label(GOALS,intake.goal),`${intake.days_per_week}× per week`,label(EXPERIENCE,intake.experience).split(' (')[0],(intake.equipment||[]).map(key=>label(EQUIPMENT,key)).join(', ')].filter(Boolean).join(' · ');
}
export function isKompasProgram(row){return String(row?.data?.source||'')==='kompas';}
export function latestKompasPrograms(rows){
 const seen=new Map();
 for(const row of [...rows].sort((a,b)=>String(b.created_at||'').localeCompare(String(a.created_at||''))||Number(b.id)-Number(a.id))){
  const id=row.data?.program_id;if(!id||seen.has(id))continue;seen.set(id,row);
 }
 return [...seen.values()].filter(isKompasProgram);
}
// Het nummer waaronder een schema bewaard wordt. Hetzelfde schema nog eens versturen na een fout houdt zijn nummer: kwam het
// toch aan, dan komt er geen tweede versie bij. Paste de klant intussen iets aan, dan krijgt het een nieuw nummer, want bij
// een nummer dat de databank al kent, blijft de eerste versie staan. `vorige` is wat deze functie de vorige keer gaf.
export function bewaarPoging(vorige,schema,nummer=()=>crypto.randomUUID()){
 const inhoud=JSON.stringify(schema);
 return vorige?.inhoud===inhoud?vorige:{inhoud,nummer:nummer()};
}
export function versionCount(rows,programId){return rows.filter(row=>row.data?.program_id===programId).length;}
export function programSummary(program){
 const workouts=program?.workouts||[];
 const exercises=workouts.reduce((sum,w)=>sum+(w.exercises?.length||0),0);
 return `${workouts.length} ${workouts.length===1?'training':'trainingen'}, ${exercises} ${exercises===1?'oefening':'oefeningen'}`;
}
export function statusLabel(status){return ({concept:'Concept',actief:'Actief',pauze:'Gepauzeerd',afgerond:'Afgerond',vorig:'Vorig'})[status]||status||'Onbekend';}
export function executable(status){return ['actief','pauze','afgerond','vorig'].includes(String(status||''));}
export function validateQuestion(raw){
 const question=String(raw||'').trim().replace(/\s+/g,' ');
 if(question.length<10)throw Error('Stel een vraag van minstens 10 tekens.');
 if(question.length>1000)throw Error('Houd je vraag onder 1000 tekens.');
 return question;
}
