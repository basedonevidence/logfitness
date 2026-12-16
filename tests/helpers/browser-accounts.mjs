// Voor de browsertests: een synthetisch account klaarzetten zoals een echte gebruiker die al eens door de
// eerste schermen ging (27/11/2026). Twee schermen kwamen er op 26/11 bij, en elke test botste erop:
// - een klant krijgt eenmalig het keuzevenster voor de AI-functies (`assets/ui/ai-keuze-eens.js`); zonder keuze
//   staat de AI uit en ligt het venster over de pagina;
// - een coach of beheerder komt alleen nog binnen met een gekozen wachtwoord en de code uit een app (sessie op
//   aal2, `assets/supabase.js`); een sessie uit een mailcode alleen (aal1) gaat terug naar het inlogscherm.
// `testKlaar` zet beide recht via de echte wegen: een regel in `consents` zoals de schakelaars op Meer die schrijven,
// en een echte TOTP-code tegen de lokale Supabase. Een test die net het venster, een weigering of de tweede stap
// zelf bewaakt, roept dit niet aan (of zet daarna zijn eigen stand).
import {createHmac,randomUUID} from 'node:crypto';
import {AI_SCOPES,aiKeuze} from '../../assets/features/client/consent-model.js';

const check=r=>{if(r.error)throw Error(r.error.message);return r.data;};

// De klant zette alle AI-functies zelf aan (fotoherkenning, het MDK’tje, de gesprekskopie zonder naam).
export async function geefAiToestemming(admin,userId,{aan=true}={}){
 check(await admin.from('consents').insert(AI_SCOPES.map(({key})=>({user_id:userId,data:aiKeuze(key,aan,randomUUID())}))));
}

// De code van 6 cijfers die een app op dit moment toont (RFC 6238: HMAC-SHA1, stappen van 30 seconden).
export function totpCode(geheim,nu=Date.now()){
 const alfabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';let bits='';
 for(const teken of String(geheim).toUpperCase().replace(/=+$/,'')){const i=alfabet.indexOf(teken);if(i<0)throw Error('Geen geldig geheim.');bits+=i.toString(2).padStart(5,'0');}
 const sleutel=Buffer.from(bits.match(/.{8}/g).map(b=>parseInt(b,2)));
 const teller=Buffer.alloc(8);teller.writeBigUInt64BE(BigInt(Math.floor(nu/30000)));
 const h=createHmac('sha1',sleutel).update(teller).digest(),o=h[h.length-1]&15;
 return String((h.readUInt32BE(o)&0x7fffffff)%1e6).padStart(6,'0');
}

// De tweede stap van een coach: een code instellen en bevestigen. Geeft de sessie op aal2 terug.
// `db` is de aangemelde Supabase-client van dat account (uit de mailcode, aal1).
export async function naarAal2(db){
 const factor=check(await db.auth.mfa.enroll({factorType:'totp',friendlyName:`Test ${randomUUID().slice(0,8)}`}));
 // Net op de grens van twee stappen kan een code al verlopen zijn: dan nog één keer met de volgende.
 let uit=await db.auth.mfa.challengeAndVerify({factorId:factor.id,code:totpCode(factor.totp.secret)});
 if(uit.error){await new Promise(klaar=>setTimeout(klaar,1500));uit=await db.auth.mfa.challengeAndVerify({factorId:factor.id,code:totpCode(factor.totp.secret)});}
 check(uit);
 const sessie=check(await db.auth.getSession()).session;
 if(!sessie)throw Error('Geen sessie na de tweede stap.');
 return sessie;
}

// Eén aanroep per account, na de aanmelding met de mailcode. Geeft de sessie terug die de test in de browser zet.
// - klant: alle AI-functies aan (tenzij `ai:false`), de sessie blijft wat ze was;
// - coach of beheerder: het kenmerk "wachtwoord gekozen" op het account en de sessie naar aal2.
export async function testKlaar({admin,db,user,session,rol='client',ai=true}){
 if(['coach','admin'].includes(rol)){
  check(await admin.auth.admin.updateUserById(user.id,{user_metadata:{...(user.user_metadata||{}),wachtwoord_gekozen:true}}));
  return naarAal2(db);
 }
 if(ai)await geefAiToestemming(admin,user.id);
 return session;
}
