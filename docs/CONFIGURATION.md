# Configuration

**Secrets** come from environment variables. The service validates every required
secret at startup and throws immediately if one is missing.

**Non-secret defaults** (port, API base URLs, Replicate model slug) live in
`src/config.ts`. The app version is the `version` field in `package.json`,
which `src/config.ts` reads at startup. See `.cursor/rules/environment-secrets-only.mdc`.

---

## Server

| Variable | Required | Description |
|---|---|---|
| `API_KEY` | **Yes** | Static bearer token for inbound requests (see `docs/API.md`) |

| Setting | Where | Description |
|---|---|---|
| Listen port | `8082` in `src/config.ts` | HTTP listen port |
| App version | `package.json` `"version"` | Read at startup. Returned by `GET /heartbeat` and `GET /healthcheck`. Bump it in every pull request (see `AGENTS.md`). |

---

## Finnhub (market data)

| Variable | Required | Description |
|---|---|---|
| `FINNHUB_API_KEY` | **Yes** | API key from [finnhub.io](https://finnhub.io) |

| Setting (in code) | Value |
|---|---|
| `FINNHUB_BASE_URL` | `https://finnhub.io/api/v1/` |

See `docs/3rd-parties/finhub.md` for endpoint details.

---

## X / Twitter (social platform)

All four values are on the **"Keys and Tokens"** tab of your app in
[developer.x.com](https://developer.x.com).

| Variable | Required | Where to find it |
|---|---|---|
| `URA_BOT_X_CONSUMER_KEY` | **Yes** | "API Key" under "Consumer Keys" |
| `URA_BOT_X_CONSUMER_KEY_SECRET` | **Yes** | "API Key Secret" under "Consumer Keys" |
| `URA_BOT_X_ACCESS_TOKEN` | **Yes** | "Access Token" under "Authentication Tokens" |
| `URA_BOT_X_ACCESS_TOKEN_SECRET` | **Yes** | "Access Token Secret" under "Authentication Tokens" |

See `docs/3rd-parties/twitter-x-dot-com.md`.

---

## BitcoinMetrx X / Twitter (social platform)

Credentials for the `bitcoinmetrx` X account — used by `POST /bitcoinmetrx/price`.
All four values are on the **"Keys and Tokens"** tab of the app in
[developer.x.com](https://developer.x.com).

| Variable | Required | Where to find it |
|---|---|---|
| `BITCOINMETRX_X_CONSUMER_KEY` | **Yes** | "API Key" under "Consumer Keys" |
| `BITCOINMETRX_X_CONSUMER_KEY_SECRET` | **Yes** | "API Key Secret" under "Consumer Keys" |
| `BITCOINMETRX_X_ACCESS_TOKEN` | **Yes** | "Access Token" under "Authentication Tokens" |
| `BITCOINMETRX_X_ACCESS_TOKEN_SECRET` | **Yes** | "Access Token Secret" under "Authentication Tokens" |

See `docs/3rd-parties/twitter-x-dot-com.md`.

---

## Replicate AI (LLM)

| Variable | Required | Description |
|---|---|---|
| `REPLICATE_API_TOKEN` | **Yes** | API token from [replicate.com](https://replicate.com) |

| Setting (in code) | Value |
|---|---|
| `REPLICATE_MODEL` | `meta/meta-llama-3-70b-instruct` (change in `src/config.ts` to try e.g. `openai/gpt-4o-mini`) |

See `docs/3rd-parties/replicate-ai.md`.

---

## Terraform (cron-job.org schedules)

These are operator secrets for `make tf-*` on a laptop and for `zarf/infra/scripts/` in CI. The Node process does not read them and does not require them at startup.

| Variable | Required for Terraform | Description |
|---|---|---|
| `CRON_JOB_API_KEY` | **Yes** | cron-job.org API key (console → Settings). Also the GitHub Actions secret of the same name. |
| `API_KEY` | **Yes** | Reused as `TF_VAR_bot_api_key`, the `Authorization` header on scheduled calls. |
| `AWS_ACCESS_KEY_ID` | **Yes** | Cloudflare R2 access key. In GitHub Actions this is secret `R2_ACCESS_KEY_ID`. |
| `AWS_SECRET_ACCESS_KEY` | **Yes** | Cloudflare R2 secret key. In GitHub Actions this is secret `R2_SECRET_ACCESS_KEY`. |

Non-secret schedule defaults live in `zarf/infra/jobs.tf`. State is in R2, not in git. See `zarf/infra/README.md`.

---

## Terraform (static site)

These are operator secrets for `make site-tf-*` on a laptop and for `zarf/site/scripts/` in CI. The Node process does not read them and does not require them at startup. The scripts exit if a value is missing. They do not substitute an empty string.

| Variable | Required for site Terraform | GitHub Actions secret | Description |
|---|---|---|---|
| `SITE_AWS_ACCESS_KEY_ID` | **Yes** | `SITE_AWS_ACCESS_KEY_ID` | AWS access key for S3, CloudFront, and ACM. Not the R2 key. |
| `SITE_AWS_SECRET_ACCESS_KEY` | **Yes** | `SITE_AWS_SECRET_ACCESS_KEY` | AWS secret key paired with `SITE_AWS_ACCESS_KEY_ID`. |
| `R2_ACCESS_KEY_ID` | **Yes** | `R2_ACCESS_KEY_ID` | Same R2 key as the cron stack. State object `site/terraform.tfstate`. |
| `R2_SECRET_ACCESS_KEY` | **Yes** | `R2_SECRET_ACCESS_KEY` | Same R2 secret as the cron stack. |

`AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` still mean the R2 keys for the cron stack. Do not put the site AWS keys in those names. The domain, bucket name, and region are constants in `zarf/site/`. DNS for `uraniumstockbot.com` is edited in Squarespace, not by Terraform. See `zarf/site/README.md`.

---

## Production

Do not commit `.env` with real secrets. Use the host's secret manager in production.
