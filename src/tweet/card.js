// Draws the "tweet header" (avatar, name, handle, text) onto a canvas, like the reference video.
export const CARD_W = 720;
const PAD = 24;
const FONT = '-apple-system, "Segoe UI", Roboto, Helvetica, Arial, "Apple Color Emoji", "Noto Color Emoji", sans-serif';

const mediaProxy = (u) => `/api/media?url=${encodeURIComponent(u)}`;

export function loadImage(url, proxy = true) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = proxy ? mediaProxy(url) : url;
  });
}

function wrap(ctx, text, maxW) {
  const lines = [];
  for (const para of text.split('\n')) {
    if (!para.trim()) { lines.push(''); continue; }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (ctx.measureText(line + word).width > maxW && line.trim()) { lines.push(line.trimEnd()); line = word.trimStart(); }
      else line += word;
    }
    lines.push(line.trimEnd());
  }
  return lines;
}

function badge(ctx, x, y, r) {
  ctx.fillStyle = '#1d9bf0';
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = r * 0.22; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(x - r * 0.45, y + r * 0.02); ctx.lineTo(x - r * 0.1, y + r * 0.38); ctx.lineTo(x + r * 0.5, y - r * 0.35); ctx.stroke();
}

/** Returns a canvas CARD_W wide; height depends on the text length. */
export const MAX_LINES = 5;

export async function drawCard(tweet, { collapse = true } = {}) {
  const avatar = await loadImage(tweet.avatar).catch(() => null);
  const measure = document.createElement('canvas').getContext('2d');
  const textSize = 28, lineH = 38;
  measure.font = `${textSize}px ${FONT}`;
  let lines = wrap(measure, tweet.text, CARD_W - PAD * 2);
  if (collapse && lines.length > MAX_LINES) {
    lines = lines.slice(0, MAX_LINES);
    let last = lines[MAX_LINES - 1];
    while (last && measure.measureText(last + '…').width > CARD_W - PAD * 2) last = last.slice(0, -1);
    lines[MAX_LINES - 1] = last.replace(/[\s.,;:!?-]+$/, '') + '…';
  }
  const headerH = 56;
  const H = PAD + headerH + 14 + lines.length * lineH + 14;

  const c = document.createElement('canvas');
  c.width = CARD_W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, CARD_W, H);

  // avatar
  ctx.save();
  ctx.beginPath(); ctx.arc(PAD + 28, PAD + 28, 28, 0, Math.PI * 2); ctx.clip();
  if (avatar) ctx.drawImage(avatar, PAD, PAD, 56, 56); else { ctx.fillStyle = '#cfd9de'; ctx.fillRect(PAD, PAD, 56, 56); }
  ctx.restore();

  // name + badge + handle
  const tx = PAD + 56 + 14;
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#0f1419'; ctx.font = `700 26px ${FONT}`;
  let name = tweet.name;
  while (ctx.measureText(name).width > CARD_W - tx - PAD - 40 && name.length > 1) name = name.slice(0, -1);
  ctx.fillText(name, tx, PAD + 24);
  const nw = ctx.measureText(name).width;
  if (tweet.verified) badge(ctx, tx + nw + 16, PAD + 15, 11);
  ctx.fillStyle = '#536471'; ctx.font = `24px ${FONT}`;
  ctx.fillText('@' + tweet.handle, tx, PAD + 54);

  // body text
  ctx.fillStyle = '#0f1419'; ctx.font = `${textSize}px ${FONT}`;
  lines.forEach((l, i) => ctx.fillText(l, PAD, PAD + headerH + 14 + (i + 1) * lineH - 8));
  return c;
}

/** Card stacked over an image, as one PNG blob. */
export async function composeImage(tweet, imageUrl, opts) {
  const [card, img] = await Promise.all([drawCard(tweet, opts), loadImage(imageUrl)]);
  const innerW = CARD_W - PAD * 2;
  const imgH = Math.round((img.height / img.width) * innerW);
  const c = document.createElement('canvas');
  c.width = CARD_W; c.height = card.height + imgH + 20;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(card, 0, 0);
  ctx.save();
  ctx.beginPath(); ctx.roundRect(PAD, card.height, innerW, imgH, 28); ctx.clip();
  ctx.drawImage(img, PAD, card.height, innerW, imgH);
  ctx.restore();
  ctx.strokeStyle = '#cfd9de'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(PAD + 1, card.height + 1, innerW - 2, imgH - 2, 27); ctx.stroke();
  return new Promise((res) => c.toBlob(res, 'image/png'));
}
