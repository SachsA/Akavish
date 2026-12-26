# Akavish

[![CI](https://github.com/SachsA/Akavish/actions/workflows/ci.yml/badge.svg)](https://github.com/SachsA/Akavish/actions/workflows/ci.yml)

A gaming news site in English and French, live at **[akavish.gg](https://akavish.gg)**.
A solo project, [built with Claude](#built-with-claude): the website, the CMS
behind it, an AI scout that finds and drafts the news, a semantic search, two
MCP servers, and everything that keeps it running.

![News and leaks on the Akavish home page](docs/screenshots/home.jpg)

| Search by meaning | A game's page |
| --- | --- |
| ![Search results for "studios laying people off"](docs/screenshots/search.jpg) | ![The Grand Theft Auto VI page](docs/screenshots/game.jpg) |

## What's in it

- **The site**: articles, reviews and live event pages, a library of games with
  their release calendar, esport competitions, teams and players, reader
  accounts with a game backlog, public profiles, comments and push
  notifications. Every page exists in English and French.
- **An AI scout**: every 5 minutes it reads gaming news feeds, Claude Haiku
  groups and scores the stories, Claude Sonnet drafts the best ones. Each draft
  arrives on Discord with its sources and a cover: Publish, Edit or Reject.
  No article goes out without a human click. (During a live show, I publish the
  live page, then its updates follow on their own.)
- **A semantic search**: ask a question, make a typo, search in French for an
  article written in English.
- **A public MCP server**: Claude, ChatGPT or Cursor can search and read
  Akavish directly ([akavish.gg/mcp](https://akavish.gg/mcp), listed in the
  official MCP Registry).
- **A private MCP server**: my newsroom tools (stories, drafts, translations,
  audience), behind OAuth 2.1 and limited to one account.

## How it fits together

```mermaid
flowchart LR
  reader([Reader]) --> web
  agent([AI assistant]) -->|MCP, read-only| web
  owner([Owner]) -->|admin, private MCP| cms

  subgraph vercel [Vercel]
    web[Website · Next.js]
  end
  subgraph railway [Railway]
    cms[CMS · Payload<br/>jobs, scout, search]
  end

  web -->|REST, server side| cms
  cms -->|refreshes only the pages that changed| web
  web --> clerk[Clerk · reader accounts]
  cms --> db[(Postgres + pgvector · Neon)]
  cms --> r2[(Images · Cloudflare R2)]
  cms -->|triage, drafts, translations| claude[Claude API]
  cms -->|embeddings| voyage[Voyage AI]
  cms <-->|drafts to approve, alerts| discord[Discord]
  cms -->|published articles| socials[Facebook · Instagram · TikTok · Discord]
```

| | |
| --- | --- |
| **Web** | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4 |
| **CMS and jobs** | Payload 3, PostgreSQL with pgvector and pg_trgm |
| **AI** | Claude API (Haiku, Sonnet), Voyage AI embeddings, Model Context Protocol |
| **Mobile** | React Native and Expo (a reading app, parked for now) |
| **Tests and CI** | Vitest, Playwright, GitHub Actions |
| **Hosting** | Vercel, Railway, Neon, Cloudflare |
| **Monorepo** | Turborepo, pnpm workspaces |

## Some decisions worth reading

**The search was measured before it was chosen.** 32 queries, written the
way readers type them, each with the articles it should find, scored several
versions on the same index. The right article in the top 3:

| Version | Top 3 |
| --- | --- |
| The old search (SQL `ILIKE`) | 25 % |
| Keywords (Postgres full text and trigrams) | 72 % |
| Keywords and meaning, merged | 91 % |
| **Meaning only (vectors)** | **94 %** |

The merged version is the usual recommendation. Here it did worse than vectors
alone, so it was removed.
[The study](docs/semantic-search-study.md) (in French) ·
[code](apps/cms/src/search)

**The scout is kept on a leash.** Spending caps are in the code, not only in a
dashboard. Text from outside is handled as data, never as instructions. A
rumour never touches a game's page: only official news can change a release
date. [Code](apps/cms/src/scout)

**The private MCP server cannot publish or delete.** Access tokens are bound to
its address, only one account gets through, and every write is reported on
Discord. [Code](apps/cms/src/mcp)

**Failures that raise no error raise an alert.** A news source that dries up, a
job stuck in its queue, a deploy that never happened, AI spending that doubles:
the CMS checks every 5 minutes, tells me on Discord, and says when it's fixed.
[Code](apps/cms/src/monitoring)

**Two jobs once posted the same article twice.** Each network is now claimed
in a single SQL statement on a unique index before anything is sent, so only
one run can win. [Code](apps/cms/src/social)

**Analytics without cookies or third parties.** Page views, reads to the end
and searches land in the site's own Postgres. No IP is stored, nothing is tied
to an account, and raw events are deleted after 90 days.
[Code](apps/cms/src/analytics)

## Quality

CI runs on every push that touches code: lint, type-check, about 670 unit
tests, then a production build of the site and the CMS. On an empty Postgres it
then applies all the migrations from scratch, seeds the database, and runs 185
integration tests and 38 Playwright tests. Production is backed up every night.

## Built with Claude

Most of this code was written with Claude, and the commits say so
(`Co-Authored-By: Claude`). I decide what gets built and why, set the
constraints, choose between the options, try the result in production, and
answer for it.

What makes that work is in the repo too: [CLAUDE.md](CLAUDE.md), the standing
rules every change follows, the tests and CI that catch regressions, and
measurements like the search's, so that a choice rests on numbers rather than
on what sounds right.

## Run it

Needs Node 22, pnpm 10 and Docker.

```bash
pnpm install
cp apps/web/.env.example apps/web/.env
cp apps/cms/.env.example apps/cms/.env    # set PAYLOAD_SECRET
docker compose up -d                      # Postgres with pgvector, Meilisearch
(cd apps/cms && pnpm migrate)
pnpm seed                                 # an admin and sample articles

(cd apps/cms && pnpm devsafe)             # CMS on :3001
(cd apps/web && pnpm dev)                 # site on :3000, in another terminal
```

The website also needs a free [Clerk](https://clerk.com) key pair in
`apps/web/.env`. Everything else is optional and switches itself off when its
key is missing.

| Document | What it covers |
| --- | --- |
| [docs/development.md](docs/development.md) | Layout, setup, search, MCP servers, monitoring, analytics, CI |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Changing a field, a page or a test without breaking production |
| [apps/cms/README.md](apps/cms/README.md) | The CMS: scout, esport data, reader accounts, social posts |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Production, service by service |

## License

All rights reserved: the code is here to be read, not reused. See
[LICENSE](LICENSE).

Alexandre Sachs · [GitHub](https://github.com/SachsA) ·
[LinkedIn](https://www.linkedin.com/in/alexandre-sachs-557467155)
