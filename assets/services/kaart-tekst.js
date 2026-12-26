// Kleine teksthulp voor de zinnen die de server zelf maakt (22/12/2026, versie 1.1: Progressie, de openingen van het
// MDK'tje en wat je vaak eet). De web-app, de iPhone en Android tonen die zinnen letterlijk, dus de schrijfwijze
// staat hier op één plaats: komma en punt per duizend in het Nederlands, een datum voluit, een oefening in kleine
// letters.
//
// De server kent `taal` uit het verzoek. Daarom geen t() uit assets/ui/taal.js: dat is de taal van één browser.
export const taalUit=waarde=>waarde==='en'?'en':'nl';
export const zeg=(taal,nl,en)=>taal==='en'?en:nl;

const LOCALE={nl:'nl-BE',en:'en-GB'};
// "2.300", "81,3". Hoogstens één cijfer na de komma, tenzij anders gevraagd. Nooit "-0".
export function getalTekst(waarde,taal='nl',cijfers=1){
 const n=Number(Number(waarde).toFixed(cijfers));
 return (n===0?0:n).toLocaleString(LOCALE[taal],{maximumFractionDigits:cijfers});
}
// "22 december", met het jaar erbij als dat niet het jaar van vandaag is.
export const datumTekst=(datum,vandaag,taal='nl')=>new Intl.DateTimeFormat(LOCALE[taal],{day:'numeric',month:'long',...(datum.slice(0,4)===String(vandaag).slice(0,4)?{}:{year:'numeric'}),timeZone:'UTC'}).format(new Date(`${datum}T12:00:00Z`));

const WEKEN={nl:['','een week','twee weken','drie weken','vier weken','vijf weken','zes weken','zeven weken','acht weken','negen weken','tien weken','elf weken'],
 en:['','one week','two weeks','three weeks','four weeks','five weeks','six weeks','seven weeks','eight weeks','nine weeks','ten weeks','eleven weeks']};
// Een periode van hoogstens 90 dagen in woorden: "drie weken", "zes weken", "drie maanden".
export function periodeTekst(dagen,taal='nl'){
 const weken=Math.max(1,Math.round(dagen/7));
 return WEKEN[taal][weken]||zeg(taal,'drie maanden','three months');
}

const rustig=tekst=>String(tekst??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim();
// Een tekst op één regel, hoogstens `max` tekens, op een woordgrens afgekapt.
export function kap(tekst,max){
 const heel=rustig(tekst);
 if(heel.length<=max)return heel;
 const grens=heel.slice(0,max).lastIndexOf(' ');
 return `${heel.slice(0,grens>max/2?grens:max-1).replace(/[\s.,;:!?-]+$/,'')}…`;
}
// De naam van een oefening in een zin: "Back Squat (barbell)" wordt "back squat".
export function oefenNaam(naam,max=60){
 const heel=rustig(naam),zonder=rustig(heel.replace(/\([^)]*\)/g,' '));
 return kap(zonder||heel.replace(/[()]/g,''),max).toLowerCase();
}
// "Je lunges gingen", "je bench press ging". Een oefening die op een s eindigt is meervoud, behalve press en biceps.
export const isMeervoud=naam=>/s$/i.test(naam)&&!/(?:ss|ceps)$/i.test(naam);
