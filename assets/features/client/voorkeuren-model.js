// Kleine voorkeuren van de klant die op elk toestel moeten gelden (19/11/2026): de taal van de app en het lichaam
// van de spierfiguur. Ze staan bij zijn eigen account (user_metadata van Supabase Auth): geen extra tabel, en een
// klant leest en schrijft alleen de zijne. De coach ziet ze niet. Dit bestand is pure logica, zonder browser.
export const VOORKEUREN=Object.freeze({taal:Object.freeze(['nl','en']),lichaam:Object.freeze(['man','vrouw'])});
const heeft=(object,sleutel)=>Object.prototype.hasOwnProperty.call(object,sleutel);
export const geldigeVoorkeur=(naam,waarde)=>heeft(VOORKEUREN,naam)&&VOORKEUREN[naam].includes(waarde);
// Uit de gebruikersgegevens van een sessie: per voorkeur de geldige waarde, of null als er geen (geldige) staat.
export function voorkeurenUit(metadata){
 const bron=metadata&&typeof metadata==='object'?metadata:{};
 return Object.fromEntries(Object.keys(VOORKEUREN).map(naam=>[naam,geldigeVoorkeur(naam,bron[naam])?bron[naam]:null]));
}
