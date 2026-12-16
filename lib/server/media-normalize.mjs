export const MEDIA_LIMITS = Object.freeze({maxBytes:10*1024*1024,maxPixels:40_000_000,maxDimension:2560});
const formats = new Map([['image/jpeg','jpeg'],['image/png','png'],['image/webp','webp']]);
export class MediaImageError extends Error { constructor(message,code='INVALID_IMAGE'){super(message);this.code=code;this.status=422;} }
/** Decode then re-encode using a supplied pinned sharp implementation. No metadata retention. */
export async function normalizeMediaImage(input,{sharp,contentType,...overrides}={}) {
 const limits={...MEDIA_LIMITS,...overrides};
 if(typeof sharp!=='function')throw new MediaImageError('Afbeeldingsverwerking is niet beschikbaar.','MEDIA_UNAVAILABLE');
 const bytes=Buffer.from(input);if(!bytes.length||bytes.length>limits.maxBytes)throw new MediaImageError('De foto mag maximaal 10 MiB groot zijn.');
 const format=formats.get(contentType);if(!format)throw new MediaImageError('Gebruik een JPEG-, PNG- of WebP-foto.');
 try {
  const image=sharp(bytes,{limitInputPixels:limits.maxPixels,failOn:'warning',animated:false});
  const metadata=await image.metadata();
  if(metadata.format!==format)throw new MediaImageError('Het werkelijke fotoformaat komt niet overeen met het opgegeven bestandstype.');
  if(!Number.isSafeInteger(metadata.width)||!Number.isSafeInteger(metadata.height)||metadata.width<1||metadata.height<1||metadata.width*metadata.height>limits.maxPixels||(metadata.pages||1)>1)throw new MediaImageError('De foto heeft ongeldige afmetingen of bevat meerdere beelden.');
  // Sharp strips EXIF/XMP/IPTC by default; rotate applies the original orientation first.
  const result=await image.rotate().resize({width:limits.maxDimension,height:limits.maxDimension,fit:'inside',withoutEnlargement:true}).toFormat(format,format==='jpeg'?{quality:85,mozjpeg:true}:format==='webp'?{quality:85}:{compressionLevel:9}).toBuffer({resolveWithObject:true});
  if(!result.data.length||result.data.length>limits.maxBytes||result.info.width>limits.maxDimension||result.info.height>limits.maxDimension)throw new MediaImageError('De verwerkte foto is te groot. Gebruik een kleinere foto.');
  return {bytes:result.data,contentType,width:result.info.width,height:result.info.height};
 }catch(error){if(error instanceof MediaImageError)throw error;throw new MediaImageError('Dit bestand kon niet veilig als foto worden gelezen.');}
}
