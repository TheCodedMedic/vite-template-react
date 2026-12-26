import { useState, useEffect } from 'react';
import { drawCard, composeImage } from './card';
import moon from './moon.jpg';

const proxy = (u) => `/api/media?url=${encodeURIComponent(u)}`;

function save(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

// The tweet's own picture becomes the backdrop.
const pictureOf = (m) => m && (m.type === 'image' ? m.preview : m.poster);

const DownloadIcon = () => (
  <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M12 4v11M7 11l5 5 5-5M5 20h14" />
  </svg>
);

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

  const picture = pictureOf(tweet?.media[0]);

  return (
    <main className="ts">
      {picture
        ? <img key={picture} className="backdrop" src={proxy(picture)} alt="" />
        : <img className="backdrop moon" src={moon} alt="" />}
      <div className="scrim" />

      <header>Tweet Saver</header>

      <div className="stage">
        <section className="intro">
          <h1>Every tweet deserves a proper screening</h1>
          <form onSubmit={load}>
            <label htmlFor="link">Paste a link from X</label>
            <div className="bar">
              <input id="link" type="text" inputMode="url" autoComplete="off" autoCapitalize="off" spellCheck="false" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://x.com/user/status/123" required />
              <button disabled={loading}>{loading ? 'Loading…' : 'Load'}</button>
            </div>
            <div className="opts">
              <label><input type="checkbox" checked={collapse} onChange={(e) => setCollapse(e.target.checked)} />Shorten long tweets</label>
              <label><input type="checkbox" checked={crop} onChange={(e) => setCrop(e.target.checked)} />Crop tall videos to 4:5</label>
            </div>
          </form>
          {error && <p className="err" role="alert">{error}</p>}
        </section>

        {tweet && (
          <section className="result" aria-label="Preview">
            {(tweet.media.length ? tweet.media : [null]).map((m, i) => (
              <div className="item" key={m?.url || 'none'}>
                <div className="sheet">
                  {cardUrl && <img className="card" src={cardUrl} alt={`Tweet by @${tweet.handle}`} />}
                  {m && (
                    <div className="media">
                      {m.type === 'image'
                        ? <img src={proxy(m.preview)} alt="" />
                        : <video className={crop ? 'crop' : ''} src={proxy(m.url)} poster={proxy(m.poster)} controls playsInline loop={m.type === 'gif'} />}
                    </div>
                  )}
                </div>
                {m ? (
                  <button disabled={!!busy} onClick={() => (m.type === 'image' ? downloadImage(m, i) : downloadVideo(m))}>
                    {busy === m.url ? 'Working…' : <><DownloadIcon />{m.type === 'image' ? 'Download image' : 'Download video'}</>}
                  </button>
                ) : <p className="note">This tweet has no photo or video to save.</p>}
                {m && busy === m.url && m.type !== 'image' && <p className="note" role="status">Making your video. Long ones can take a minute or two, so keep this page open.</p>}
              </div>
            ))}
          </section>
        )}
      </div>
    </main>
  );
}
