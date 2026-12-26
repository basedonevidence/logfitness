// De back-up uit de app krijgen. Op een iPhone opent het deelmenu: van daar gaat het bestand naar Bestanden, een mail of
// een andere telefoon. Kan de browser dit soort bestand niet delen (Chrome op Android), dan wordt het gedownload.
export async function bewaarBackup(data, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  const naam = `logfitness-back-up-${data.gemaakt.slice(0, 10)}.json`, bestand = new File([JSON.stringify(data)], naam, { type: 'application/json' });
  if (nav.canShare?.({ files: [bestand] })) {
    try { await nav.share({ files: [bestand] }); return 'gedeeld'; }
    // Wie het deelmenu sluit, wil geen bestand. Mocht het delen niet van de browser, dan is er nog de download.
    catch (fout) { if (fout?.name === 'AbortError') return 'gesloten'; }
  }
  const adres = URL.createObjectURL(bestand), link = doc.createElement('a');
  link.href = adres; link.download = naam; doc.body.append(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(adres), 10_000);
  return 'gedownload';
}
