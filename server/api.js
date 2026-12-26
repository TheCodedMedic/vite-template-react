// Tiny API used by the tweet page: tweet lookup, media proxy, video+card compositor.
import { spawn } from 'node:child_process';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { createRequire } from 'node:module';

// Prefer bundled static binaries (works on Vercel); fall back to system ffmpeg/ffprobe.
const require = createRequire(import.meta.url);
const tryRequire = (n) => { try { return require(n); } catch { return null; } };
const FFMPEG = process.env.FFMPEG_PATH || tryRequire('ffmpeg-static') || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || tryRequire('ffprobe-static')?.path || 'ffprobe';

const UA = 'Mozilla/5.0 (compatible; tweet-saver)';
const ALLOWED_HOSTS = /(^|\.)twimg\.com$/;

export function parseTweetId(input) {
  const m = String(input).match(/(?:twitter|x)\.com\/[^/]+\/status(?:es)?\/(\d+)/i) || String(input).match(/^(\d{5,25})$/);
  return m ? m[1] : null;
}

const tokenFor = (id) => ((Number(id) / 1e15) * Math.PI).toString(36).replace(/(0+|\.)/g, '');

async function fetchTweet(id) {
  const r = await fetch(`https://cdn.syndication.twimg.com/tweet-result?id=${id}&token=${tokenFor(id)}&lang=en`, { headers: { 'user-agent': UA } });
  if (!r.ok) throw httpError(r.status === 404 ? 404 : 502, r.status === 404 ? 'Tweet not found (deleted, private or age-restricted).' : `Twitter returned ${r.status}`);
  const t = await r.json();
  if (t.__typename === 'TweetTombstone') throw httpError(404, 'This tweet is unavailable.');
  return t;
}

function normalize(t) {
  const [start, end] = t.display_text_range || [0, (t.text || '').length];
  let text = Array.from(t.text || '').slice(start, end).join('');
  for (const u of t.entities?.urls || []) text = text.replace(u.url, u.display_url);
  text = text.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  const media = (t.mediaDetails || []).map((m) => {
    if (m.type === 'photo') return { type: 'image', url: m.media_url_https + '?name=orig', preview: m.media_url_https };
    const best = (m.video_info?.variants || []).filter((v) => v.content_type === 'video/mp4').sort((a, b) => b.bitrate - a.bitrate)[0];
    return { type: m.type === 'animated_gif' ? 'gif' : 'video', url: best?.url, poster: m.media_url_https };
  }).filter((m) => m.url);
  return {
    id: t.id_str,
    name: t.user.name,
    handle: t.user.screen_name,
    verified: !!(t.user.is_blue_verified || t.user.verified),
    avatar: t.user.profile_image_url_https.replace('_normal', '_200x200'),
    text,
    createdAt: t.created_at,
    media,
  };
}

// Twitter's embed endpoint sometimes answers 403 (it blocks some servers); fall back to the fxtwitter mirror.
async function fetchViaFx(id) {
  const r = await fetch(`https://api.fxtwitter.com/i/status/${id}`, { headers: { 'user-agent': UA } });
  if (r.status === 404) throw httpError(404, 'Tweet not found (deleted, private or age-restricted).');
  if (!r.ok) throw httpError(502, `Could not load tweet (${r.status}).`);
  const t = (await r.json()).tweet;
  if (!t) throw httpError(404, 'Tweet not found.');
  const media = (t.media?.all || []).map((m) => {
    if (m.type === 'photo') return { type: 'image', url: m.url.includes('?') ? m.url : m.url + '?name=orig', preview: m.url };
    return { type: m.type === 'gif' ? 'gif' : 'video', url: m.url, poster: m.thumbnail_url };
  }).filter((m) => m.url);
  return {
    id: t.id, name: t.author.name, handle: t.author.screen_name,
    verified: !!t.author.verification?.verified || !!t.author.verified,
    avatar: String(t.author.avatar_url).replace('_normal', '_200x200'),
    text: t.text || '', createdAt: t.created_at, media,
  };
}

async function lookup(id) {
  try {
    return normalize(await fetchTweet(id));
  } catch (e) {
    if (e.status === 404) { try { return await fetchViaFx(id); } catch { throw e; } }
    return await fetchViaFx(id); // 403 / network / parse errors
  }
}

const httpError = (status, message) => Object.assign(new Error(message), { status });

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args);
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => reject(e.code === 'ENOENT' ? httpError(500, 'ffmpeg is not installed on the server. Install it (e.g. `brew install ffmpeg` / `apt install ffmpeg`).') : e));
    p.on('close', (c) => (c === 0 ? resolve(out) : reject(httpError(500, 'ffmpeg failed: ' + err.slice(-400)))));
  });
}

const readBody = (req, limit = 10e6) => new Promise((resolve, reject) => {
  const chunks = []; let n = 0;
  req.on('data', (c) => { n += c.length; if (n > limit) { reject(httpError(413, 'Too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => resolve(Buffer.concat(chunks)));
  req.on('error', reject);
});

function checkMediaUrl(u) {
  let url;
  try { url = new URL(u); } catch { throw httpError(400, 'Bad url'); }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.test(url.hostname)) throw httpError(400, 'Only twimg.com media is allowed');
  return url;
}

// POST /api/render  body: { cardPng: dataURL, videoUrl, width }  -> mp4
let active = 0;
async function render(req, res) {
  if (active >= 2) throw httpError(429, 'Server is busy, try again in a moment.');
  active++;
  try { return await renderInner(req, res); } finally { active--; }
}

async function renderInner(req, res) {
  const body = JSON.parse((await readBody(req)).toString());
  const videoUrl = checkMediaUrl(body.videoUrl);
  const card = Buffer.from(String(body.cardPng).split(',')[1] || '', 'base64');
  if (!card.length) throw httpError(400, 'Missing card image');
  const dir = await mkdtemp(path.join(tmpdir(), 'tweet-'));
  try {
    const vr = await fetch(videoUrl, { headers: { 'user-agent': UA } });
    if (!vr.ok) throw httpError(502, 'Could not download video');
    await writeFile(path.join(dir, 'in.mp4'), Buffer.from(await vr.arrayBuffer()));
    await writeFile(path.join(dir, 'card.png'), card);
    const probe = JSON.parse(await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'json', path.join(dir, 'in.mp4')]));
    const { width: vw, height: vh } = probe.streams[0];
    const pad = 24;
    const W = 720; // output width
    const innerW = W - pad * 2;
    const even = (n) => Math.round(n / 2) * 2;
    // Like Twitter's timeline, cap very tall videos at 4:5 (centre-cropped) unless crop is switched off.
    const fullH = even((vh / vw) * innerW);
    const crop = body.crop !== false && fullH > innerW * 1.25;
    const scaledH = crop ? even(innerW * 1.25) : fullH;
    const cardH = Number(body.cardHeight) || 200; // card PNG is drawn at exactly W px wide
    const H = even(cardH + scaledH + 20);
    // Rounded-corner mask + thin border (Twitter's media look), generated once as single-frame PNGs.
    const R = 28;
    const rr = (inset) => `lte(hypot(max(abs(X+0.5-${innerW}/2)-(${innerW}/2-${R}-${inset}),0),max(abs(Y+0.5-${scaledH}/2)-(${scaledH}/2-${R}-${inset}),0)),${R})*gte(X,${inset})*lt(X,${innerW}-${inset})*gte(Y,${inset})*lt(Y,${scaledH}-${inset})`;
    await run(FFMPEG, ['-y', '-f', 'lavfi', '-i', `color=black:s=${innerW}x${scaledH},format=gray,geq=lum='255*(${rr(0)})'`, '-frames:v', '1', path.join(dir, 'mask.png')]);
    await run(FFMPEG, ['-y', '-f', 'lavfi', '-i', `color=black:s=${innerW}x${scaledH},format=rgba,geq=r=207:g=217:b=222:a='255*(${rr(0)})*(1-(${rr(2)}))'`, '-frames:v', '1', path.join(dir, 'border.png')]);
    const filter = `color=white:s=${W}x${H},format=yuv420p[bg];` +
      `[0:v]format=rgba[card];[1:v]scale=${innerW}:${fullH},${crop ? `crop=${innerW}:${scaledH},` : ''}setsar=1,format=yuva420p[v0];[2:v]format=gray[m];[v0][m]alphamerge[v];[3:v]format=rgba[bd];` +
      `[bg][card]overlay=0:0[a];[a][v]overlay=${pad}:${cardH}:shortest=1[b];[b][bd]overlay=${pad}:${cardH}:shortest=1,format=yuv420p`;
    const out = path.join(dir, 'out.mp4');
    await run(FFMPEG, ['-y', '-loop', '1', '-i', path.join(dir, 'card.png'), '-i', path.join(dir, 'in.mp4'),
      '-loop', '1', '-i', path.join(dir, 'mask.png'), '-loop', '1', '-i', path.join(dir, 'border.png'),
      '-filter_complex', filter, '-map', '1:a?', '-c:v', 'libx264', '-preset', 'superfast', '-crf', '27', '-threads', '0', '-c:a', 'aac', '-shortest', '-movflags', '+faststart', out]);
    const { size } = await stat(out);
    res.writeHead(200, { 'content-type': 'video/mp4', 'content-disposition': `attachment; filename="tweet-${body.id || 'video'}.mp4"` });
    // Streamed (no content-length) so serverless hosts don't apply their buffered-response size cap.
    await new Promise((resolve, reject) => { const st = createReadStream(out); st.on('error', reject); res.on('close', resolve); st.pipe(res); });
  } finally {
    rm(dir, { recursive: true, force: true });
  }
}

export async function handleApi(req, res, next) {
  const url = new URL(req.url, 'http://x');
  try {
    if (url.pathname === '/api/tweet') {
      const id = parseTweetId(url.searchParams.get('url') || '');
      if (!id) throw httpError(400, 'That does not look like a Twitter/X status link.');
      const data = await lookup(id);
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(data));
    }
    if (url.pathname === '/api/health') {
      const v = (await run(FFMPEG, ['-version'])).split('\n')[0];
      const x = (await run(FFPROBE, ['-version'])).split('\n')[0];
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: true, ffmpeg: v, ffprobe: x }));
    }
    if (url.pathname === '/api/media') {
      const target = checkMediaUrl(url.searchParams.get('url'));
      const headers = { 'user-agent': UA };
      if (req.headers.range) headers.range = req.headers.range;
      const r = await fetch(target, { headers });
      const h = { 'content-type': r.headers.get('content-type') || 'application/octet-stream', 'access-control-allow-origin': '*' };
      for (const k of ['content-length', 'content-range', 'accept-ranges']) if (r.headers.get(k)) h[k] = r.headers.get(k);
      res.writeHead(r.status, h);
      if (!r.body) return res.end();
      return Readable.fromWeb(r.body).pipe(res);
    }
    if (url.pathname === '/api/render' && req.method === 'POST') return await render(req, res);
  } catch (e) {
    res.writeHead(e.status || 500, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ error: e.message }));
  }
  next?.();
}
