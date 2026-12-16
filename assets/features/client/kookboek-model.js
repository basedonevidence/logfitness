// Zuivere logica voor de brug naar het kookboek, zonder DOM. De teksten staan hier zodat ze
// te testen zijn en overal hetzelfde klinken.
export const KOOKBOEK_URL='https://kookboek.meerdankrachttraining.com';

/** Het adres dat de server teruggeeft mag alleen gevolgd worden als het een echt handoff-adres
 *  is over https (of naar een lokale testserver). */
export function handoffAdresGeldig(url){
 try{
  const u=new URL(String(url||''));
  const lokaal=u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname);
  return (u.protocol==='https:'||lokaal)&&u.searchParams.get('op')==='handoff'&&Boolean(u.searchParams.get('token_hash'));
 }catch{return false;}
}

/** Wat de klant leest als de doorlogin niet lukt. Altijd met de uitweg: zelf een code aanvragen. */
export function handoffMelding(code){
 const uitweg='Probeer het straks opnieuw. Logde je al eerder in het kookboek in, dan kun je daar ook een inlogcode aanvragen met het e-mailadres van je account.';
 switch(code){
  case 'KOOKBOEK_NOT_CONFIGURED':return {titel:'Het kookboek staat klaar, de doorlogin nog niet.',uitleg:uitweg};
  case 'AUTH_REQUIRED':return {titel:'Je sessie is verlopen.',uitleg:'Log opnieuw in en probeer het dan nog eens.'};
  case 'RATE_LIMITED':return {titel:'Even wachten.',uitleg:'Je probeerde het net al een paar keer. Wacht een paar minuten en probeer dan opnieuw.'};
  case 'OFFLINE':return {titel:'Geen verbinding.',uitleg:'Controleer je internetverbinding en probeer opnieuw.'};
  default:return {titel:'Automatisch inloggen lukte niet.',uitleg:uitweg};
 }
}
