import { useEffect, useState } from 'react';
import { AnsiBackground } from './ansi/AnsiBackground';
import type { AnsiEngine } from './ansi/engine';
import { LIBRARY } from './library';
import { Header, LOGO_DEFAULT } from './components/Header';
import FAV from './assets/logos-fav.json';
import { LogoPicker } from './components/LogoPicker';
import type { TdfRows } from './components/logo';
import { ProjectCard } from './components/ProjectCard';
import { Feed } from './components/Feed';
import { Reader } from './components/Reader';
import { AnsiDock } from './components/AnsiDock';
import { SocialDock } from './components/SocialDock';
import { PROJECTS } from './mock/feed';
import { loadFeed, loadProjects } from './lib/loadFeed';
import { useFocusZone } from './lib/useFocusZone';
import { parseNoteHash, useReader } from './lib/useReader';
import type { FeedItem, SmallProject } from './types';

// the shortlist a fresh load draws from at random — user-curated, baked by
// gen-logos.mjs (td renders included so the header skips the 1.9MB chunk)
const FAVORITES: string[] = FAV.list;
const FAV_TD = FAV.td as unknown as Record<string, TdfRows>;
const LOGO_KEY = 'koan.logoFont';
const drawLogo = () => FAVORITES[Math.floor(Math.random() * FAVORITES.length)];

export default function App() {
  const [engine, setEngine] = useState<AnsiEngine | null>(null);
  // the stream holds only the posts in posts/ (user decision 2026-12-20), so
  // nothing renders in it until feed.json answers: no placeholder items.
  // feedLoaded gates the reader's not-found state: a shared link must show
  // loading, never "no such note", while the real feed is still in flight
  // (docs/note-share-pages-spec.md §6)
  const [items, setItems] = useState<FeedItem[]>([]);
  const [feedLoaded, setFeedLoaded] = useState(false);
  // #/note/<slug> opens the reader over the site (user decision 2026-12-20)
  const { slug: noteSlug, stage, close: closeNote } = useReader();
  // finished public repos (>=1 release) — section hidden until data exists
  const [minis, setMinis] = useState<SmallProject[] | null>(null);
  const [minisOpen, setMinisOpen] = useState(() => localStorage.getItem('koan.minis') !== '0');
  const toggleMinis = () => {
    setMinisOpen((v) => {
      localStorage.setItem('koan.minis', v ? '0' : '1');
      return !v;
    });
  };
  useEffect(() => {
    let live = true;
    void loadFeed().then((f) => {
      if (!live) return;
      if (f) setItems(f);
      setFeedLoaded(true);
    });
    void loadProjects().then((p) => {
      if (live && p) setMinis(p);
    });
    return () => {
      live = false;
    };
  }, []);

  const note = noteSlug
    ? items.find((i) => i.id === `post-${noteSlug}` || i.id === noteSlug) ?? null
    : null;

  // logotype (KOAN egg): caps KOAN reveals the dock chip; the chip opens
  // the name grid; hover previews live, click commits; Esc backs out one
  // layer (grid, then chip). Picks stick; __random draws from FAVORITES.
  const [logoFont, setLogoFont] = useState(() => localStorage.getItem(LOGO_KEY) ?? drawLogo());
  // ?egg opens the picker on load — debugging the grid without a keyboard
  const [egg, setEgg] = useState(() => window.location.search.includes('egg'));
  const [gridOpen, setGridOpen] = useState(() => window.location.search.includes('egg'));
  const [previewFont, setPreviewFont] = useState<string | null>(null);
  const [tdf, setTdf] = useState<Record<string, TdfRows> | null>(null);

  useEffect(() => {
    let buf = '';
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
      if (e.key === 'Escape') {
        if (parseNoteHash()) return; // the reader's Esc, not the egg's
        setGridOpen((open) => {
          if (!open) setEgg(false);
          return false;
        });
        setPreviewFont(null);
        return;
      }
      if (e.key.length !== 1) return;
      buf = (buf + e.key).slice(-4);
      if (buf === 'KOAN') setEgg(true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // the colored set is 1.9MB — fetched once the egg wakes (hover previews
  // need it) or for a colored logo NOT baked into the favorites; never for
  // civilians on a shortlist draw
  useEffect(() => {
    if (!tdf && (egg || (logoFont.startsWith('td:') && !(logoFont.slice(3) in FAV_TD)))) {
      void import('./assets/logos-tdf.json').then((m) =>
        setTdf(m.default as unknown as Record<string, TdfRows>),
      );
    }
  }, [egg, logoFont, tdf]);

  const pickLogo = (f: string) => {
    if (f === '__random') {
      localStorage.removeItem(LOGO_KEY);
      setLogoFont(drawLogo());
    } else {
      setLogoFont(f);
      localStorage.setItem(LOGO_KEY, f);
    }
    setPreviewFont(null);
    setGridOpen(false);
  };

  const shownFont = previewFont ?? logoFont;
  const chipName = (logoFont.startsWith('td:') ? logoFont.slice(3) : logoFont) || LOGO_DEFAULT;

  useEffect(() => {
    document.title = note?.title ? `${note.title} · KOAN` : 'KOAN';
  }, [note?.title]);

  // scroll focus + stack (docs/focus-ui-spec.md): identity 0, projects 1,
  // tools 2, stream 3; dep re-arms measurement when the tools zone mounts
  // late or folds
  const { refs, lit } = useFocusZone(4, `${minis?.length ?? -1}:${minisOpen}`);
  const zone = (i: number, base = '') => ({
    className: `${base} zone ${lit === i ? 'lit' : 'dim'}`.trim(),
    ref: (el: HTMLElement | null) => {
      refs.current[i] = el;
    },
  });

  // the reader takes the page: the site is out of the flow (stage read/back)
  const reading = stage === 'read' || stage === 'back';

  return (
    <>
      <AnsiBackground arts={LIBRARY} onEngine={setEngine} />
      {/* assembly intro: .track's tail is the runway, .site pins inside it
          while the sections glide into place (docs/focus-ui-spec.md §2).
          Reader stages fade it out, park it, and fade it back in place */}
      <div
        className={`track ${stage === 'out' ? 'out' : reading ? 'gone' : stage === 'in' ? 'in' : ''}`}
        aria-hidden={reading || undefined}
      >
        <div className="site">
          <main>
            <div {...zone(0)}>
              <Header font={shownFont} tdf={tdf} />
            </div>
            <section aria-label="main projects" {...zone(1, 'sec')}>
            <h2 className="sec-head">main projects</h2>
            <div className="projects">
              {PROJECTS.map((p) => (
                <ProjectCard key={p.id} p={p} />
              ))}
            </div>
          </section>
          {minis && (
            <>
              <section aria-label="tools in development" {...zone(2, 'sec')}>
              <h2 className="sec-head as-btn">
                <button
                  className="sec-toggle"
                  onClick={toggleMinis}
                  title={minisOpen ? 'collapse the grid' : 'expand the grid'}
                  aria-expanded={minisOpen}
                >
                  <span className="sec-caret">{minisOpen ? '▾' : '▸'}</span>
                  tools in development
                  <span className="sec-n">{minis.length}</span>
                </button>
              </h2>
              {minisOpen && (
                <div className="minis-grid">
                  {minis.map((p) => (
                    <a
                      key={p.id}
                      className="mini"
                      href={p.url}
                      target="_blank"
                      rel="noreferrer"
                      title={
                        (p.tag ? `${p.tag} · ` : '') +
                        (p.url.includes('github.com') ? 'open on github' : 'open the tool')
                      }
                    >
                      {p.img && <img className="mini-img" src={p.img} alt="" loading="lazy" />}
                      <span className="mini-body">
                        <span className="mini-name">{p.name}</span>
                        {p.desc && <span className="mini-desc">{p.desc}</span>}
                        <span className="mini-meta">
                          {p.tag && <span className="mini-tag">{p.tag}</span>}
                          <span>{p.date.slice(0, 10)}</span>
                        </span>
                      </span>
                    </a>
                  ))}
                </div>
              )}
            </section>
            </>
          )}
          <div {...zone(3, 'zone-stream')}>
            {feedLoaded && <Feed items={items} />}
          </div>
        </main>
          <footer className="foot">KOAN · 2026 · original ANSI art, own engine</footer>
        </div>
      </div>
      {reading && noteSlug && (
        <Reader
          key={noteSlug}
          item={note}
          slug={noteSlug}
          loaded={feedLoaded}
          leaving={stage === 'back'}
          onClose={closeNote}
        />
      )}
      {/* the corner docks are stream furniture: not needed while reading
          (bible components 6.1) */}
      {!reading && (
        <div className={`docks ${stage === 'out' ? 'out' : stage === 'in' ? 'in' : ''}`}>
          <AnsiDock
            engine={engine}
            logoChip={egg ? { name: chipName, onClick: () => setGridOpen((v) => !v) } : null}
          />
          <SocialDock />
        </div>
      )}
      {gridOpen && (
        <LogoPicker current={logoFont} tdf={tdf} onPick={pickLogo} onHover={setPreviewFont} />
      )}
    </>
  );
}
