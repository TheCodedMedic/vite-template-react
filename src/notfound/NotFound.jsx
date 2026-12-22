import { useEffect, useRef, useState } from 'react';
import '@fontsource-variable/bricolage-grotesque/index.css';
import './NotFound.css';

const LEVEL = 45;
const GRAVITY = 1;

const LETTERS = [
  'If you are reading this, the page did not make it. Tell my bookmarks I loved them.',
  'Day 404. Still no sign of the page. The crab has started giving orders.',
  'Dear finder: the link was already broken when I got here.',
  'Send snacks. Also, a sitemap.',
  'X marks the spot. The spot has since been moved to a new URL.',
];

const ICONS = {
  wave: 'M2 9c2.5-3 5-3 7 0s4.5 3 7 0 4-2.5 6-1M2 16c2.5-3 5-3 7 0s4.5 3 7 0 4-2.5 6-1',
  shake: 'M8 4h8v16H8zM4.5 8v8M19.5 8v8M2 10.5v3M22 10.5v3',
  tilt: 'M3 19h18L3 9z',
  toss: 'M12 20V5M6 10.5 12 4.5l6 6',
  bubbles: 'M9 19a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM17.5 9.5a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18.5 17.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  freeze: 'M12 2v20M3.3 7l17.4 10M20.7 7 3.3 17M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5',
  thaw: 'M12 16.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  sound: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  mute: 'M4 9.5v5h3.5L12 19V5L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5',
  reset: 'M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5',
  chevron: 'm6 9 6 6 6-6',
};

const Icon = ({ name }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[name]} /></svg>
);

const NotFound = ({ homeHref = '/' }) => {
  const canvasRef = useRef(null);
  const tank = useRef(null);
  const [status, setStatus] = useState('loading'); // loading | ready | failed
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState(LEVEL);
  const [gravity, setGravity] = useState(GRAVITY);
  const [tilt, setTilt] = useState(false);
  const [sound, setSound] = useState(false);
  const [winter, setWinter] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [askMotion, setAskMotion] = useState(false);
  const [touch] = useState(() => window.matchMedia?.('(pointer: coarse)').matches ?? false);
  const [letter, setLetter] = useState(null);

  useEffect(() => {
    const title = document.title;
    document.title = 'Page not found · Saltglass';
    return () => { document.title = title; };
  }, []);

  useEffect(() => {
    let cancelled = false;
    let aquarium;
    let wait;
    let next = Math.floor(Math.random() * LETTERS.length);
    const fail = (error) => {
      if (cancelled) return;
      if (error) console.warn('The 404 tank could not start:', error);
      aquarium?.dispose();
      aquarium = null;
      tank.current = null;
      setStatus('failed');
    };
    const start = async () => {
      if (!window.WebGL2RenderingContext) return fail();
      const { createAquarium } = await import('./engine');
      if (cancelled) return undefined;
      aquarium = await createAquarium(canvasRef.current, {
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onHome: () => window.location.assign(homeHref),
        onMessage: () => {
          setLetter(LETTERS[next % LETTERS.length]);
          next += 1;
        },
        onChange: (change) => {
          if ('winter' in change) setWinter(change.winter);
          if ('frozen' in change) setFrozen(change.frozen);
        },
        onError: () => fail('the graphics context was lost'),
      });
      if (cancelled) return aquarium.dispose();
      tank.current = aquarium;
      if (import.meta.env.DEV) window.__tank = aquarium;
      // Phones that need no permission start sending readings straight away.
      wait = setTimeout(() => setAskMotion(Boolean(tank.current?.motion.needsPermission)), 1200);
      setStatus('ready');
      return undefined;
    };
    start().catch(fail);
    return () => {
      cancelled = true;
      clearTimeout(wait);
      if (tank.current === aquarium) tank.current = null;
      aquarium?.dispose();
    };
  }, [homeHref]);

  useEffect(() => {
    if (!letter) return undefined;
    const id = setTimeout(() => setLetter(null), 9000);
    return () => clearTimeout(id);
  }, [letter]);

  const act = (name) => () => tank.current?.[name]();

  const reset = () => {
    setLevel(LEVEL);
    setGravity(GRAVITY);
    setTilt(false);
    setLetter(null);
    tank.current?.reset();
  };

  const allowMotion = async () => {
    await tank.current?.askForMotion();
    setAskMotion(false);
  };

  const actions = [
    ['wave', 'Wave', act('wave')],
    ['shake', 'Shake', act('shake')],
    ['toss', 'Toss', act('toss')],
    ['bubbles', 'Bubbles', act('fizz')],
  ];

  return (
    <main className={`nf${winter ? ' nf-winter' : ''}`} data-status={status}>
      <div className="nf-copy">
        <p className="nf-code">Error 404</p>
        <h1>This page went overboard</h1>
        <p className="nf-lead">
          {status === 'failed'
            ? 'We looked everywhere, including under the crab. Head back and try another link.'
            : `We are still fishing for it. ${touch ? 'Shake your phone, tip it sideways,' : 'Drag the window around, make a wave,'} or throw a digit.`}
        </p>
      </div>

      {status === 'failed' ? (
        <p className="nf-still" aria-hidden="true"><span>4</span><i /><span>4</span></p>
      ) : (
        <canvas
          ref={canvasRef}
          className="nf-canvas"
          role="img"
          aria-label="A tank of water with a floating 404, fish, jellyfish and a crab"
        />
      )}

      <header className="nf-bar">
        <a className="nf-brand" href={homeHref} aria-label="Saltglass home">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <circle cx="16" cy="16" r="11" />
            <path d="M5.5 17c3.5-3.5 7-3.5 10.5 0s7 3.5 10.5 0" />
          </svg>
          Saltglass
        </a>
        <a className="nf-home" href={homeHref}>Take me home</a>
      </header>

      {status === 'ready' && (
        <section className="nf-panel" aria-label="Tank controls">
          <button type="button" className="nf-toggle" aria-expanded={open} aria-controls="nf-controls" onClick={() => setOpen(!open)}>
            Tank controls <Icon name="chevron" />
          </button>
          <div id="nf-controls" className="nf-controls" hidden={!open}>
            <div className="nf-grid">
              {actions.map(([icon, label, onClick]) => (
                <button type="button" key={icon} onClick={onClick}><Icon name={icon} />{label}</button>
              ))}
              {!touch && (
                <button
                  type="button"
                  aria-pressed={tilt}
                  onClick={() => {
                    setTilt(!tilt);
                    tank.current?.setTilt(!tilt);
                  }}
                >
                  <Icon name="tilt" />Tilt
                </button>
              )}
              <button
                type="button"
                aria-pressed={sound}
                onClick={() => {
                  setSound(!sound);
                  tank.current?.setSound(!sound);
                }}
              >
                <Icon name={sound ? 'sound' : 'mute'} />Sound
              </button>
            </div>
            <button type="button" className="nf-season" onClick={() => tank.current?.setWinter(!winter)}>
              <Icon name={winter ? 'thaw' : 'freeze'} />{winter ? 'Thaw it out' : 'Freeze it over'}
            </button>
            <label>
              <span>Water level <b>{level}%</b></span>
              <input
                type="range" aria-label="Water level" min="24" max="68" value={level}
                onChange={(e) => {
                  setLevel(Number(e.target.value));
                  tank.current?.setLevel(Number(e.target.value));
                }}
              />
            </label>
            <label>
              <span>Gravity <b>{gravity.toFixed(1)}×</b></span>
              <input
                type="range" aria-label="Gravity" min="0.2" max="2" step="0.1" value={gravity}
                onChange={(e) => {
                  setGravity(Number(e.target.value));
                  tank.current?.setGravity(Number(e.target.value));
                }}
              />
            </label>
            <button type="button" className="nf-reset" onClick={reset}><Icon name="reset" />Reset</button>
          </div>
        </section>
      )}

      <div className="nf-notes" aria-live="polite">
        {letter && (
          <p className="nf-letter">
            {letter}
            <button type="button" aria-label="Put the letter back" onClick={() => setLetter(null)}>×</button>
          </p>
        )}
        {!letter && frozen && <p className="nf-hint">Tap the ice until it gives way</p>}
        {!letter && !frozen && askMotion && (
          <button type="button" className="nf-hint" onClick={allowMotion}>Let the water feel your phone move</button>
        )}
      </div>
    </main>
  );
};

export default NotFound;
