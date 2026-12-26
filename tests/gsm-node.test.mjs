import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomBytes} from 'node:crypto';
import {Buffer as Klein,createHash as kleineHash,randomUUID,sha256} from '../gsm/vervang/node.js';

const echt=bron=>createHash('sha256').update(bron).digest('hex');

test('de vingerafdruk is dezelfde als die van Node, voor elke lengte',()=>{
 for(let lengte=0;lengte<200;lengte++){const bytes=new Uint8Array(randomBytes(lengte));assert.equal(sha256(bytes),echt(bytes),`${lengte} bytes`);}
 const groot=new Uint8Array(randomBytes(300_001));assert.equal(sha256(groot),echt(groot));
 for(const tekst of ['','abc','Één café, 80 gram € 🥣'])assert.equal(sha256(tekst),echt(tekst));
 assert.equal(kleineHash('sha256').update('Eén ').update(new Uint8Array([1,2])).digest('hex'),createHash('sha256').update('Eén ').update(new Uint8Array([1,2])).digest('hex'));
 assert.throws(()=>kleineHash('md5'),/kent het toestel niet/);
});

test('Buffer doet voor de handlers hetzelfde als in Node',()=>{
 const bytes=new Uint8Array(randomBytes(70_000)),tekst='Één café 🥣';
 assert.equal(Klein.from(bytes).toString('base64'),Buffer.from(bytes).toString('base64'));
 assert.equal(Klein.from(tekst).toString(),tekst);assert.equal(Klein.byteLength(tekst),Buffer.byteLength(tekst));
 assert.equal(Klein.concat([Klein.from('Één '),Klein.from('🥣')]).toString('utf8'),'Één 🥣');
 assert.match(randomUUID(),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
