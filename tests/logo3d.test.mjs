import test from 'node:test';
import assert from 'node:assert/strict';
import {omgevingskleur,chroomkleur,draai,wandnormaal,randNormalen,STANDAARD} from '../assets/ui/logo3d.js';
import {LOGO_BREEDTE,LOGO_HOOGTE,LOGO_VORMEN} from '../assets/ui/logo-vorm.js';

const ontleed=kleur=>kleur.match(/\d+/g).map(Number);
const graden=g=>g*Math.PI/180;

test('de draaiing zet de staande as en de kanteling in de juiste volgorde',()=>{
 const [x,y,z]=draai([1,0,0],graden(90),0);
 assert.ok(Math.abs(x)<1e-9&&Math.abs(y)<1e-9&&Math.abs(z+1)<1e-9,'een kwartslag legt de x-as op de kijkas');
 const recht=draai([0,0,1],0,0);
 assert.deepEqual(recht.map(v=>Math.round(v)),[0,0,1],'zonder draaiing blijft het voorvlak naar de kijker wijzen');
 const gekanteld=draai([0,0,1],0,graden(90));
 assert.ok(Math.abs(gekanteld[1]+1)<1e-9,'een kwartslag kanteling legt het voorvlak naar onder');
 const lengte=Math.hypot(...draai([0.6,-0.8,0],graden(37),graden(11)));
 assert.ok(Math.abs(lengte-1)<1e-9,'draaien verandert de lengte van een normaal niet');
});

test('de wandnormaal wijst van het materiaal weg, ook in een gat',()=>{
 // Vierkant met de klok mee in beeldcoördinaten (y naar beneden) is een buitenrand.
 const buiten=[[0,0],[10,0],[10,10],[0,10]];
 assert.deepEqual(wandnormaal(buiten[0],buiten[1]),[0,1,0],'bovenrand wijst omhoog');
 assert.deepEqual(wandnormaal(buiten[1],buiten[2]),[1,0,0],'rechterrand wijst naar rechts');
 assert.deepEqual(wandnormaal(buiten[3],buiten[0]),[-1,0,0],'linkerrand wijst naar links');
 // Een gat loopt tegengesteld, dus dezelfde formule wijst de holte in en dus van het materiaal weg.
 const gat=[[2,2],[2,8],[8,8],[8,2]];
 // De holte ligt rechts van deze wand, dus de normaal wijst de holte in en dus van het materiaal weg.
 assert.deepEqual(wandnormaal(gat[0],gat[1]),[1,0,0],'binnenrand wijst de holte in');
 assert.deepEqual(wandnormaal(gat[2],gat[3]),[-1,0,0],'de overkant van de holte wijst de andere kant op');
});

test('randnormalen laten het licht doorlopen over een bocht maar niet over een hoek',()=>{
 const bijna=[[1,0,0],[Math.cos(graden(10)),Math.sin(graden(10)),0],[Math.cos(graden(20)),Math.sin(graden(20)),0]];
 const zacht=randNormalen(bijna)[1];
 assert.notDeepEqual(zacht.start,zacht.vlak,'bij een flauwe bocht wordt de normaal gemengd');
 assert.ok(Math.abs(Math.hypot(...zacht.start)-1)<1e-9,'de gemengde normaal blijft op lengte één');
 const hoek=randNormalen([[1,0,0],[0,1,0],[-1,0,0]])[1];
 assert.deepEqual(hoek.start,[0,1,0]);assert.deepEqual(hoek.eind,[0,1,0]);
 assert.deepEqual(hoek.vlak,[0,1,0],'een haakse hoek blijft scherp');
});

test('de omgeving loopt van lichte lucht naar donkere grond en blijft binnen bereik',()=>{
 const boven=omgevingskleur(1),midden=omgevingskleur(0),onder=omgevingskleur(-1);
 assert.ok(boven[0]>midden[0]&&midden[0]>onder[0],'van boven naar onder wordt het donkerder');
 for(const kleur of [boven,midden,onder,omgevingskleur(5),omgevingskleur(-5)])
  for(const kanaal of kleur)assert.ok(kanaal>=0&&kanaal<=255,'kleurwaarden blijven binnen 0 tot 255');
 assert.deepEqual(omgevingskleur(5),omgevingskleur(1),'buiten bereik wordt afgekapt');
});

test('chroom weerkaatst de omgeving: omhoog is licht, omlaag is donker',()=>{
 const omhoog=ontleed(chroomkleur([0,1,0])),omlaag=ontleed(chroomkleur([0,-1,0]));
 assert.ok(omhoog[0]>omlaag[0],'een vlak dat de lucht vangt is lichter dan een vlak dat de grond vangt');
 for(const kleur of [omhoog,omlaag,ontleed(chroomkleur([0,0,1]))])
  for(const kanaal of kleur)assert.ok(Number.isInteger(kanaal)&&kanaal>=0&&kanaal<=255);
 assert.match(chroomkleur([0,0,1]),/^rgb\(\d+,\d+,\d+\)$/);
});

test('de vorm van het logo is gesloten, gevuld en past in het bronbeeld',()=>{
 assert.equal(LOGO_VORMEN.length,4,'drie letters plus het streepje boven de D');
 assert.equal(LOGO_VORMEN.filter(v=>v.holes.length).length,1,'alleen de D heeft een tegenvorm');
 let punten=0;
 for(const vorm of LOGO_VORMEN)for(const ring of [vorm.outer,...vorm.holes]){
  assert.ok(ring.length>=6,'elke ring heeft genoeg punten om een vlak te vormen');
  punten+=ring.length;
  for(const [x,y] of ring){
   assert.ok(Number.isFinite(x)&&Number.isFinite(y));
   assert.ok(x>=0&&x<=LOGO_BREEDTE&&y>=0&&y<=LOGO_HOOGTE,'punten liggen binnen het bronbeeld');
  }
  const eerste=ring[0],laatste=ring.at(-1);
  assert.ok(eerste[0]!==laatste[0]||eerste[1]!==laatste[1],'ringen zijn impliciet gesloten, zonder dubbel eindpunt');
 }
 assert.ok(punten>300&&punten<900,`puntenaantal blijft hanteerbaar (${punten})`);
 assert.equal(STANDAARD.richting,-1,'draait naar links, zoals gekozen');
 assert.equal(Math.round(STANDAARD.diepte*100),16);
 assert.equal(STANDAARD.snelheid,35);
});
