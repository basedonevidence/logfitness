// De ene regel onder een maaltijd: "Havermout, magere kwark, banaan" (22/12/2026, nrs. 2, 5 en 10). Zuivere functies:
// geen scherm, geen netwerk, geen taal. De namen komen al in de taal van de klant binnen.
import {kopVanNaam} from './voeding-maten.js';

// De voedingslijst schrijft elke naam met een hoofdletter. In een opsomming krijgt alleen de eerste er een, behalve
// wat zelf een naam is: een merk ("Leffe", "KitKat") of een land of streek ("Griekse yoghurt"). Dit zijn de eerste
// woorden uit data/voedingsmiddelen.md en de Engelse lijst waarvoor dat geldt. Staat een nieuw merk er nog niet bij,
// dan krijgt het in zo'n opsomming een kleine letter; op zijn eigen regel blijft zijn naam altijd wat ze is.
const EIGEN_NAAM=new Set(`7Up Actimel After All-Bran Aperol Aquarius Ardennes Ardense Aromat Asian Aziatische Babybel Baileys Bastogne Belgian
Belgische Ben Berliner Bicky Bounty Boursin Brazil Brinta Brussels Bugles Béarnaise Caesar Calippo Campari Cecemel Cheerios
Cheetos Chinees Chinese Chocomel Coco Cornetto Croky Cruesli Crystal Cuba Dijon Doritos Dr Duo Fanta Ferrero French Frosties
Greek Greek-style Griekse Haribo Hoegaarden Hollandse Italiaanse Italian Japanese Japanse Karmeliet Kinder KitKat Kornuit La
Lay's Lays Leerdammer Leffe Liga Lindt Liège Liégeoise Luikse Magnum Maltesers Mars Martini Mentos Mikado Milka Monster Nile
Nutella Omer Oreo Philadelphia Picon Pringles Provencaalse Provençal Quaker Quick Quorn Ranja Red Rice Ritter Rivella Roosvicee
Savoy Skittles Snickers Spa Spaanse Spanish Special Sprite Stroganoff Sultana Swiss Tabasco Thaise Tic Toblerone Turkish Turks
Turkse Twix Vlaams Vlaamse Weetabix Westmalle Westvleteren Wiener Wokkels Worcester Worcestershire Yakult`.split(/\s+/));

// De naam midden in een opsomming. Een afkorting (BBQ, IPA) en alles met een teken erin (M&M's) blijven staan; de IJ
// van "IJskoffie" is één letter.
export function kleineLetter(naam){
 const tekst=String(naam||''),eerste=tekst.split(/[\s,/]+/)[0];
 if(EIGEN_NAAM.has(eerste)||/[&\d]/.test(eerste))return tekst;
 if(tekst.startsWith('IJ')&&!/^IJ[A-Z]/.test(tekst))return `ij${tekst.slice(2)}`;
 if(/^[A-ZÀ-Þ]{2}/.test(eerste))return tekst;
 return tekst.charAt(0).toLowerCase()+tekst.slice(1);
}
// Een merkproduct en een naam die de klant zelf typte, blijven zoals ze zijn: daar kennen we de woorden niet van.
const BLIJFT=new Set(['off','manual']);
// `items`: [{naam, bron}] met de naam zoals ze op het scherm komt. Tweemaal hetzelfde staat er één keer. `heel`: een
// naam die de klant aan een maaltijd gaf ("Pasta, van mama"); die wordt niet ingekort.
export function opsomming(items){
 const uit=[],gezien=new Set();
 for(const {naam,bron,heel} of items||[]){
  const kort=heel?String(naam||'').trim():kopVanNaam(naam);
  if(!kort||gezien.has(kort.toLowerCase()))continue;
  gezien.add(kort.toLowerCase());
  uit.push(uit.length&&!heel&&!BLIJFT.has(String(bron||'').toLowerCase())?kleineLetter(kort):kort);
 }
 return uit.join(', ');
}
