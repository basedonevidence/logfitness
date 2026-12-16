// Tweede factor voor staf op de serverroutes (26/11/2026, doorlichting van de beveiliging, bevinding H1).
// Zelfde regel als private.tweede_factor_ok() in de databank: een coach of beheerder die een code uit de app heeft
// ingesteld, komt alleen door met een sessie die met die code bevestigd is (aal2). Wie nog geen code heeft, werkt
// zoals voorheen; het inlogscherm laat hem er eerst een instellen.
// Het token is op dat moment al door Supabase nagekeken (auth.getUser), dus zijn inhoud is te vertrouwen.
// Kan de server niet lezen of er een code is, dan gaat de deur dicht.
export const STAF=Object.freeze(['coach','admin']);
export const MFA_BOODSCHAP='Log opnieuw in met de code uit je app.';

export function tokenAal(token){
 try{return JSON.parse(Buffer.from(String(token).split('.')[1],'base64url').toString('utf8'))?.aal??null;}catch{return null;}
}

/** Mag deze aanvrager door? Klanten altijd; staf met een ingestelde code alleen met aal2. */
export async function tweedeFactorOk({token,userId,role,serverClient}={}){
 if(!STAF.includes(role))return true;
 if(tokenAal(token)==='aal2')return true;
 let uit;
 try{uit=await serverClient.auth.admin.mfa.listFactors({userId});}catch{return false;}
 if(!uit||uit.error||!Array.isArray(uit.data?.factors))return false;
 return !uit.data.factors.some(f=>f?.status==='verified');
}
