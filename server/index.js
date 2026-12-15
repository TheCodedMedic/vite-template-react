// Production server: serves ./dist plus the API.   npm run build && npm run start:prod
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { handleApi } from './api.js';

const dist = path.resolve('dist');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png' };

http.createServer((req, res) => {
  handleApi(req, res, async () => {
    let p = new URL(req.url, 'http://x').pathname;
    if (p === '/') p = '/tweet.html';
    const file = path.join(dist, path.normalize(p));
    if (!file.startsWith(dist)) { res.writeHead(403); return res.end(); }
    try {
      const buf = await readFile(file);
      res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
      res.end(buf);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
}).listen(process.env.PORT || 3000, () => console.log('Listening on http://localhost:' + (process.env.PORT || 3000)));
