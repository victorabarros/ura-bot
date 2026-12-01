# AGENTS.md

Guidance for AI coding agents working in this repository.

> **This project is being rewritten from scratch.** This document describes what
> UraBot *should be* — its purpose and behavioral contract — not the current
> implementation. Do not preserve quirks of the legacy code; treat this as the
> north-star for the new build.

## What UraBot is

UraBot is a bot that posts about the uranium market. On a schedule it:

1. Fetches uranium-related **stock quotes** and **news**.
2. Formats them into a human-readable message, optionally with an LLM-generated comment.
3. Broadcasts that message to social platforms (X, Nostr, and any future targets).

It is a small, single-purpose service. Keep it simple.

## Behavioral contract

These are the requirements the rewrite must satisfy. *How* they're met is open.

- **Triggered, not self-scheduling.** Posting is kicked off externally (e.g. a cron
  caller). The service exposes actions to "post stocks" and "post news"; it does not
  own its own timer.
- **Two post types:** a stock-quote roundup and a news post.
- **Resilient fan-out.** A message goes to every configured social target. One
  platform failing must not prevent the others from posting.
- **Pluggable targets.** Adding or removing a social platform should be a localized
  change — define a common posting interface and register implementations.
- **Time/context-aware messaging.** Message wording can vary by context (e.g. market
  hours, first post of the day, holidays, market timezone).
- **Configurable, fail-fast config.** Secrets come from the environment and are
  validated at startup; non-sensitive defaults live in code (`src/config.ts`).
- **Authenticated entry points.** Externally-triggered actions require authentication;
  health checks do not.
- **Observable health.** Expose a lightweight health/heartbeat signal for monitoring.

## Principles for the rewrite

- One integration per concern — no parallel "legacy + new" clients living side by side.
- Prefer real, simple persistence (or none) over dead stubs that pretend to cache.
- Fail-soft on outbound posting, fail-fast on misconfiguration.
- Keep the surface area small; this is a bot, not a platform.

## External dependencies (capabilities, not commitments)

The product needs, conceptually:

- A **market data** source for uranium-related stock quotes and news.
- An **LLM** to optionally generate commentary in the bot's voice.
- **Social platform** APIs to publish to (X, Nostr, …).

Specific providers and SDKs are an implementation choice for the rewrite.

## Build and run

```bash
# Install dependencies
npm install

# Type-check without emitting (Docker)
make typecheck

# Lint (Docker)
make lint

# Pre-commit runs `npm run validate` (typecheck + eslint) automatically

# Development server (hot-reload)
npm run dev            # or: make dev

# Production build
npm run build          # or: make build

# Run built output
npm run start          # or: make start
```

## Local commands

All main local commands (run, test, lint, terraform, etc.) must be exposed as Makefile targets that run inside Docker; never require installing tools on the host. When you add a new tool or workflow, add its Makefile target too.

Make targets are for the engineer machine. They run inside Docker so Terraform and the app toolchain are not installed on the host.

CI does not call Make. GitHub Actions run shell scripts on the Ubuntu runner. Terraform CI installs 1.17.2 with `setup-terraform` and calls `zarf/infra/scripts/` or `zarf/site/scripts/`. Do not point a workflow at a Make target, and do not have a Make target call a CI script, to collapse the two.

| Task | Target |
|---|---|
| Run the app | `make run` |
| Tests | `make test` |
| Lint | `make lint` |
| Typecheck | `make typecheck` |
| Static landing page | `make site` (nginx in Docker, http://localhost:8080, override with `SITE_PORT`) |
| Terraform fmt / validate / init / plan / apply | `make tf-fmt`, `make tf-validate`, `make tf-init`, `make tf-plan`, `make tf-apply` |
| Site Terraform fmt / validate / init / plan / apply | `make site-tf-fmt`, `make site-tf-validate`, `make site-tf-init`, `make site-tf-plan`, `make site-tf-apply` |

The husky pre-commit hook still runs `npm run validate` on the host. Prefer the Make targets above.

## Repository layout

Application code is `src/`. Operational files are `zarf/`:

| Path | What it is |
|---|---|
| `web/` | Static landing page (HTML, CSS, and JS). `make site` serves it. It is not a bot route. |
| `zarf/infra/` | Terraform for the cron-job.org schedules. State is in Cloudflare R2, not in git. CI for this directory is `zarf/infra/scripts/`, not Make. |
| `zarf/site/` | Terraform for the static site (public S3, CloudFront, ACM). DNS is manual in Squarespace. Separate state object in the same R2 bucket. CI is `zarf/site/scripts/`, not Make. |
| `zarf/bruno/` | Bruno requests for manual HTTP calls |
| `zarf/scripts/` | One-off scripts |

## Forbidden patterns

- Do **not** call Make from CI. Make is the development machine. CI uses shell scripts (`zarf/infra/scripts/` and `zarf/site/scripts/` for Terraform).
- Do **not** use `Promise.all` for fan-out — use `Promise.allSettled`.
- Do **not** silently default missing env vars to `""` or `undefined` — throw at startup.
- Do **not** add two clients for the same platform (e.g. both OAuth 1.0a and 2.0 for X).
- Do **not** add a route without a corresponding entry in `docs/API.md`.
- Do **not** add an env var for non-secret defaults (port, version, public API URLs, model slugs).
- Do **not** add a **secret** env var without `docs/CONFIGURATION.md` and `.env.example`.
- Do **not** hardcode a static holiday list — fetch from market-data API, fallback to config.
- Do **not** use exact-minute clock checks for post context — use a time window or explicit param.

## Key reference docs

| File | What it covers |
|---|---|
| `docs/API.md` | HTTP routes and auth contract |
| `docs/CONFIGURATION.md` | All environment variables |
| `docs/DOMAIN.md` | Stocks, schedule, message format, LLM persona |
| `docs/agents/ARCHITECTURE.md` | Layer responsibilities, ISocialService interface |
| `docs/agents/ANTI-PATTERNS.md` | Known gaps and open decisions |
| `docs/3rd-parties/` | Integration notes per external provider |

## App version

`package.json` `version` is the only app version. `src/config.ts` reads that field at startup (the file next to `src/` in development and next to `dist/` in the production image). `GET /heartbeat` and `GET /healthcheck` return it.

Every pull request bumps that field, using `MAJOR.MINOR.PATCH`:

| Change | Bump |
|---|---|
| Bug fix, prompt tweak, copy, or docs-only change | **patch** (`2.2.0` → `2.2.1`) |
| User-visible feature or other non-breaking behavior | **minor** (`2.2.0` → `2.3.0`) |
| Breaking HTTP API change | **major** (`2.2.0` → `3.0.0`) |

CI rejects a pull request whose `package.json` version is not greater than the base branch.

After the pull request merges, Railway usually finishes deploying in a few minutes. Confirm the new build without opening CI:

```bash
curl https://api.uraniumstockbot.com/heartbeat
```

`version` in the JSON should be the version just merged.

## Definition of Done

Before declaring any task complete:

- [ ] All affected `docs/` files updated in the same commit
- [ ] `.env.example` has a key (no value) for every new **secret** env var
- [ ] No new route without an entry in `docs/API.md`
- [ ] Fan-out uses `Promise.allSettled`
- [ ] Every required env var throws at startup if missing
- [ ] No two clients for the same social platform
- [ ] Bump the version in package.json (semver) in every PR
