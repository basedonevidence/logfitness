// Kleine voorkeuren van de klant die op elk toestel moeten gelden (19/11/2026): de taal van de app en het lichaam
// van de spierfiguur. Ze staan bij zijn eigen account (user_metadata van Supabase Auth): geen extra tabel, en een
// klant leest en schrijft alleen de zijne. De coach ziet ze niet. Dit bestand is pure logica, zonder browser.
//
// Sinds versie 1.1 (22/12/2026) staan er ook drie eigen keuzes bij, die de server meeleest (docs/api-app11.md):
//   dagboek_vragen     de vragen die de klant op zijn kaart in het Dagboek wil: de volledige lijst, leeg mag
//   gewicht_verborgen  de kaart Gewicht op Progressie niet tonen
//   porties_in_gram    hoeveelheden bij voeding liever in gram dan in stuks of sneetjes
const jaNee=waarde=>typeof waarde==='boolean';
// Enkel de vorm: welke vragen er bestaan, staat in dagboek-vragen.js, en de server laat een onbekende gewoon weg.
const lijstVanIds=waarde=>Array.isArray(waarde)&&waarde.length<=40&&new Set(waarde).size===waarde.length&&waarde.every(id=>typeof id==='string'&&/^[A-Za-z]{2,30}$/.test(id));
// Per voorkeur de toegelaten waarden, of een regel die zegt of een waarde mag.
export const VOORKEUREN=Object.freeze({taal:Object.freeze(['nl','en']),lichaam:Object.freeze(['man','vrouw']),dagboek_vragen:lijstVanIds,gewicht_verborgen:jaNee,porties_in_gram:jaNee});
const heeft=(object,sleutel)=>Object.prototype.hasOwnProperty.call(object,sleutel);
export function geldigeVoorkeur(naam,waarde){
 const regel=heeft(VOORKEUREN,naam)?VOORKEUREN[naam]:null;
 return typeof regel==='function'?regel(waarde):Boolean(regel?.includes(waarde));
}
// Uit de gebruikersgegevens van een sessie: per voorkeur de geldige waarde, of null als er geen (geldige) staat.
export function voorkeurenUit(metadata){
 const bron=metadata&&typeof metadata==='object'?metadata:{};
 return Object.fromEntries(Object.keys(VOORKEUREN).map(naam=>[naam,geldigeVoorkeur(naam,bron[naam])?bron[naam]:null]));
}
