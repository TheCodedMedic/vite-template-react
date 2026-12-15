import { useState, useEffect } from 'react';
import { drawCard, composeImage } from './card';

const proxy = (u) => `/api/media?url=${encodeURIComponent(u)}`;

function save(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

async function readError(res) {
  try { return (await res.json()).error; } catch { return `Request failed (${res.status})`; }
}

export default function TweetSaver() {
  const [link, setLink] = useState('');
  const [tweet, setTweet] = useState(null);
  const [cardUrl, setCardUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState('');
  const [collapse, setCollapse] = useState(true);
  const [crop, setCrop] = useState(true);

  useEffect(() => {
    if (!tweet) return;
    let live = true;
    drawCard(tweet, { collapse }).then((c) => live && setCardUrl(c.toDataURL('image/png'))).catch(() => {});
    return () => { live = false; };
  }, [tweet, collapse]);

  async function load(e) {
    e.preventDefault();
    setError(''); setTweet(null); setCardUrl(''); setLoading(true);
    try {
      const res = await fetch(`/api/tweet?url=${encodeURIComponent(link.trim())}`);
      if (!res.ok) throw new Error(await readError(res));
      const t = await res.json();
      setTweet(t);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function downloadVideo(m) {
    setBusy(m.url); setError('');
    try {
      const card = await drawCard(tweet, { collapse });
      const res = await fetch('/api/render', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ id: tweet.id, videoUrl: m.url, cardPng: card.toDataURL('image/png'), cardHeight: card.height, crop }),
      });
      if (!res.ok) throw new Error(await readError(res));
      save(await res.blob(), `tweet-${tweet.id}.mp4`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  async function downloadImage(m, i) {
    setBusy(m.url); setError('');
    try {
      save(await composeImage(tweet, m.url, { collapse }), `tweet-${tweet.id}-${i + 1}.png`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy('');
    }
  }

  return (
    <main className="ts">
      <h1>Tweet Saver</h1>
      <p className="sub">Paste a Twitter/X link to preview the tweet and save its image or video — with the tweet baked in.</p>

      <form onSubmit={load} className="row">
        <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://x.com/user/status/123…" aria-label="Tweet link" required />
        <button disabled={loading}>{loading ? 'Loading…' : 'Load'}</button>
      </form>

      <label className="opt"><input type="checkbox" checked={collapse} onChange={(e) => setCollapse(e.target.checked)} /> Shorten long tweets (…)</label>
      <label className="opt"><input type="checkbox" checked={crop} onChange={(e) => setCrop(e.target.checked)} /> Crop tall videos to 4:5 like Twitter (faster)</label>

      {error && <p className="err" role="alert">{error}</p>}

      {tweet && (
        <section className="preview">
          {cardUrl && <img className="card" src={cardUrl} alt={`Tweet by @${tweet.handle}`} />}
          {tweet.media.length === 0 && <p className="note">This tweet has no image or video.</p>}
          {tweet.media.map((m, i) => (
            <div className="media" key={m.url}>
              {m.type === 'image'
                ? <img src={proxy(m.preview)} alt="" />
                : <video src={proxy(m.url)} poster={proxy(m.poster)} controls playsInline loop={m.type === 'gif'} />}
              <button disabled={!!busy} onClick={() => (m.type === 'image' ? downloadImage(m, i) : downloadVideo(m))}>
                {busy === m.url ? 'Working…' : m.type === 'image' ? 'Download image with tweet' : 'Download video with tweet'}
              </button>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
