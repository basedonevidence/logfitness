// Pure validatie voor "klant toevoegen" door de coach. Geen netwerk, geen database.
// Dezelfde regels gelden op de server als in het formulier, zodat de coach dezelfde
// melding ziet voor hij verstuurt als erna.
export class CoachClientError extends Error {
 constructor(status,code,message){super(message);this.status=status;this.code=code;}
}
const fail=(status,code,message)=>{throw new CoachClientError(status,code,message);};
// Zelfde vorm als het inlogscherm gebruikt: één apenstaartje, een punt in het domein, geen spaties.
const EMAIL=/^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Stuurtekens en regelovergangen horen niet in een naam; ze maken de klantenkaart onleesbaar.
const CONTROL=/[\u0000-\u001f\u007f]/g;

export function normalizeEmail(raw){
 const email=String(raw??'').replace(CONTROL,'').trim().toLowerCase();
 if(!email)fail(400,'VALIDATION','Vul het e-mailadres van je klant in.');
 if(email.length>254||!EMAIL.test(email))fail(400,'VALIDATION','Vul een geldig e-mailadres in.');
 return email;
}
export function normalizeVoornaam(raw){
 const voornaam=String(raw??'').replace(CONTROL,' ').replace(/\s+/g,' ').trim();
 if(!voornaam)fail(400,'VALIDATION','Vul de voornaam van je klant in.');
 if(voornaam.length>80)fail(400,'VALIDATION','Houd de voornaam onder 80 tekens.');
 return voornaam;
}
// uitlegmail (26/11/2026): standaard aan; false stuurt geen mail.
export function validateNewClient(body){
 if(!body||typeof body!=='object'||Array.isArray(body))fail(400,'INVALID_REQUEST','Het verzoek bevat ongeldige gegevens.');
 const extra=Object.keys(body).filter(key=>!['email','voornaam','uitlegmail'].includes(key));
 if(extra.length)fail(400,'INVALID_REQUEST','Het verzoek bevat ongeldige velden.');
 if(body.uitlegmail!==undefined&&typeof body.uitlegmail!=='boolean')fail(400,'INVALID_REQUEST','Het verzoek bevat ongeldige velden.');
 return {email:normalizeEmail(body.email),voornaam:normalizeVoornaam(body.voornaam),uitlegmail:body.uitlegmail!==false};
}
