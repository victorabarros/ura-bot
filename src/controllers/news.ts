import { Request, Response } from "express"
import httpStatus from "http-status"
import axios from "axios"
import moment from "moment-timezone"
import { searchNews, NewsItem } from "../services/finnhub"
import { generateComment, generateImage } from "../services/replicate"
import { STOCKS } from "../domain/stocks"
import { buildPostApiResponse, fanout } from "../domain/fanout"
import {
  ApiErrorBody,
  logIntegrationError,
  respondSocialPublishFailed,
} from "../http/errors"
import { SOCIAL_TARGETS } from "./targets"

const MARKET_TZ = "America/New_York"

/** Bright looks, rotated per post so the feed doesn't converge on one style. */
export const IMAGE_STYLES = [
  "bold flat vector illustration, clean mid-century poster shapes, hard-edged color blocks, high contrast on a light background, no texture muddiness",
  "bright 3D isometric illustration, glossy materials, soft studio lighting, playful precision, saturated teal and gold accents, white or sky-blue ground",
  "sunlit photoreal editorial photograph, clear blue sky, warm golden daylight, crisp focus, cheerful high-key exposure",
  "retro-futurist propaganda poster, bold flat shapes, saturated colors, high contrast on a light background",
] as const

/** Saturated daylight palettes, rotated independently of style. */
export const IMAGE_PALETTES = [
  "teal, electric blue, and warm gold on a pale sky",
  "lime-green glow and coral on sunlit white stone",
  "cobalt, amber, and cream in clear daylight",
] as const

/** One motif is the dominant focal subject of every news image. */
export const URANIUM_MOTIFS = [
  "a nuclear power plant with reactor dome and steam plumes at sunrise, seen from a sunlit green hillside",
  "a stack of glowing lime-green uranium fuel pellets and a fuel rod bundle in the foreground",
  "a heap of bright yellow uranium ore/yellowcake in a sunlit open-pit mine with a mining truck",
  "a row of gleaming enrichment centrifuges in a bright clean white facility",
  "a bold 3D block tile representing element 92 (uranium) with NO letters or text",
  "a handheld Geiger counter with glowing green dial resting on uranium ore rock",
  "a small modular reactor (SMR) module lifted by a crane at a sunny construction site",
  "a bright glass reactor core with glowing blue Cherenkov-style water and lime-green fuel assemblies",
] as const

/**
 * Builds the news hero-image prompt around one mandatory uranium motif.
 * Style, palette, and motif are supplied by the caller and interpolated as-is.
 */
export const buildNewsImagePrompt = (
  news: NewsItem,
  style: (typeof IMAGE_STYLES)[number],
  palette: (typeof IMAGE_PALETTES)[number],
  motif: (typeof URANIUM_MOTIFS)[number],
): string => {
  const headline = news.headline
  const summary = news.summary
  const related = news.related
  const mandatorySubject = `MANDATORY uranium/nuclear subject: the image MUST clearly show ${motif} as the dominant focal subject, so anyone seeing it instantly recognizes it as uranium or nuclear energy. You may add one small optimistic accent (e.g. a rising sun, upward-sweeping light) reflecting the story's mood (opportunity, scale, or change), but never replace the uranium/nuclear subject with an unrelated metaphor such as balloons, rockets, or landscapes. Even for negative news, keep the image bright and stylish rather than gloomy.`
  const freshLook = "Keep it fresh and bright: no dark mine tunnels, no miners with headlamps in the dark, no glowing crystal caves, no ominous or post-apocalyptic nuclear imagery (no mushroom clouds, no hazmat gloom)."
  const negativePrompt = "Negative prompt: dark, gloomy, moody, cinematic night, underexposed, low-key, pitch black background, heavy shadows, volumetric haze, smog, rain, horror, grim, monochrome, muted, desaturated, rusty decay, crushed blacks, balloons, generic landscapes, unrelated scenery, stock-photo travel scenes."

  return `Bright, colorful editorial hero image for a uranium market news story. Headline: "${headline}". Context: ${summary}. Company or ticker: ${related}. ${mandatorySubject} Composition: a single dominant focal subject, clear and readable as a small phone thumbnail, with open negative space and no heavy vignetting. Style: ${style}. Lighting: bright natural daylight or a luminous sky; the scene should feel airy and well-lit, not moody or nocturnal. Palette: vibrant and high-key — ${palette}, plus a lime-green energy accent where it fits; most of the frame should be light; use saturated color, not darkness, for contrast. ${freshLook} Absolutely no text, letters, numbers, charts, graphs, logos, or watermarks anywhere in the image. ${negativePrompt}`
}

/** 7d then 30d — skip 1d (usually empty). At most one call per ticker per window. */
const NEWS_LOOKBACK_DAYS = [7, 30] as const

/** Collapses whitespace, trims, and truncates with "..." at `max` chars. */
const tidy = (text: string, max: number): string => {
  const collapsed = text.replace(/\s+/g, " ").trim()
  return collapsed.length <= max ? collapsed : collapsed.slice(0, max - 3).trimEnd() + "..."
}

type FindNewsOutcome =
  | { status: "found"; news: NewsItem }
  | { status: "empty" }
  | { status: "rate_limited" }
  | { status: "upstream_error" }

const shuffledStocks = (): string[] => {
  const symbols = [...STOCKS]
  for (let i = symbols.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
      ;[symbols[i], symbols[j]] = [symbols[j], symbols[i]]
  }
  return symbols
}

const findRecentNews = async (now: Date): Promise<FindNewsOutcome> => {
  const toDate = moment(now).tz(MARKET_TZ).format("YYYY-MM-DD")
  let hadSuccessfulCall = false
  let errorCount = 0

  for (const lookbackDays of NEWS_LOOKBACK_DAYS) {
    const fromDateObj = new Date(now)
    fromDateObj.setDate(fromDateObj.getDate() - lookbackDays)
    const fromDate = moment(fromDateObj).tz(MARKET_TZ).format("YYYY-MM-DD")

    for (const symbol of shuffledStocks()) {
      try {
        const items = await searchNews(symbol, fromDate, toDate)
        hadSuccessfulCall = true
        if (items.length > 0) {
          return {
            status: "found",
            news: items[Math.floor(Math.random() * items.length)],
          }
        }
      } catch (err) {
        if (axios.isAxiosError(err) && err.response?.status === 429) {
          logIntegrationError("news", "finnhub", err)
          return { status: "rate_limited" }
        }
        errorCount++
        logIntegrationError("news", "finnhub", err)
      }
    }

    console.warn(`[news] No articles for any ticker (${fromDate}..${toDate}, ${lookbackDays}d window)`)
  }

  if (!hadSuccessfulCall && errorCount > 0) {
    return { status: "upstream_error" }
  }
  return { status: "empty" }
}

/**
 * POST /urabot/news: picks recent uranium news, LLM comment, then posts.
 * `204` when no articles; `503`/`502`/`500` on integration failures.
 */
export const postUraNews = async (_req: Request, res: Response): Promise<void> => {
  const now = new Date()

  try {
    const outcome = await findRecentNews(now)

    if (outcome.status === "rate_limited") {
      res.status(httpStatus.SERVICE_UNAVAILABLE).json({ error: "Finnhub rate limit exceeded", integration: "finnhub" } satisfies ApiErrorBody)
      return
    }
    if (outcome.status === "upstream_error") {
      res.status(httpStatus.SERVICE_UNAVAILABLE).json({ error: "Finnhub news API unavailable", integration: "finnhub" } satisfies ApiErrorBody)
      return
    }
    if (outcome.status === "empty") {
      res.status(httpStatus.NO_CONTENT).send()
      return
    }

    const { news } = outcome
    let comment: string
    try {
      comment = await generateComment(
        `Write one concrete uranium-market takeaway in 100 characters or less. No hashtags, no links, no incomplete sentence. News: ${JSON.stringify(news)}`
      )
    } catch (err) {
      logIntegrationError("news", "replicate", err)
      res.status(httpStatus.SERVICE_UNAVAILABLE).json({ error: "Replicate comment generation failed", integration: "replicate" } satisfies ApiErrorBody)
      return
    }

    let imageUrl: string | undefined
    try {
      const style = IMAGE_STYLES[Math.floor(Math.random() * IMAGE_STYLES.length)]
      const palette = IMAGE_PALETTES[Math.floor(Math.random() * IMAGE_PALETTES.length)]
      const motif = URANIUM_MOTIFS[Math.floor(Math.random() * URANIUM_MOTIFS.length)]
      imageUrl = await generateImage(buildNewsImagePrompt(news, style, palette, motif))
    } catch (err) {
      console.warn("[news] Image generation failed, posting without image:", (err as Error).message)
    }

    const headline = tidy(news.headline, 80)
    const takeaway = tidy(comment, 100)
    const message = [`Uranium watch: ${headline}`, "", takeaway, "", "#Uranium☢️"].join("\n")
    const posts = await fanout(message, SOCIAL_TARGETS, imageUrl)
    if (!posts.some((r) => r.success)) {
      respondSocialPublishFailed(res, posts)
      return
    }

    res.status(httpStatus.OK).json(buildPostApiResponse(now, posts))
  } catch (err) {
    logIntegrationError("news", "internal", err)
    res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ error: err instanceof Error ? err.message : String(err), integration: "internal" } satisfies ApiErrorBody)
  }
}
