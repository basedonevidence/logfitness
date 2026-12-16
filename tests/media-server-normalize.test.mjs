import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import { normalizeMediaImage, MEDIA_LIMITS } from '../lib/server/media-normalize.mjs';
const synthetic=()=>sharp({create:{width:32,height:24,channels:3,background:{r:120,g:170,b:90}}});
test('real JPEG decode applies orientation and strips EXIF/ICC without changing declared format',async()=>{
 const original=await synthetic().withMetadata({orientation:6,exif:{IFD0:{Artist:'synthetic-test-only'}}}).jpeg().toBuffer();assert.ok((await sharp(original).metadata()).exif);
 const normalized=await normalizeMediaImage(original,{sharp,contentType:'image/jpeg'});const metadata=await sharp(normalized.bytes).metadata();assert.equal(normalized.contentType,'image/jpeg');assert.equal(metadata.format,'jpeg');assert.equal(metadata.width,24);assert.equal(metadata.height,32);assert.equal(metadata.exif,undefined);assert.equal(metadata.icc,undefined);assert.equal(metadata.orientation,undefined);
});
test('real PNG and WebP preserve content type while resizing to bounded dimensions',async()=>{
 for(const [format,contentType]of [['png','image/png'],['webp','image/webp']]){const original=await synthetic().toFormat(format).toBuffer();const normalized=await normalizeMediaImage(original,{sharp,contentType,maxDimension:16});const metadata=await sharp(normalized.bytes).metadata();assert.equal(metadata.format,format);assert.equal(normalized.width,16);assert.equal(normalized.height,12);assert.ok(normalized.bytes.length>0&&normalized.bytes.length<=MEDIA_LIMITS.maxBytes);}
});
test('corrupt images,declared type spoofing,unsupported formats and oversized bytes reject',async()=>{
 const jpeg=await synthetic().jpeg().toBuffer();await assert.rejects(()=>normalizeMediaImage(jpeg,{sharp,contentType:'image/png'}),/bestandstype/);await assert.rejects(()=>normalizeMediaImage(jpeg.subarray(0,32),{sharp,contentType:'image/jpeg'}),/foto/);await assert.rejects(()=>normalizeMediaImage(Buffer.from('<svg></svg>'),{sharp,contentType:'image/svg+xml'}),/JPEG/);await assert.rejects(()=>normalizeMediaImage(Buffer.alloc(MEDIA_LIMITS.maxBytes+1),{sharp,contentType:'image/jpeg'}),/10 MiB/);
});
test('decoded pixel limit enforced even when compressed source is small',async()=>{
 const png=await synthetic().png().toBuffer();assert.ok(png.length<1024);await assert.rejects(()=>normalizeMediaImage(png,{sharp,contentType:'image/png',maxPixels:100}),/foto/);
});
test('multipage decode gate rejects animation before reencoding',async()=>{
 let reencoded=false;const fakeSharp=()=>({metadata:async()=>({format:'webp',width:10,height:10,pages:2}),rotate(){reencoded=true;throw new Error('Unexpected conversion');}});
 await assert.rejects(()=>normalizeMediaImage(Buffer.from('synthetic-animation'),{sharp:fakeSharp,contentType:'image/webp'}),/meerdere beelden/);assert.equal(reencoded,false);
});
