import {beheerRoute} from '../../../lib/server/beheer-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return beheerRoute(vercelRequest(req),res);}
