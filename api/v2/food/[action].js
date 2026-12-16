import {foodRoute} from '../../../lib/server/food-route.mjs';
import {vercelRequest} from '../../../lib/server/vercel-request.mjs';
export default async function handler(req,res){return foodRoute(vercelRequest(req),res);}
