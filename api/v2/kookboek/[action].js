import {kookboekRoute} from '../../../lib/server/kookboek-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return kookboekRoute(vercelRequest(req),res);}
