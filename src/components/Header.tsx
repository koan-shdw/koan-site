// Identity layer (spec §3.1) — grey glass card at 50%: anchor name, real name,
// role, one primary contact action (the email, top-right corner), quote +
// socials along the bottom. Contact lives HERE and only here; feed pills are
// filters, never contact. Behind it all, the art typer.
//
// The KOAN logotype is ASCII pasted over the card edge — figlet in the frame
// grey, TheDraw in true DOS color. Selection state lives in App (the KOAN
// egg opens the picker grid by the ANSI controller).
import { Icon } from './icons';
import { TdfLine, type TdfRows } from './logo';
import LOGOS from '../assets/logos.json';
import FAV from '../assets/logos-fav.json';

// favorite td renders ride in the tiny baked file — the header only waits
// on the 1.9MB chunk for non-shortlist colored picks
const FAV_TD = FAV.td as unknown as Record<string, TdfRows>;

export const EMAIL = 'alex@shdw.gallery';
export const LOGO_DEFAULT = 'ANSI Shadow';

export const SOCIALS = [
  { icon: 'instagram', label: 'koan.shdw', href: 'https://instagram.com/koan.shdw', hint: 'personal ig' },
  { icon: 'instagram', label: 'shdw.gallery', href: 'https://instagram.com/shdw.gallery', hint: 'the gallery ig' },
  { icon: 'x', label: 'x', href: 'https://x.com/koan_shdw', hint: '@koan_shdw' },
  { icon: 'youtube', label: 'youtube', href: 'https://youtube.com/@koan_shdw', hint: '@koan_shdw' },
  { icon: 'discord', label: 'discord', href: 'https://discord.gg/waRNx3UmcS', hint: 'join the discord' },
  { icon: 'github', label: 'github', href: 'https://github.com/koan-shdw', hint: 'the tools' },
];

export function Header({ font, tdf }: { font: string; tdf: Record<string, TdfRows> | null }) {
  const tdRows = font.startsWith('td:')
    ? FAV_TD[font.slice(3)] ?? tdf?.[font.slice(3)]
    : undefined;
  const figlet =
    !font.startsWith('td:') && font in LOGOS
      ? (LOGOS as Record<string, string>)[font]
      : (LOGOS as Record<string, string>)[LOGO_DEFAULT];
  return (
    <header className="id">
      <div className="id-in">
        <a className="id-mail" href={`mailto:${EMAIL}`} title="write to koan">
          <Icon name="mail" size={14} />
          {EMAIL}
        </a>
        <h1 className="id-name sr-only">KOAN</h1>
        <div className="id-logo">
          {tdRows ? (
            <pre className="id-ascii td" aria-hidden="true">
              {tdRows.map((r, i) => (
                <TdfLine key={i} row={r} />
              ))}
            </pre>
          ) : (
            <pre className="id-ascii" aria-hidden="true">
              {figlet}
            </pre>
          )}
        </div>
        <div className="id-real">Alexander Mitchell</div>
        <div className="id-title">ART PRODUCER</div>
        <div className="id-foot">
          <p className="id-quote">working with the world's best artists to make good art</p>
          <nav className="id-social" aria-label="social links">
            {SOCIALS.map((s) => (
              <a key={s.label} className="soc" href={s.href} title={s.hint} target="_blank" rel="noreferrer">
                <Icon name={s.icon} size={18} />
                <span className="soc-l">{s.label}</span>
              </a>
            ))}
          </nav>
        </div>
      </div>
    </header>
  );
}
