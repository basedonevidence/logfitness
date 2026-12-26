// Welke kant een paginawissel in de klant-app op gaat. Wens van Maxime (13/11/2026): "transitie animaties wanneer
// mensen op een knop klikken zodat de app als een vloeiend geheel is".
//
// De vijf tabs liggen naast elkaar: van de ene naar de andere schuift de inhoud opzij. Een pagina achter een
// tab (een workout, de check-in, de metingen) ligt dieper: ernaartoe komt ze van rechts in beeld, terug schuift ze naar
// rechts weg, zoals op een telefoon. scripts/sync-klant-schil.mjs zet deze functie in de kop van elke klantpagina,
// zodat de richting vaststaat voor de pagina voor het eerst getekend wordt; de beweging zelf staat in
// assets/ui/vloei.css.
export const TABS=Object.freeze(['/app/','/app/programma.html','/app/voeding.html','/app/progressie.html','/app/meer.html']);
// Pagina's die nog een stap dieper liggen dan een gewone pagina achter een tab.
export const DIEP=Object.freeze({'/app/workout.html':2,'/app/account.html':2,'/app/metingen.html':2,'/app/feedback.html':2,'/app/foto.html':2,'/app/weeklog.html':2,'/app/dagboek.html':2});
// Pagina's zonder schil: van daaruit is er geen richting.
export const ZONDER=Object.freeze(['/app/login.html','/app/offline.html']);
export const SOORTEN=Object.freeze(['vooruit','terug','rechts','links']);

// De plek van een adres: het pad, zonder vraag of anker. Twee uitzonderingen, want dat zijn pagina's achter een tab:
// een schema op de trainingspagina (/app/programma.html?id=…) en een deel van Meer of Progressie (?deel=…).
export function plek(adres){
 var delen=String(adres||'').split('#')[0].split('?'),pad=delen[0],vraag=delen[1]||'';
 if(pad==='/app/index.html'||pad==='/app')pad='/app/';
 if(pad==='/app/programma.html'&&/(^|&)id=/.test(vraag))return pad+'?id';
 return (pad==='/app/meer.html'||pad==='/app/progressie.html')&&/(^|&)deel=/.test(vraag)?pad+'?deel':pad;
}

// van en naar zijn adressen (pad met vraag); terug = de klant ging terug in de geschiedenis. Geeft '' als er
// geen richting is.
export function overgangSoort(van,naar,terug=false,tabs=TABS,diep=DIEP,zonder=ZONDER){
 van=plek(van);naar=plek(naar);
 if(!van||!naar||van===naar||van.indexOf('/app/')!==0||naar.indexOf('/app/')!==0||zonder.indexOf(van)>=0||zonder.indexOf(naar)>=0)return '';
 const a=tabs.indexOf(van),b=tabs.indexOf(naar);
 if(a>=0&&b>=0)return b>a?'rechts':'links';
 if(b>=0)return 'terug';
 if(a>=0)return 'vooruit';
 const da=diep[van]||1,db=diep[naar]||1;
 if(da!==db)return db>da?'vooruit':'terug';
 return terug?'terug':'vooruit';
}

// Het script voor de kop van een klantpagina. Het onthoudt bij het verlaten welke pagina dit was, en zegt bij het
// openen aan de browser welke kant de overgang op moet; data-overgang op <html> draagt die richting. Kan de browser
// geen overgang tussen twee pagina's tekenen, of komt er geen (eerste keer openen, herladen), dan staat de pagina
// er gewoon: ze vervaagt zelf niet, want dat knippert bij elke lading. De inhoud verschijnt dan wel zacht
// (assets/ui/vloei.js).
// data-deel zegt voor de eerste tekening dat dit adres een deel van de pagina opent: haar kop wacht dan op de juiste titel.
export const SLEUTEL='mdk-vorige';
export function kopScript(){
 return `(function(){var TABS=${JSON.stringify(TABS)},DIEP=${JSON.stringify(DIEP)},ZONDER=${JSON.stringify(ZONDER)};${plek.toString()}
${overgangSoort.toString()}
var h=document.documentElement,hersteld=false;if(/[?&]deel=/.test(location.search))h.setAttribute('data-deel','');
function hier(){return location.pathname+location.search}
function richting(){var van='';try{van=sessionStorage.getItem(${JSON.stringify(SLEUTEL)})||''}catch(e){}
var n=performance.getEntriesByType?performance.getEntriesByType('navigation')[0]:null;
var s=overgangSoort(van,hier(),hersteld||!!(n&&n.type==='back_forward'));
if(s)h.setAttribute('data-overgang',s);else h.removeAttribute('data-overgang');return s}
var eerste=richting();
addEventListener('pageshow',function(e){if(e.persisted)hersteld=true});
addEventListener('pagereveal',function(e){var s=hersteld?richting():eerste;
if(s&&e.viewTransition&&e.viewTransition.types)try{e.viewTransition.types.add(s)}catch(x){}});
addEventListener('pagehide',function(){try{sessionStorage.setItem(${JSON.stringify(SLEUTEL)},hier())}catch(e){}});
})();`;
}
