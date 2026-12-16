import {vraagRoute} from '../../../lib/server/vraag-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return vraagRoute(vercelRequest(req),res);}
