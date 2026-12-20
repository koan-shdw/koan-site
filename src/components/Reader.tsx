import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { FeedItem } from '../types';
import { takeNoteLang } from '../lib/useReader';
import { Bubbles } from './FeedCard';
import { ShareChip } from './ShareChip';

// The essay reader (user decision 2026-12-20): one reading column over the
// art. Everything not needed while reading is gone (bible components 6.1);
// the bar keeps the way back, the language and the share link, and its
// bottom edge fills as you read. The end of the essay offers the way on.
export function Reader({
  item,
  slug,
  loaded,
  leaving,
  onClose,
}: {
  item: FeedItem | null;
  slug: string;
  loaded: boolean;
  leaving: boolean;
  onClose: () => void;
}) {
  const [ja, setJa] = useState(takeNoteLang);
  const barRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLHeadingElement>(null);
  const turnsRef = useRef<HTMLDivElement>(null);
  const anchor = useRef<{ i: number; top: number } | null>(null);

  const hasJa = Boolean(item?.bodyJa);
  const title = ja && item?.titleJa ? item.titleJa : item?.title;
  const body = ja && item?.bodyJa ? item.bodyJa : item?.body;
  const convo = ja && item?.convoJa ? item.convoJa : item?.convo;

  // reading progress: a CSS var on the bar, no re-render per scroll
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const on = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.setProperty('--read', String(max > 0 ? Math.min(1, window.scrollY / max) : 1));
    };
    on();
    window.addEventListener('scroll', on, { passive: true });
    window.addEventListener('resize', on);
    return () => {
      window.removeEventListener('scroll', on);
      window.removeEventListener('resize', on);
    };
  }, [item, ja]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // the title takes focus so a screen reader announces what opened
  useEffect(() => {
    headRef.current?.focus({ preventScroll: true });
  }, [item?.id]);

  // switching language keeps your place: the turn at the top of the screen
  // stays at the top (both versions have the same turns in the same order)
  const switchLang = (next: boolean) => {
    if (next === ja) return;
    const turns = turnsRef.current?.querySelectorAll('.turn');
    const barBottom = barRef.current?.getBoundingClientRect().bottom ?? 0;
    anchor.current = null;
    if (turns) {
      for (let i = 0; i < turns.length; i++) {
        const r = turns[i].getBoundingClientRect();
        if (r.bottom > barBottom) {
          anchor.current = { i, top: r.top };
          break;
        }
      }
    }
    setJa(next);
  };
  // the other language's text keeps growing for a moment after the swap
  // (its font arrives late), so the place is held until it settles
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const box = turnsRef.current;
    if (!a || !box) return;
    const place = () => {
      const el = box.querySelectorAll('.turn')[a.i];
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - a.top);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(box);
    void document.fonts?.ready.then(place);
    const done = window.setTimeout(() => ro.disconnect(), 1000);
    return () => {
      ro.disconnect();
      window.clearTimeout(done);
    };
  }, [ja]);

  const back = (
    <button className="reader-back" onClick={onClose}>
      ← back to the stream
    </button>
  );

  return (
    <main className={`reader ${leaving ? 'leaving' : ''}`} aria-label={title ?? 'note'}>
      <div className="reader-bar" ref={barRef}>
        {back}
        {hasJa && (
          <span className="lang" role="group" aria-label="language">
            <button className={`lang-b ${ja ? '' : 'on'}`} onClick={() => switchLang(false)} title="read in english">
              en
            </button>
            <button className={`lang-b ${ja ? 'on' : ''}`} onClick={() => switchLang(true)} title="日本語で読む">
              日本語
            </button>
          </span>
        )}
        {item && <ShareChip slug={slug} />}
      </div>

      <article className="reader-card">
        {item ? (
          <>
            <h1 className="reader-title" ref={headRef} tabIndex={-1}>
              {title}
            </h1>
            <div className="reader-meta">
              <span>{item.date.slice(0, 10)}</span>
              {item.tags?.map((t) => (
                <span key={t}>#{t}</span>
              ))}
            </div>
            {convo ? (
              <div ref={turnsRef}>
                <Bubbles turns={convo} />
              </div>
            ) : (
              <div className="reader-body">
                {body?.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>)}
              </div>
            )}
          </>
        ) : (
          <p className="empty" ref={headRef as React.Ref<HTMLParagraphElement>} tabIndex={-1}>
            {loaded ? 'no such note' : 'loading…'}
          </p>
        )}
      </article>

      {item && <div className="reader-end">{back}</div>}
    </main>
  );
}
