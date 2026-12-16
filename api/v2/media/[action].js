import {mediaRoute} from '../../../lib/server/media-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){
 return mediaRoute(vercelRequest(req),res);
}
