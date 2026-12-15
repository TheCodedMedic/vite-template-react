import { handleApi } from '../server/api.js';

export default function handler(req, res) {
  return handleApi(req, res, () => { res.statusCode = 404; res.end('Not found'); });
}
