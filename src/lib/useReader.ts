import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** The essay reader (user decision 2026-12-20): a note opens as its own
    reading layer over the art, never inside the grid. The site fades out
    where it stands, is taken out of the flow while you read, and fades back
    in at the exact scroll spot you left. Two motion steps, both short
    (bible motion 1.1); reduced motion swaps instantly.

    Route: #/note/<slug>. Opened from the stream it is a history entry, so
    the browser's back closes it; arrived by a shared link there is nothing
    behind it, so closing lands on the stream instead of leaving the site.

    Stages:
      stream  the site, no reader
      out     the site fading out in place (reader not mounted yet)
      read    the site out of the flow and hidden; the reader is the page
      back    the reader fading out
      in      the site back in the flow at its old scroll spot, fading in */
export type ReaderStage = 'stream' | 'out' | 'read' | 'back' | 'in';

export const parseNoteHash = () =>
  decodeURIComponent(window.location.hash.match(/^#\/note\/(.+)$/)?.[1] ?? '') || null;

const OUT_MS = 180;
const BACK_MS = 160;
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// the language a tile was showing carries into the reader it opens
let pendingJa = false;
export function openNote(slug: string, ja = false) {
  pendingJa = ja;
  window.location.hash = `#/note/${encodeURIComponent(slug)}`;
}
export function takeNoteLang() {
  const ja = pendingJa;
  pendingJa = false;
  return ja;
}

// the stream's resting place, measured without the intro's transforms:
// the runway (frozen scroll) plus the stream's natural offset in the site
function streamTop() {
  const track = document.querySelector<HTMLElement>('.track');
  const site = track?.querySelector<HTMLElement>('.site');
  const feed = site?.querySelector<HTMLElement>('.feed');
  if (!track || !site || !feed) return 0;
  let y = 0;
  let el: HTMLElement | null = feed;
  while (el && el !== site) {
    y += el.offsetTop;
    el = el.offsetParent as HTMLElement | null;
  }
  const runway = track.offsetHeight - site.offsetHeight;
  return Math.max(0, runway + y - 12);
}

export function useReader() {
  const [slug, setSlug] = useState<string | null>(parseNoteHash);
  const [stage, setStage] = useState<ReaderStage>(() => (parseNoteHash() ? 'read' : 'stream'));
  const slugRef = useRef(slug);
  const streamY = useRef<number | null>(null); // null: arrived by link, land on the stream
  const fromStream = useRef(false); // an in-app open has a history entry behind it
  const returnTo = useRef<string | null>(null); // the tile that gets focus back
  const timer = useRef<number | undefined>(undefined);

  const later = useCallback((ms: number, fn: () => void) => {
    window.clearTimeout(timer.current);
    if (reduced()) fn();
    else timer.current = window.setTimeout(fn, ms);
  }, []);

  const shut = useCallback(() => {
    returnTo.current = slugRef.current;
    slugRef.current = null;
    setStage('back');
    later(BACK_MS, () => {
      setSlug(null);
      setStage('in');
    });
  }, [later]);

  useEffect(() => {
    // scroll is ours: the browser must not restore a reader position onto
    // the stream (or the reverse) mid-fade
    history.scrollRestoration = 'manual';
    const onHash = () => {
      const next = parseNoteHash();
      const cur = slugRef.current;
      if (next && !cur) {
        streamY.current = window.scrollY;
        fromStream.current = true;
        slugRef.current = next;
        setSlug(next);
        setStage('out');
        later(OUT_MS, () => setStage('read'));
      } else if (!next && cur) {
        shut();
      } else if (next && cur && next !== cur) {
        slugRef.current = next;
        setSlug(next);
        window.scrollTo(0, 0);
      }
    };
    window.addEventListener('hashchange', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.clearTimeout(timer.current);
    };
  }, [later, shut]);

  // before paint: the reader starts at its top; the site comes back exactly
  // where it was left, its tile focused again for keyboard readers
  useLayoutEffect(() => {
    if (stage === 'read') {
      window.scrollTo(0, 0);
    } else if (stage === 'in') {
      window.scrollTo(0, streamY.current ?? streamTop());
      const back = returnTo.current;
      if (back) {
        document
          .querySelector<HTMLElement>(`[data-note="${CSS.escape(back)}"] .card-link`)
          ?.focus({ preventScroll: true });
      }
    }
  }, [stage]);

  const close = useCallback(() => {
    if (!slugRef.current) return;
    if (fromStream.current) {
      fromStream.current = false;
      history.back(); // hashchange runs the close
    } else {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/`);
      streamY.current = null;
      shut();
    }
  }, [shut]);

  return { slug, stage, close };
}
