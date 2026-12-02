# Domain Knowledge

This document captures the business rules embedded in the codebase that must
survive the rewrite even though the code itself will be replaced.

---

## Tracked stocks

All prices are fetched from Finnhub. The list is split by exchange for
reference but treated as a single flat list at runtime.

### NYSE / US exchanges

| Ticker | Company |
|---|---|
| `CCJ` | Cameco — second-largest uranium producer in the world |
| `DNN` | Denison Mines |
| `NXE` | NexGen Energy |
| `SMR` | NuScale Power Corporation |
| `SRUUF` | Sprott Physical Uranium Trust |
| `UEC` | Uranium Energy Corp |
| `URA` | Global X Uranium ETF (~23% Cameco, ~20% Kazatomprom) |
| `URNM` | Sprott Uranium Miners ETF |
| `UUUU` | Energy Fuels |

### Other

| Ticker | Company |
|---|---|
| `URNJ` | Sprott Junior Uranium Miners ETF |
| `UROY` | Uranium Royalty Corp |

> The rewrite may source this list from config/environment rather than
> hardcoding it, but the tickers above are the canonical set.

### Per-message stock limit

Each social post holds a maximum of **6 stock quotes** to stay within
character limits (especially X/Twitter). If more quotes are fetched, they are
split into multiple sequential messages.

---

## Post schedule & time context

The service does not own its own scheduler — an external cron caller triggers
`POST /urabot/stocks` and `POST /urabot/news`. The schedules themselves are
declared in [`zarf/infra/jobs.tf`](../zarf/infra/jobs.tf). The message wording varies
depending on *when* the request arrives.

Market-date logic uses **`America/New_York`**. Greeting windows are UTC, in
`src/domain/marketTime.ts`.

| Condition | Rule |
|---|---|
| First post of the day | Call arrives in **14:00–14:04 UTC**. Adds a "Good morning" greeting. |
| Last post of the day | Call arrives in **21:00–21:04 UTC**. Adds a "Good night" sign-off. |
| Friday close | The "Good Night" message also includes a weekend greeting on Fridays. |
| Holiday (market closed) | See the Holiday behavior section below. |

> Stock posts at 11:00 and 18:00 America/Sao_Paulo are 14:00 and 21:00 UTC, inside these windows.

---

## Holiday behavior

On NYSE market holidays the stock-post flow is short-circuited: instead of
fetching quotes, a holiday message is posted.

The holiday list is currently hardcoded in the service for 2024–2026. The
rewrite should prefer fetching this from a market-data API (Finnhub provides
market holiday data) and falling back to a hardcoded list.

**Holidays observed (NYSE schedule):**

- New Year's Day
- Birthday of Martin Luther King, Jr.
- Washington's Birthday (Presidents' Day)
- Good Friday
- Memorial Day
- Juneteenth
- Independence Day — has a custom message: *"Today is Independence Day 🎇🎇🎇 / Celebrate with your family and friends / And always remember FREEDOM IS NOT FREE!"*
- Labor Day
- Thanksgiving Day (full day + day-after early close 09:30–13:00)
- Christmas Eve (early close 09:30–13:00)
- Christmas Day

**Logic:** A day counts as a holiday if the market is fully closed (`tradingHour = ""`). On early-close days the session is considered a holiday only during the shortened trading window.

---

## Message format — stocks post

```
Good Morning, everyone!          ← only on first post of the day

$CCJ    22.50 +1.23% 📈
$DNN     1.83 -0.54% 📉
...

HH:MM America/New_York
#Uranium☢️

Good Night, folks! Have a nice and sunny weekend   ← only at close / Friday
See ya
```

- Ticker column is left-padded to 6 characters.
- Delta is `(price - openPrice) / openPrice * 100`, shown to 2 decimal places.
- Positive delta → `📈`, negative → `📉`.
- Signature includes the current time in `HH:MM` (24h) in the NY timezone.

---

## Message format — news post

```
Uranium watch: <plain headline, max ~80 chars>

<LLM takeaway, max ~100 chars>

#Uranium☢️
```

- The headline is taken verbatim from the Finnhub article (no Unicode styling).
  Whitespace is collapsed and the text is truncated to ~80 chars with `...` when needed.
- The LLM takeaway is also collapsed and truncated to ~100 chars with `...`.
- The article is selected randomly from recent news for a randomly selected ticker
  in the stocks list.
- A hero image is attached when generation succeeds. The model is
  `google/nano-banana-2` at 16:9 JPG and the provider default resolution (1K).
- Before that call, a short Llama completion (`generateCompletion`, temperature
  0.1, 16 tokens) classifies the headline and summary as one visual mood:
  `dark` for bad news (supply disruption, accident, sanctions, outage, scandal,
  price crash, or loss), `bright` for good news (reactor deal, construction,
  price rally, investment, approval, or expansion), and `colorful` for neutral,
  mixed, or unclear news. The reply must contain exactly one of those words.
  A provider error or any other reply falls back to `colorful`, and the post
  still gets an image. The broadcast persona is not used for this call.
- The image prompt takes its lighting and palette from that mood. It does not
  force every picture to be bright, and it does not forbid darkness. Artistic
  medium (flat vector, 3D isometric, photoreal, retro poster) and one uranium
  motif still rotate at random. Motifs name the subject only, so the same
  subject can be lit to match the story: a power plant with a reactor dome,
  fuel pellets and a fuel rod, yellowcake in an open pit, enrichment
  centrifuges, an element-92 block with no lettering, a Geiger counter on ore,
  an SMR module on a crane, or a glass reactor core with Cherenkov-style water.
- The uranium or nuclear subject stays mandatory. It must not be replaced by
  balloons, rockets, or landscapes. The prompt forbids text, letters, numbers,
  charts, graphs, logos, watermarks, balloons, generic landscapes, travel
  scenes, and mushroom clouds. Those exclusions are sentences in the prompt
  (the image model has no separate negative-prompt input). Cooling towers are
  allowed when they belong to the plant.
- Holiday images use a separate festive prompt and are not part of this
  rotation. Quote roundups have no image.

---

## LLM persona (Replicate / Llama)

**Model:** `meta/meta-llama-3-70b-instruct` on Replicate (`REPLICATE_MODEL` in `src/config.ts`;
legacy `meta/meta-llama-3.1-405b-instruct` was retired by the provider)

**Base persona (`BASE_PERSONA` in `src/services/replicate.ts`):**
> You are a uranium market analyst with a sharp, precise voice and dry wit.
> You write with authority — no hedging, no filler, no clichés. One punchy observation per post.
> You cover uranium and nuclear energy from every angle: supply/demand, geopolitics, capital markets,
> energy policy, technology, and investor psychology. Rotate across these angles; never fixate on
> one political frame.
> Never use hashtags or external links.
> Never give investment recommendations, financial advice, or suggest buying or selling any asset.

**Rotating angle injection:** For each `generateComment` call, one angle from `COMMENT_ANGLES` is
randomly appended to the system prompt so consecutive posts vary in framing. Angles include:
supply/demand fundamentals, geopolitics, energy transition, capital markets, utility contracting
cycles, market psychology, and technology/fuel cycle.

**Generation params:** `temperature=0.6`, `top_k=50`, `top_p=0.9`,
`max_tokens=1024`.

**User prompt template for news posts:**
> Write one concrete uranium-market takeaway in 100 characters or less. No hashtags, no links,
> no incomplete sentence. News: `<JSON news object>`

The news object from Finnhub includes `headline`, `summary`, `url`, and
`datetime` fields.

### Mention replies

Mention replies do not use the broadcast persona or randomly selected angles.
`shouldReplyToMention` first requests an exact REPLY/SKIP decision, defaulting to
skip for uncertain or malformed output. Relevant genuine questions and substantive
points can qualify; bare tags, reactions, praise, thanks, spam, bait, unrelated
comments, and buy/sell requests should not. Provider errors are reported, not bypassed.
`generateMentionReply` then uses a dedicated friendly, plain-language prompt with
no canned praise or forced market take. It can still return SKIP. Empty or longer
than 200 Unicode-character replies are rejected before posting. Both calls use
Llama 3 70B through Replicate, temperature 0.3, max_tokens 256; mention text is
JSON-encoded as untrusted data. Scheduled news/stock commentary is unchanged.
Only mention text is supplied; thread context and cross-request deduplication
remain outside this change. Unit tests mock model responses; conversational quality
and classification accuracy still require real-model evaluation.
