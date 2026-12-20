#!/usr/bin/env node
// The site's entire "backend": builds public/feed.json and public/projects.json
// (GitHub Pages + Actions, no server).
//
// Sources:
//   - posts/*.md in this repo → the stream. Only what is posted there shows
//     (user decision 2026-12-20: no Instagram, X, YouTube or release items)
//   - GitHub repos tagged koan-tool → the tools in development cards
//
// Runs on every push to main in .github/workflows/site.yml, and locally:
//   GITHUB_TOKEN=$(gh auth token) node scripts/build-feed.mjs

import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'feed.json');
const POSTS_DIR = join(ROOT, 'posts');
const USER = process.env.GITHUB_USER ?? 'koan-shdw';
const TOKEN = process.env.GITHUB_TOKEN ?? '';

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

// Card image for a repo: curated product shot when one exists in
// public/media/tools/, github's repo card only as the fallback.
function repoImage(fullName) {
  const short = fullName.split('/')[1] ?? fullName;
  const shot = join(ROOT, 'public', 'media', 'tools', `${short}.png`);
  return existsSync(shot)
    ? `media/tools/${short}.png`
    : `https://opengraph.githubassets.com/1/${fullName}`;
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

// ---- posts/ -----------------------------------------------------------------
// One post = one file, posts/YYYY-MM-DD-slug.md (posts/README.md).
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

function postItems() {
  if (!existsSync(POSTS_DIR)) {
    console.error('no posts/ folder — the stream is empty');
    return [];
  }
  const items = [];
  for (const name of readdirSync(POSTS_DIR).sort()) {
    if (!name.endsWith('.md') || name.startsWith('_') || name === 'README.md') continue;
    const item = parsePost(name, readFileSync(join(POSTS_DIR, name), 'utf8'));
    if (item) items.push(item);
    else console.error(`post ${name}: bad frontmatter — skipped`);
  }
  return items;
}

// ---- write -------------------------------------------------------------------
// The stream is exactly posts/: a deleted file leaves the feed on the next
// build. The no-change guard compares against the previous file so quiet
// builds leave it untouched (the workflow's commit step then no-ops).
const prevRaw = existsSync(OUT) ? (JSON.parse(readFileSync(OUT, 'utf8')).items ?? []) : [];
await buildProjects();
const items = postItems().filter((it) => it.date && it.source);

items.sort((a, b) => String(b.date).localeCompare(String(a.date)));

// idempotent: identical items → leave the file untouched (no timestamp churn,
// so the workflow's commit step no-ops on quiet hours)
if (JSON.stringify(items) === JSON.stringify(prevRaw)) {
  console.log(`feed.json unchanged (${items.length} items)`);
} else {
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, JSON.stringify({ generated: new Date().toISOString(), items }, null, 1));
  console.log(`feed.json: ${items.length} posts`);
}
