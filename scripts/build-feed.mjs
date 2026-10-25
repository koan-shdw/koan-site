#!/usr/bin/env node
// The site's entire "backend": builds public/feed.json (spec §5/§8, revised to
// GitHub Pages + Actions cron — no server).
//
// Sources:
//   - GitHub public events for GITHUB_USER  → releases, new repos, pushes
//   - koan-posts private repo (needs token) → claude diary posts + manual X entries
//   - the previous feed.json                → items persist beyond the events window
//
// Runs hourly in .github/workflows/site.yml and locally:
//   GITHUB_TOKEN=$(gh auth token) node scripts/build-feed.mjs

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'feed.json');
const USER = process.env.GITHUB_USER ?? 'koan-shdw';
const POSTS_REPO = process.env.POSTS_REPO ?? `${USER}/koan-posts`;
const TOKEN = process.env.GITHUB_TOKEN ?? process.env.FEED_TOKEN ?? '';

const headers = {
  'user-agent': 'koan-site-feed',
  accept: 'application/vnd.github+json',
};
if (TOKEN) headers.authorization = `Bearer ${TOKEN}`;

async function gh(path) {
  const res = await fetch(`https://api.github.com${path}`, { headers });
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
  return res.json();
}

const truncate = (s, n = 500) => {
  const t = (s ?? '').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// release notes arrive as markdown — the feed shows plain text
const stripMd = (s) =>
  (s ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\*\*([^*]*)\*\*/g, '$1')
    .replace(/__([^_]*)__/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/\[([^\]]*)\]\(([^)]*)\)/g, '$1')
    .replace(/\r?\n+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();

// Card image for a repo: curated product shot when one exists in
// public/media/tools/, github's repo card only as the fallback.
function repoImage(fullName) {
  const short = fullName.split('/')[1] ?? fullName;
  const shot = join(ROOT, 'public', 'media', 'tools', `${short}.png`);
  return existsSync(shot)
    ? `media/tools/${short}.png`
    : `https://opengraph.githubassets.com/1/${fullName}`;
}

// ---- github: releases only, opted in ---------------------------------------
// The feed shows finished work, not process: releases, never pushes or repo
// creations (user decision 2026-08-02). And only releases whose body carries
// the [feed] marker — git is silent unless deliberately sent to the stream
// (quiet-git-spec.md, user decision 2026-08-13).
async function githubItems() {
  let events = [];
  try {
    events = await gh(`/users/${USER}/events/public?per_page=100`);
  } catch (e) {
    console.error('github events failed:', e.message);
    return [];
  }
  const items = [];
  for (const ev of events) {
    if (ev.type !== 'ReleaseEvent' || ev.payload?.action !== 'published') continue;
    const repo = ev.repo?.name ?? '';
    const short = repo.split('/')[1] ?? repo;
    const r = ev.payload.release;
    if (!/\[feed\]/i.test(r.body ?? '')) continue;
    items.push({
      id: `gh-rel-${r.id}`,
      source: 'github',
      date: r.published_at,
      // release name says it best ("KOAN.ansi 1.0.0") — but a bare version
      // number gets the project name prefixed ("video-dancer 0.7.2")
      title: (() => {
        const nm = (r.name ?? '').trim();
        const bareVersion = /^v?\d[\d.\-a-z]*$/i.test(nm);
        return nm && !bareVersion ? nm : `${short} ${nm || r.tag_name}`;
      })(),
      body: truncate(stripMd((r.body ?? '').replace(/\[feed\]/gi, ''))),
      media: [repoImage(repo)],
      link: r.html_url,
      // survives the retro purge below; entry through the [feed] gate proves intent
      fed: true,
    });
  }
  return items;
}

// ---- youtube: channel RSS (no API key) --------------------------------------
const YT_CHANNEL_ID = process.env.YOUTUBE_CHANNEL_ID ?? 'UC2aWoJWpzsV2qhfJPW6F5PA'; // @koan_shdw

const XML_ENT = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&apos;': "'" };
const decodeXml = (s) => (s ?? '').replace(/&amp;|&lt;|&gt;|&quot;|&#39;|&apos;/g, (m) => XML_ENT[m]);

async function youtubeItems() {
  try {
    const res = await fetch(`https://www.youtube.com/feeds/videos.xml?channel_id=${YT_CHANNEL_ID}`, {
      headers: { 'user-agent': 'koan-site-feed' },
    });
    if (!res.ok) throw new Error(String(res.status));
    const xml = await res.text();
    const items = [];
    for (const m of xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
      const e = m[1];
      const vid = e.match(/<yt:videoId>([^<]+)/)?.[1];
      const date = e.match(/<published>([^<]+)/)?.[1];
      if (!vid || !date) continue;
      items.push({
        id: `yt-${vid}`,
        source: 'youtube',
        date,
        title: decodeXml(e.match(/<title>([^<]*)/)?.[1]),
        body: truncate(decodeXml(e.match(/<media:description>([\s\S]*?)<\/media:description>/)?.[1])),
        media: [`https://i.ytimg.com/vi/${vid}/hqdefault.jpg`],
        link: `https://www.youtube.com/watch?v=${vid}`,
      });
    }
    return items;
  } catch (e) {
    console.error(`youtube feed failed (${e.message}) — skipping`);
    return [];
  }
}

// ---- tools in development (topic scheme) ------------------------------------
// A repo is a tool IFF its GitHub topics include 'koan-tool'. The topic is
// explicit intent: tagged repos always list, releases or not. Card url is the
// homepage (live web app) when set, else the repo (installer/download case).
const PROJ_OUT = join(ROOT, 'public', 'projects.json');

// The one-line descs, in the site's voice. GitHub's repo description is the
// fallback for anything not named here.
const PROJECT_DESC = {
  'VIDEO-DANCER': 'Desktop AI video generation creative suite.',
  'KOAN-ANSI': 'Small ANSI art generator. Image and video in, BBS art out.',
  'KOAN-IMG': 'AI image curation tool. Search your own archive by meaning.',
  'SPRITE-DANCER': 'AI sprite generator. One character in, a full moveset out.',
  'ghidorah': 'Multi-model, multi-headed harness built on Hermes. Designed to make apps.',
};

async function buildProjects() {
  let repos = [];
  try {
    repos = await gh(`/users/${USER}/repos?per_page=100&sort=updated`);
  } catch (e) {
    console.error('projects: repo list failed:', e.message);
    return;
  }
  const projects = [];
  for (const r of repos) {
    if (r.fork || r.private) continue;
    if (!(r.topics ?? []).includes('koan-tool')) continue;
    // newest release of any kind (betas ship); a tagged repo with none still lists
    let rel = null;
    try {
      [rel] = await gh(`/repos/${r.full_name}/releases?per_page=1`);
    } catch (e) {
      console.error(`projects: releases for ${r.name} failed (${e.message})`);
    }
    projects.push({
      id: r.name,
      name: r.name,
      desc: PROJECT_DESC[r.name] ?? r.description ?? '',
      url: r.homepage || r.html_url,
      tag: rel?.tag_name ?? '',
      date: rel?.published_at ?? r.pushed_at,
      img: repoImage(r.full_name),
    });
  }
  projects.sort((a, b) => b.date.localeCompare(a.date));
  const prevP = existsSync(PROJ_OUT) ? (JSON.parse(readFileSync(PROJ_OUT, 'utf8')).projects ?? []) : [];
  if (JSON.stringify(projects) === JSON.stringify(prevP)) {
    console.log(`projects.json unchanged (${projects.length} projects)`);
  } else {
    writeFileSync(PROJ_OUT, JSON.stringify({ generated: new Date().toISOString(), projects }, null, 1));
    console.log(`projects.json: ${projects.length} finished projects`);
  }
}

// ---- koan-posts ------------------------------------------------------------
// format: convo — blank lines separate turns, speakers strictly alternate
// from `first`; single newlines stay inside a turn (docs/convo-notes-spec.md).
// The app footer and doubled paragraphs are transcription noise, stripped
// here so post files stay verbatim to what the voice app produced.
function parseConvo(text, first) {
  const blocks = [];
  for (const b of text.split(/\r?\n[ \t]*\r?\n+/)) {
    const t = b.trim();
    if (!t || /^Claude is AI and can make mistakes/i.test(t)) continue;
    if (t === blocks[blocks.length - 1]) continue; // voice app double-emit
    blocks.push(t);
  }
  return blocks.map((text, i) => ({
    who: (i % 2 === 0) === (first === 'claude') ? 'claude' : 'koan',
    text,
  }));
}

function parsePost(name, raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i > 0) meta[line.slice(0, i).trim().toLowerCase()] = line.slice(i + 1).trim();
  }
  if (!meta.date) return null;
  const [en, ja] = m[2].split(/^--- ?ja ?---$/m).map((s) => (s ?? '').trim());
  const item = {
    id: `post-${name.replace(/\.md$/i, '')}`,
    source: meta.source === 'x' ? 'x' : 'claude',
    date: meta.date,
    body: en ?? '',
  };
  if (meta.title) item.title = meta.title;
  if (meta['title-ja']) item.titleJa = meta['title-ja'];
  if (ja) item.bodyJa = ja;
  if (meta.link) item.link = meta.link;
  const list = (v) => v.split(',').map((t) => t.trim()).filter(Boolean);
  if (meta.tags) item.tags = list(meta.tags);
  if (meta.media) item.media = list(meta.media);
  if ((meta.format ?? '').toLowerCase() === 'convo') {
    const first = (meta.first ?? '').toLowerCase() === 'claude' ? 'claude' : 'koan';
    item.convo = parseConvo(en ?? '', first);
    item.body = truncate(item.convo.map((t) => t.text).join(' '));
    if (ja) {
      item.convoJa = parseConvo(ja, first);
      item.bodyJa = truncate(item.convoJa.map((t) => t.text).join(' '));
    } else {
      console.error(`post ${name}: convo without a ja section (every note ships EN+JA)`);
    }
  }
  return item;
}

async function postItems() {
  if (!TOKEN) {
    console.error('no GITHUB_TOKEN — skipping koan-posts (private)');
    return [];
  }
  let list = [];
  try {
    list = await gh(`/repos/${POSTS_REPO}/contents/posts`);
  } catch (e) {
    console.error(`koan-posts unreadable (${e.message}) — skipping`);
    return [];
  }
  const items = [];
  for (const f of list) {
    if (!f.name.endsWith('.md') || f.name.startsWith('_')) continue;
    try {
      const res = await fetch(f.download_url, { headers });
      if (!res.ok) throw new Error(String(res.status));
      const item = parsePost(f.name, await res.text());
      if (item) items.push(item);
      else console.error(`post ${f.name}: bad frontmatter — skipped`);
    } catch (e) {
      console.error(`post ${f.name}: ${e.message} — skipped`);
    }
  }
  return items;
}

// ---- merge + write ---------------------------------------------------------
// legacy purge: push/new-repo items no longer belong in the feed, and neither
// do releases that never went through the [feed] gate (fed flag,
// quiet-git-spec.md §4). The no-change guard compares against the RAW file so
// a purge alone still writes.
const prevRaw = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')).items ?? []) : [];
const prev = prevRaw.filter(
  (it) => !/^gh-(push|new)-/.test(it.id) && !(/^gh-rel-/.test(it.id) && it.fed !== true),
);
const fresh = [...(await postItems()), ...(await githubItems()), ...(await youtubeItems())];
await buildProjects();
const byId = new Map();
for (const it of prev) byId.set(it.id, it);
for (const it of fresh) byId.set(it.id, it); // fresh wins
let items = [...byId.values()].filter((it) => it.date && it.source);

// one card per project: keep only the newest release per repo, and make sure
// every kept github card has its repo-card image
const newestRel = new Map(); // repo → item
for (const it of items) {
  if (!it.id.startsWith('gh-rel-')) continue;
  const repo = (it.link ?? '').split('/').slice(3, 5).join('/');
  const cur = newestRel.get(repo);
  if (!cur || String(it.date) > String(cur.date)) newestRel.set(repo, it);
}
const keepRel = new Set([...newestRel.values()].map((it) => it.id));
items = items.filter((it) => !it.id.startsWith('gh-rel-') || keepRel.has(it.id));
for (const [repo, it] of newestRel) {
  if (keepRel.has(it.id) && !it.media?.length && repo) {
    it.media = [repoImage(repo)];
  }
}

items.sort((a, b) => String(b.date).localeCompare(String(a.date)));

// idempotent: identical items → leave the file untouched (no timestamp churn,
// so the workflow's commit step no-ops on quiet hours)
if (JSON.stringify(items) === JSON.stringify(prevRaw)) {
  console.log(`feed.json unchanged (${items.length} items)`);
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), items }, null, 1));
  console.log(`feed.json: ${items.length} items (${fresh.length} fresh, ${prev.length} carried)`);
}
