import { build } from 'esbuild';
import { cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { runtimeConfig } from './runtime.mjs';
if(process.env.VERCEL!=='1'){try { process.loadEnvFile('.env.local'); } catch (e) { if(e.code!=='ENOENT') throw e; }}
const config=runtimeConfig();
await build({stdin:{contents:"export { createClient } from '@supabase/supabase-js';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'assets/vendor/supabase-js.mjs',minify:true});
await build({stdin:{contents:"export { default } from 'qrcode';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'assets/vendor/qrcode.mjs',minify:true});
// pdf.js voor de voorvertoning van rapporten: alleen op de rapportpagina geladen, met de worker als apart bestand.
await build({entryPoints:['node_modules/pdfjs-dist/build/pdf.mjs'],bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'assets/vendor/pdfjs.mjs',minify:true,legalComments:'none'});
await build({entryPoints:['node_modules/pdfjs-dist/build/pdf.worker.mjs'],bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'assets/vendor/pdfjs.worker.mjs',minify:true,legalComments:'none'});
// Streepjescode lezen uit een foto: alleen geladen als de klant op "Scan" tikt (Safari heeft geen ingebouwde lezer).
// Het wasm-bestand staat naast de module; de pagina wijst er zelf naar, zodat niets van een CDN komt.
await build({stdin:{contents:"export { readBarcodes, prepareZXingModule } from 'zxing-wasm/reader';",resolveDir:process.cwd()},bundle:true,format:'esm',platform:'browser',target:['es2022'],outfile:'assets/vendor/zxing-reader.mjs',minify:true});
await cp('node_modules/zxing-wasm/dist/reader/zxing_reader.wasm','assets/vendor/zxing_reader.wasm');
await rm('dist',{recursive:true,force:true});await mkdir('dist');
for(const name of ['app','coach','beheer','assets','data','index.html','privacy.html','privacy-en.html','manifest.json','sw.js']) await cp(name,`dist/${name}`,{recursive:true});
await writeFile('dist/runtime-config.json',JSON.stringify(config));
console.log('Statische build gereed in dist/. Alleen publieke runtimeconfig inbegrepen.');
