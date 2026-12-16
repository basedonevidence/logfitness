import {Readable} from 'node:stream';
// Vercel may pre-parse JSON. Rebuild a bounded stream for the same strict HTTP handler.
export function vercelRequest(req){
 if(req.body===undefined)return req;
 const body=Buffer.isBuffer(req.body)?req.body:Buffer.from(typeof req.body==='string'?req.body:JSON.stringify(req.body));
 const adapted=Readable.from([body]);
 Object.assign(adapted,{method:req.method,url:req.url,headers:{...req.headers,'content-length':String(body.length)}});
 return adapted;
}
