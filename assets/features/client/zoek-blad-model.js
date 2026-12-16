// Waar een zoekvenster staat terwijl er in getypt wordt, zonder DOM, zodat de app en de tests dezelfde code draaien.
//
// Een zoekvenster (.zoek-blad) is een vast hoog blad met het zoekvak bovenaan; alleen de lijst eronder scrolt.
// Het zoekvak verspringt dus niet als de resultaten veranderen. Op een iPhone blijft het venster even hoog als
// het toetsenbord opent: alleen het zichtbare deel krimpt, en iOS schuift dat deel soms op. Een blad dat onderaan
// het venster vastzit, staat dan deels achter het toetsenbord. Zolang er getypt wordt, ligt de laag van het
// zoekvenster daarom exact op het zichtbare deel (bovenkant en hoogte gelijk): het blad eindigt op het toetsenbord.
//
// Het toetsenbord wordt gelezen zoals bij het chatscherm (vraagPlaats), maar niet verwacht voor het er is: het
// zoekvak staat altijd al bovenaan, er valt niets klaar te zetten.
import {vraagPlaats} from './vraag-model.js';

export const ZOEK_BLAD=Object.freeze({
 krapOnder:460,  // lager dan dit boven het toetsenbord (kleine telefoon): ook de titel wijkt voor de lijst
 laagOnder:300,  // lager dan dit (telefoon op zijn kant): het blad vult het hele zichtbare deel
 naFocusMs:350,  // zo lang na het verlaten van het veld blijft het blad staan zolang het toetsenbord er nog is
 marge:8,        // zoveel lucht houdt een veld in de lijst tot de rand ervan
});
const RUST=Object.freeze({toetsenbord:false,top:null,hoogte:null,krap:false,laag:false,typt:false});

// open: het zoekvenster is in beeld en ligt bovenop. veldActief: er wordt in een tekstveld van het venster getypt.
// sindsVeldMs: hoe lang het geleden is dat dat nog zo was. Een tik op een resultaat haalt de focus eerst uit het
// veld en kiest dan pas: bleef het blad niet even staan, dan verschoof de lijst onder de vinger.
// typt: de bijtekst onder de titel maakt plaats voor de resultaten. Dat begint bij het typen (op een toestel met
// aanraking vanaf de focus, zodat het blad zo in beeld komt) en blijft tot het venster sluit: zo verspringt het
// zoekvak niet nog eens als het toetsenbord weggaat. typte is de vorige stand.
export function zoekBladPlaats({vensterHoogte,zichtbareHoogte=vensterHoogte,zichtbareTop=0,schaal=1,open=true,veldActief=false,sindsVeldMs=Infinity,aanraking=false,typte=false}){
 if(!open)return RUST;
 const plaats=vraagPlaats({vensterHoogte,zichtbareHoogte,zichtbareTop,schaal,veldActief:veldActief||sindsVeldMs<ZOEK_BLAD.naFocusMs,aanraking:false});
 const typt=typte||plaats.toetsenbord||(aanraking&&veldActief);
 if(!plaats.toetsenbord)return {...RUST,typt};
 return {toetsenbord:true,top:plaats.top,hoogte:plaats.hoogte,krap:plaats.hoogte<ZOEK_BLAD.krapOnder,laag:plaats.hoogte<ZOEK_BLAD.laagOnder,typt:true};
}

// Hoeveel de lijst moet schuiven om een veld erin (de naam van een maaltijd in opbouw) in beeld te houden.
// Negatief is naar boven, 0 betekent dat het veld er al staat.
export function schuifVoorVeld({lijstTop,lijstOnder,veldTop,veldOnder,marge=ZOEK_BLAD.marge}){
 if(veldTop<lijstTop+marge)return Math.round(veldTop-lijstTop-marge);
 if(veldOnder>lijstOnder-marge)return Math.round(veldOnder-lijstOnder+marge);
 return 0;
}
