// De taal bij het account (19/11/2026): welke taal wint, en moet de pagina herladen? Pure logica, zonder browser.
//
// Er zijn drie plekken waar een taal kan staan:
//   browser   wat in deze browser bewaard is ('nl', 'en' of niets);
//   wacht     een keuze die de klant in deze browser zelf maakte en die nog niet bij zijn account bewaard is;
//   account   wat bij het account bewaard is (assets/services/voorkeuren.js).
// De regels:
//   1. Een eigen keuze die nog wacht, wint: ze gaat naar het account. Zo werkt wisselen ook zonder verbinding, en
//      wordt een keuze op het inlogscherm na het aanmelden de taal van het account.
//   2. Anders wint het account als de browser geen of een andere taal heeft. De pagina herlaadt alleen als ze in een
//      andere taal getekend is; daarna staan browser en account gelijk en gebeurt er niets meer.
//   3. Heeft het account nog geen taal en de browser wel (een keuze van voor 19/11/2026), dan gaat die naar het account.
const TALEN=['nl','en'],STANDAARD='nl';
const geldig=code=>TALEN.includes(code)?code:null;
export function taalBesluit({browser=null,wacht=null,account=null,actief=STANDAARD}={}){
 const inBrowser=geldig(browser),bijAccount=geldig(account),getekend=geldig(actief)||STANDAARD;
 let eigen=geldig(wacht);
 const uit={zetBrowser:null,bewaarAccount:null,wisWacht:false,herladen:false};
 // Een merkteken zonder de keuze erbij (de opslag is half gewist) telt niet.
 if(wacht!=null&&(!eigen||eigen!==inBrowser)){eigen=null;uit.wisWacht=true;}
 if(eigen){
  if(bijAccount===eigen)uit.wisWacht=true;else uit.bewaarAccount=eigen;
  return uit;
 }
 if(bijAccount){
  if(bijAccount!==(inBrowser||STANDAARD)){uit.zetBrowser=bijAccount;uit.herladen=bijAccount!==getekend;}
  return uit;
 }
 if(inBrowser)uit.bewaarAccount=inBrowser;
 return uit;
}
