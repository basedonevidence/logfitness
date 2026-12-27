// Het kleine beetje Node dat de handlers van de server (lib/server/*.mjs) gebruiken,
// voor de browser. gsm/bouw.mjs zet dit in de plaats van `node:crypto` en `Buffer`; de handlers zelf
// blijven ongewijzigd.
const naarBytes = bron => typeof bron === 'string' ? new TextEncoder().encode(bron) : new Uint8Array(bron);
function base64(bytes) {
  let tekst = '';
  for (let i = 0; i < bytes.length; i += 32768) tekst += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(tekst);
}
const alsBuffer = bytes => Object.defineProperty(bytes, 'toString', { value: soort => soort === 'base64' ? base64(bytes) : new TextDecoder().decode(bytes) });
export const Buffer = {
  from: bron => alsBuffer(naarBytes(bron)),
  byteLength: tekst => new TextEncoder().encode(tekst).length,
  concat(delen) {
    const alles = new Uint8Array(delen.reduce((som, deel) => som + deel.length, 0)); let plek = 0;
    for (const deel of delen) { alles.set(deel, plek); plek += deel.length; }
    return alsBuffer(alles);
  },
};
export const randomUUID = () => crypto.randomUUID();

// SHA-256 (FIPS 180-4). De browser heeft er zelf een, maar die antwoordt pas later en de handler rekent meteen.
const K = [], BEGIN = [];
for (let n = 2; K.length < 64; n++) {
  let priem = true; for (let deler = 2; deler * deler <= n; deler++) if (n % deler === 0) { priem = false; break; }
  if (!priem) continue;
  if (BEGIN.length < 8) BEGIN.push((Math.sqrt(n) * 2 ** 32) | 0);
  K.push((Math.cbrt(n) * 2 ** 32) | 0);
}
const draai = (x, n) => (x >>> n) | (x << (32 - n));
export function sha256(bron) {
  const bytes = naarBytes(bron), blok = new Uint8Array(((bytes.length + 8 >> 6) + 1) * 64), zicht = new DataView(blok.buffer), h = [...BEGIN], w = new Int32Array(64);
  blok.set(bytes); blok[bytes.length] = 0x80;
  zicht.setUint32(blok.length - 8, Math.floor(bytes.length / 2 ** 29)); zicht.setUint32(blok.length - 4, bytes.length << 3);
  for (let begin = 0; begin < blok.length; begin += 64) {
    for (let i = 0; i < 64; i++) {
      if (i < 16) { w[i] = zicht.getInt32(begin + i * 4); continue; }
      const x = w[i - 15], y = w[i - 2];
      w[i] = w[i - 16] + (draai(x, 7) ^ draai(x, 18) ^ (x >>> 3)) + w[i - 7] + (draai(y, 17) ^ draai(y, 19) ^ (y >>> 10));
    }
    let [a, b, c, d, e, f, g, z] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (z + (draai(e, 6) ^ draai(e, 11) ^ draai(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0, t2 = ((draai(a, 2) ^ draai(a, 13) ^ draai(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      z = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, z].forEach((waarde, i) => { h[i] = (h[i] + waarde) | 0; });
  }
  return h.map(deel => (deel >>> 0).toString(16).padStart(8, '0')).join('');
}
export const createHash = soort => {
  if (soort !== 'sha256') throw new Error(`Deze vingerafdruk kent het toestel niet: ${soort}`);
  const delen = [];
  return { update(deel) { delen.push(naarBytes(deel)); return this; }, digest: () => sha256(Buffer.concat(delen)) };
};
