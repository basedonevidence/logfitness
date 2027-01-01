// Wat pdf.js van de browser vraagt en wat Safari pas later kreeg: Promise.withResolvers (Safari 17.4) en
// URL.parse (Safari 18). Zonder deze twee start de voorvertoning van het rapport niet in een oudere Safari
// ("undefined is not a function"). Dit bestand vult enkel aan wat ontbreekt en wordt geladen voor pdf.js,
// zowel in de pagina als in de werker (pdf-werker.mjs). Bewust geen export: het is er voor zijn werking.
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolvers() {
    let resolve, reject;
    const promise = new this((goed, fout) => { resolve = goed; reject = fout; });
    return { promise, resolve, reject };
  };
}
if (typeof URL.parse !== 'function') {
  URL.parse = (adres, basis) => { try { return new URL(adres, basis); } catch { return null; } };
}
