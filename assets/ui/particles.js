// Sterrenveld achter het inlogscherm, overgenomen uit Loggen 1 zodat klanten hetzelfde beeld
// terugzien. Puur decoratief: de canvas staat op aria-hidden en vangt geen muis of vinger.
// Wie "verminderde beweging" aan heeft staan, krijgt één stilstaand veld in plaats van animatie.
const ACCENT_RGB = '229, 240, 103';

function maakDeeltjes(breedte, hoogte, willekeur) {
  const dichtheid = breedte < 640 ? 5000 : 2500;
  const aantal = Math.min(400, Math.floor((breedte * hoogte) / dichtheid));
  return Array.from({ length: aantal }, () => ({
    x: willekeur() * breedte,
    y: willekeur() * hoogte,
    grootte: willekeur() * 2 + 0.3,
    snelheidY: -(willekeur() * 0.5 + 0.1),
    snelheidX: (willekeur() - 0.5) * 0.2,
    helderheid: willekeur() * 0.7 + 0.15,
    pulsering: (willekeur() - 0.5) * 0.012,
    gloed: willekeur() > 0.55,
    gloedGrootte: willekeur() * 3.5 + 2,
  }));
}

function tekenDeeltje(ctx, p) {
  if (p.gloed) {
    const straal = p.grootte * p.gloedGrootte;
    const verloop = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, straal);
    verloop.addColorStop(0, `rgba(${ACCENT_RGB}, ${p.helderheid * 0.5})`);
    verloop.addColorStop(0.5, `rgba(${ACCENT_RGB}, ${p.helderheid * 0.15})`);
    verloop.addColorStop(1, `rgba(${ACCENT_RGB}, 0)`);
    ctx.fillStyle = verloop;
    ctx.beginPath();
    ctx.arc(p.x, p.y, straal, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = `rgba(255, 255, 255, ${p.helderheid})`;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.grootte, 0, Math.PI * 2);
  ctx.fill();
}

// Eén stap van de animatie. Apart zodat een test hem kan draaien zonder requestAnimationFrame.
export function verplaatsDeeltjes(deeltjes, breedte, hoogte, willekeur = Math.random) {
  for (const p of deeltjes) {
    p.y += p.snelheidY;
    p.x += p.snelheidX;
    p.helderheid += p.pulsering;
    if (p.helderheid > 0.85 || p.helderheid < 0.08) p.pulsering *= -1;
    if (p.y < -10) { p.y = hoogte + 10; p.x = willekeur() * breedte; }
    if (p.x < -10) p.x = breedte + 10;
    if (p.x > breedte + 10) p.x = -10;
  }
  return deeltjes;
}

export function startSterrenveld(canvas, { willekeur = Math.random } = {}) {
  const ctx = canvas?.getContext?.('2d');
  if (!ctx) return () => {};
  const stilstaand = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches === true;
  let deeltjes = [];
  let frame = null;

  const teken = () => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of deeltjes) tekenDeeltje(ctx, p);
  };
  const lus = () => {
    verplaatsDeeltjes(deeltjes, canvas.width, canvas.height, willekeur);
    teken();
    frame = requestAnimationFrame(lus);
  };
  const stop = () => { if (frame !== null) { cancelAnimationFrame(frame); frame = null; } };
  const herstart = () => {
    stop();
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    deeltjes = maakDeeltjes(canvas.width, canvas.height, willekeur);
    if (stilstaand) teken(); else lus();
  };

  const bijZichtbaarheid = () => { if (document.hidden) stop(); else if (!stilstaand && frame === null) lus(); };
  window.addEventListener('resize', herstart);
  document.addEventListener('visibilitychange', bijZichtbaarheid);
  herstart();
  return () => {
    stop();
    window.removeEventListener('resize', herstart);
    document.removeEventListener('visibilitychange', bijZichtbaarheid);
  };
}
