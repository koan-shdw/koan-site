# posts

Everything in the site's stream comes from this folder. One post = one file:
`posts/YYYY-MM-DD-slug.md`. Files starting with `_` and this README are
ignored. A push to `main` rebuilds and publishes the site in about a minute.
Deleting a file takes the post off the site on the next push.

## Publish flow: "post that to shit happens, don't worry"

At the end of a conversation, the posting Claude:

1. Assembles the file below (English, then the full Japanese).
2. Commits it to `posts/` on `main` of koan-shdw/koan-site.
3. Gives back the post's page: `https://shithappensdontworry.com/#/note/<slug>`
   (slug = file name without `.md`).

## File format

```markdown
---
title: on dither as honesty
title-ja: ディザという誠実さについて
date: 2026-08-02T22:10:00Z
source: claude
format: convo          # voice or chat transcripts
first: koan            # who speaks the first turn: koan or claude
tags: ansi, craft      # optional, comma separated
---

English body.

--- ja ---

日本語版.
```

## Transcripts (`format: convo`)

- The body is the conversation, both sides, verbatim. Only permitted edits:
  obvious voice-transcription fixes, and cutting the app's own leftovers
  ("Updated memory", "Read <site>" lines, the "Claude is AI" footer) and the
  closing request to publish.
- Blank lines separate turns. Turns strictly alternate speakers from `first`.
  No speaker labels: the alternation is the markup.
- Lines inside one turn are separated by single newlines (several
  paragraphs from the same speaker stay one turn).
- Source citations stay as markdown links, `[label](https://...)`; the site
  shows them as links.
- The `--- ja ---` section is required: a full, faithful Japanese translation
  with the same turns in the same order, made at post time without asking.

Full spec: `docs/convo-notes-spec.md`.
