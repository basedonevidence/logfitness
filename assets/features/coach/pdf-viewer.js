// Voorvertoning van een PDF in de pagina zelf, met paginawisseling. Nodig omdat iOS in een
// iframe alleen de eerste pagina toont en geen bladerknoppen geeft. pdf.js tekent elke pagina
// van het echte bestand op een canvas; het blijft dus de PDF zelf die de klant krijgt, geen
// nagebootste weergave. De bibliotheek wordt pas geladen als er iets te tonen is.

let bibliotheek = null;
async function laadBibliotheek() {
  if (!bibliotheek) {
    // Eerst aanvullen wat een oudere Safari mist; pdf.js vraagt het al bij het laden.
    await import('./pdf-aanvulling.js');
    const pdfjs = await import('/assets/vendor/pdfjs.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/assets/features/coach/pdf-werker.mjs';
    bibliotheek = pdfjs;
  }
  return bibliotheek;
}

/**
 * Tekent een PDF in `wortel` met bladerknoppen. Geeft een handvat terug om op te ruimen.
 * @param {HTMLElement} wortel Leeg element dat de viewer mag vullen
 * @param {ArrayBuffer|Uint8Array} bytes De PDF zelf
 * @param {{titel?: string}} opties
 */
export async function toonPdf(wortel, bytes, { titel = 'Voorvertoning van het rapport' } = {}) {
  const pdfjs = await laadBibliotheek();
  const document_ = await pdfjs.getDocument({ data: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes) }).promise;
  const totaal = document_.numPages;
  let huidige = 1, bezig = false, weg = false, schaalVerzoek = 0, taak = null;

  wortel.innerHTML = `<div class="pdf-viewer" role="group" aria-label="${titel}">
    <div class="pdf-viewer-balk">
      <button type="button" class="pdf-viewer-knop" data-vorige aria-label="Vorige pagina" ${totaal > 1 ? '' : 'disabled'}>◀</button>
      <span class="pdf-viewer-stand" role="status" aria-live="polite">Pagina <b data-nummer>1</b> van ${totaal}</span>
      <button type="button" class="pdf-viewer-knop" data-volgende aria-label="Volgende pagina" ${totaal > 1 ? '' : 'disabled'}>▶</button>
    </div>
    <div class="pdf-viewer-blad"><canvas class="pdf-viewer-canvas" aria-label="${titel}, pagina 1 van ${totaal}"></canvas></div>
  </div>`;
  const canvas = wortel.querySelector('canvas'), blad = wortel.querySelector('.pdf-viewer-blad');
  const nummer = wortel.querySelector('[data-nummer]'), vorige = wortel.querySelector('[data-vorige]'), volgende = wortel.querySelector('[data-volgende]');

  async function teken() {
    if (weg) return;
    const verzoek = ++schaalVerzoek;
    bezig = true;
    const pagina = await document_.getPage(huidige);
    if (weg || verzoek !== schaalVerzoek) return;
    // Op de breedte van het vak, scherp op retina.
    const beschikbaar = Math.max(200, blad.clientWidth - 2);
    const basis = pagina.getViewport({ scale: 1 });
    const schaal = beschikbaar / basis.width;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const viewport = pagina.getViewport({ scale: schaal * dpr });
    canvas.width = Math.floor(viewport.width);
    canvas.height = Math.floor(viewport.height);
    canvas.style.width = `${Math.floor(viewport.width / dpr)}px`;
    canvas.style.height = `${Math.floor(viewport.height / dpr)}px`;
    // Een lopende tekenbeurt netjes afbreken voor we een nieuwe beginnen. Zonder dat laat
    // pdf.js een afgewezen belofte achter en die komt als paginafout in beeld, terwijl er
    // niets mis is: er is gewoon een nieuwe tekenbeurt gevraagd.
    try { taak?.cancel(); } catch { /* al klaar */ }
    taak = pagina.render({ canvasContext: canvas.getContext('2d'), viewport });
    try { await taak.promise; }
    catch (probleem) {
      if (probleem?.name === 'RenderingCancelledException') return;
      throw probleem;
    }
    if (weg || verzoek !== schaalVerzoek) return;
    nummer.textContent = String(huidige);
    canvas.setAttribute('aria-label', `${titel}, pagina ${huidige} van ${totaal}`);
    vorige.disabled = huidige <= 1;
    volgende.disabled = huidige >= totaal;
    bezig = false;
  }
  const ga = naar => { if (bezig || naar < 1 || naar > totaal || naar === huidige) return; huidige = naar; teken(); };
  vorige.onclick = () => ga(huidige - 1);
  volgende.onclick = () => ga(huidige + 1);
  wortel.querySelector('.pdf-viewer').addEventListener('keydown', gebeurtenis => {
    if (gebeurtenis.key === 'ArrowLeft') ga(huidige - 1);
    if (gebeurtenis.key === 'ArrowRight') ga(huidige + 1);
  });
  // Bij het draaien van een telefoon of het verslepen van een venster wordt de pagina opnieuw op maat getekend.
  let timer = null;
  const waarnemer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { clearTimeout(timer); timer = setTimeout(teken, 120); }) : null;
  waarnemer?.observe(blad);

  await teken();
  return {
    paginas: totaal,
    ga,
    get huidige() { return huidige; },
    sluit() { weg = true; try { taak?.cancel(); } catch { /* al klaar */ } waarnemer?.disconnect(); clearTimeout(timer); document_.destroy(); wortel.innerHTML = ''; },
  };
}
