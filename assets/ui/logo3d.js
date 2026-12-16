// Het MDK-logo als draaiend reliëf op het inlogscherm, in plaats van de platte afbeelding.
//
// Bewust zonder 3D-bibliotheek: een pakket als three.js weegt meer dan de rest van de app
// samen en het inlogscherm is net de pagina die snel moet laden. Het logo is een vlakke vorm
// met dikte, dus een schilder-op-volgorde met canvas 2D volstaat: achtervlak, dan de zijkanten
// van achter naar voor, dan het voorvlak. Voor- en achtervlak krijgen één egale kleur en
// blijven daardoor kaarsvlak; alleen de zijkanten dragen het verloop van het licht.
//
// De rekenfuncties staan apart en zonder DOM, zodat ze in een test na te rekenen zijn.
import {LOGO_BREEDTE, LOGO_HOOGTE, LOGO_VORMEN} from './logo-vorm.js';

// Instellingen zoals ze op de draaitafel gekozen zijn: chroom, donkere grond, naar links,
// 35 graden per seconde, dikte 16 procent van de breedte.
export const STANDAARD = Object.freeze({
  diepte: 0.16,
  snelheid: 35,
  richting: -1,
  kanteling: 9,
  wiegen: 4.3,
  beginhoek: 28,
  beeldsnelheid: 0, // 0 = elk beeld; een getal remt af, voor het merk op elke pagina
});

const graden = g => (g * Math.PI) / 180;

// Verticaal verloop van de studio-omgeving. Chroom weerkaatst dit, dus de kleur van een
// vlak hangt af van waar zijn spiegeling in dat verloop uitkomt. Onderin zit de warme
// weerschijn van het gouden strijklicht: de enige plek waar de huisstijlkleur in beeld komt.
const OMGEVING = [
  [1.00, [248, 250, 254]],
  [0.50, [176, 184, 198]],
  [0.10, [86, 92, 102]],
  [-0.10, [46, 48, 54]],
  [-0.55, [64, 55, 40]],
  [-1.00, [13, 13, 15]],
];
const SOFTBOX = [-0.42, 0.74, 0.52];
const SOFTBOX_LENGTE = Math.hypot(...SOFTBOX);
// Hoofdlicht van linksboven. Chroom leeft van weerkaatsing, maar zonder deze lichte
// opklaring zakken de vlakken die van de softbox af staan weg in het donker.
const HOOFDLICHT = [-0.42, 0.62, 0.66];
const HOOFDLICHT_LENGTE = Math.hypot(...HOOFDLICHT);

export function omgevingskleur(hoogte){
  const y = Math.max(-1, Math.min(1, hoogte));
  for (let i = 0; i < OMGEVING.length - 1; i++){
    const [bovenY, boven] = OMGEVING[i], [onderY, onder] = OMGEVING[i + 1];
    if (y <= bovenY && y >= onderY){
      const t = (y - onderY) / (bovenY - onderY);
      return [0, 1, 2].map(k => onder[k] + (boven[k] - onder[k]) * t);
    }
  }
  return y > 0 ? [...OMGEVING[0][1]] : [...OMGEVING.at(-1)[1]];
}

// Kleur van een vlak met deze normaal: de weerkaatsing van de kijkrichting in de omgeving,
// plus het harde hooglicht van de softbox linksboven.
export function chroomkleur(normaal){
  const [nx, ny, nz] = normaal;
  // Kijkrichting is (0,0,-1); spiegelen om de normaal geeft r = v - 2(v·n)n.
  const punt = -nz;
  const r = [-2 * punt * nx, -2 * punt * ny, -1 - 2 * punt * nz];
  const lengte = Math.hypot(...r) || 1;
  const kleur = omgevingskleur(r[1] / lengte);
  const glans = Math.max(0, (r[0] * SOFTBOX[0] + r[1] * SOFTBOX[1] + r[2] * SOFTBOX[2]) / (lengte * SOFTBOX_LENGTE));
  const licht = Math.max(0, (nx * HOOFDLICHT[0] + ny * HOOFDLICHT[1] + nz * HOOFDLICHT[2]) / HOOFDLICHT_LENGTE);
  const bij = Math.pow(glans, 26) * 210 + licht * 62;
  return `rgb(${kleur.map(c => Math.round(Math.min(255, c + bij))).join(',')})`;
}

// Draaiing: eerst om de staande as, daarna de vaste kanteling naar voor.
export function draai(punt, hoek, kanteling){
  const [x, y, z] = punt;
  const ca = Math.cos(hoek), sa = Math.sin(hoek), ct = Math.cos(kanteling), st = Math.sin(kanteling);
  const x1 = x * ca + z * sa, z1 = z * ca - x * sa;
  return [x1, y * ct - z1 * st, y * st + z1 * ct];
}

// Buitenwaartse normaal van de zijwand op een rand, in beeldcoördinaten met y naar beneden.
// Buitenranden lopen met de klok mee, gaten ertegenin, dus dezelfde formule wijst in beide
// gevallen van het materiaal weg.
export function wandnormaal(a, b){
  const dx = b[0] - a[0], dy = b[1] - a[1], lengte = Math.hypot(dx, dy) || 1;
  return [dy / lengte, dx / lengte, 0]; // y gespiegeld: beeld telt omlaag, de scene omhoog
}

// Belichting laten doorlopen over de randen. Aan een hoekpunt tussen twee randen die
// weinig verschillen tellen we de normalen samen, zodat het licht over de bocht glijdt in
// plaats van per vlakje te verspringen. Bij een echte hoek, boven de drempel, gebeurt dat
// niet en blijft de rand scherp. Dezelfde regel als op de draaitafel.
const SCHERP = Math.cos((46 * Math.PI) / 180);
export function randNormalen(normalen){
  const aantal = normalen.length;
  return normalen.map((huidig, i) => {
    const vorige = normalen[(i - 1 + aantal) % aantal], volgende = normalen[(i + 1) % aantal];
    const meng = (a, b) => {
      const x = a[0] + b[0], y = a[1] + b[1], lengte = Math.hypot(x, y) || 1;
      return [x / lengte, y / lengte, 0];
    };
    return {
      vlak: huidig,
      start: vorige[0] * huidig[0] + vorige[1] * huidig[1] >= SCHERP ? meng(vorige, huidig) : huidig,
      eind: volgende[0] * huidig[0] + volgende[1] * huidig[1] >= SCHERP ? meng(huidig, volgende) : huidig,
    };
  });
}

// Vormen één keer voorbereiden: 3D-punten rond het midden en de normalen per rand.
function bouwVormen(){
  const cx = LOGO_BREEDTE / 2, cy = LOGO_HOOGTE / 2;
  return LOGO_VORMEN.map(vorm => ({
    ringen: [vorm.outer, ...vorm.holes].map(ring => ({
      punten: ring.map(p => [p[0] - cx, cy - p[1]]),
      normalen: randNormalen(ring.map((p, i) => wandnormaal(p, ring[(i + 1) % ring.length]))),
    })),
  }));
}

export function startLogoDraaiing(canvas, opties = {}){
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return () => {};
  const {diepte, snelheid, richting, kanteling, wiegen, beginhoek, beeldsnelheid} = {...STANDAARD, ...opties};
  const minimaleStap = beeldsnelheid > 0 ? 1 / beeldsnelheid : 0;
  const stilstaand = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  const vormen = bouwVormen();
  const halveDiepte = (LOGO_BREEDTE * diepte) / 2;
  const kantelingRad = graden(kanteling);
  const AFSTAND = LOGO_BREEDTE * 3.2; // milde perspectief, geen sterke vertekening

  let hoek = graden(beginhoek), wieg = 0, frame = null, vorige = 0, opgespaard = 0;
  let breedte = 0, hoogte = 0, schaal = 1;

  function meet(){
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    breedte = Math.max(1, Math.round(rect.width * ratio));
    hoogte = Math.max(1, Math.round(rect.height * ratio));
    if (canvas.width !== breedte) canvas.width = breedte;
    if (canvas.height !== hoogte) canvas.height = hoogte;
    const halveBreedte = LOGO_BREEDTE / 2 + halveDiepte, halveHoogte = LOGO_HOOGTE / 2;
    schaal = Math.min((breedte * 0.94) / (2 * halveBreedte), (hoogte * 0.94) / (2 * halveHoogte));
  }

  const projecteer = punt => {
    const f = (AFSTAND * schaal) / (AFSTAND - punt[2]);
    return [breedte / 2 + punt[0] * f, hoogte / 2 - punt[1] * f];
  };

  function teken(){
    ctx.clearRect(0, 0, breedte, hoogte);
    const kantel = kantelingRad + Math.sin(wieg) * 0.075;
    const voor = draai([0, 0, 1], hoek, kantel);          // normaal van het voorvlak
    const naarVoren = voor[2] > 0;
    const vlakken = [];

    for (const vorm of vormen){
      const pad = {voor: new Path2D(), achter: new Path2D()};
      for (const ring of vorm.ringen){
        ring.punten.forEach((p, i) => {
          const a = projecteer(draai([p[0], p[1], halveDiepte], hoek, kantel));
          const b = projecteer(draai([p[0], p[1], -halveDiepte], hoek, kantel));
          if (i === 0){ pad.voor.moveTo(a[0], a[1]); pad.achter.moveTo(b[0], b[1]); }
          else { pad.voor.lineTo(a[0], a[1]); pad.achter.lineTo(b[0], b[1]); }
        });
        pad.voor.closePath(); pad.achter.closePath();

        // Zijwanden: alleen wat naar de kijker wijst, van achter naar voor geschilderd.
        ring.punten.forEach((p, i) => {
          const q = ring.punten[(i + 1) % ring.punten.length];
          const rand = ring.normalen[i];
          if (draai(rand.vlak, hoek, kantel)[2] <= 0.02) return;
          const hoeken = [
            draai([p[0], p[1], halveDiepte], hoek, kantel),
            draai([q[0], q[1], halveDiepte], hoek, kantel),
            draai([q[0], q[1], -halveDiepte], hoek, kantel),
            draai([p[0], p[1], -halveDiepte], hoek, kantel),
          ];
          vlakken.push({
            diepte: (hoeken[0][2] + hoeken[1][2] + hoeken[2][2] + hoeken[3][2]) / 4,
            hoeken: hoeken.map(projecteer),
            van: chroomkleur(draai(rand.start, hoek, kantel)),
            tot: chroomkleur(draai(rand.eind, hoek, kantel)),
          });
        });
      }
      vorm.pad = pad;
    }
    vlakken.sort((a, b) => a.diepte - b.diepte);

    const kleurVoor = chroomkleur(voor);
    const kleurAchter = chroomkleur([-voor[0], -voor[1], -voor[2]]);
    const achterst = naarVoren ? 'achter' : 'voor';
    const voorst = naarVoren ? 'voor' : 'achter';

    ctx.fillStyle = naarVoren ? kleurAchter : kleurVoor;
    for (const vorm of vormen) ctx.fill(vorm.pad[achterst], 'evenodd');

    for (const vlak of vlakken){
      const [p0, p1, p2, p3] = vlak.hoeken;
      const verloop = ctx.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
      verloop.addColorStop(0, vlak.van);
      verloop.addColorStop(1, vlak.tot);
      ctx.fillStyle = verloop;
      ctx.beginPath();
      ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = naarVoren ? kleurVoor : kleurAchter;
    for (const vorm of vormen) ctx.fill(vorm.pad[voorst], 'evenodd');
  }

  const lus = nu => {
    const stap = vorige ? Math.min((nu - vorige) / 1000, 0.05) : 0;
    vorige = nu;
    opgespaard += stap;
    if (opgespaard >= minimaleStap){
      hoek += richting * graden(snelheid) * opgespaard;
      wieg += opgespaard * (wiegen / 10);
      opgespaard = 0;
      teken();
    }
    frame = requestAnimationFrame(lus);
  };
  const stop = () => { if (frame !== null){ cancelAnimationFrame(frame); frame = null; vorige = 0; opgespaard = 0; } };
  const start = () => { if (frame === null) frame = requestAnimationFrame(lus); };
  const herstart = () => { meet(); if (stilstaand) teken(); else { stop(); start(); } };
  const bijZichtbaarheid = () => { if (document.hidden) stop(); else if (!stilstaand) start(); };

  window.addEventListener('resize', herstart);
  document.addEventListener('visibilitychange', bijZichtbaarheid);
  herstart();
  return () => {
    stop();
    window.removeEventListener('resize', herstart);
    document.removeEventListener('visibilitychange', bijZichtbaarheid);
  };
}

// Vervangt de platte logo-afbeelding door het reliëf. Lukt dat niet, dan blijft de
// afbeelding gewoon staan: het inlogscherm mag hier nooit op vastlopen.
export function vervangLogo(afbeelding, opties){
  if (!afbeelding) return () => {};
  const canvas = document.createElement('canvas');
  const basis = afbeelding.classList[0] || 'merk';
  canvas.className = `${afbeelding.className} ${basis}--relief`;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', afbeelding.alt || 'MDK Personal Coaching');
  afbeelding.insertAdjacentElement('beforebegin', canvas);
  const stop = startLogoDraaiing(canvas, opties);
  afbeelding.hidden = true;
  return () => { stop(); canvas.remove(); afbeelding.hidden = false; };
}
