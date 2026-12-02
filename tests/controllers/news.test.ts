import { Request, Response } from "express"
import {
  postUraNews,
  IMAGE_STYLES,
  IMAGE_PALETTES,
  URANIUM_MOTIFS,
  buildNewsImagePrompt,
} from "../../src/controllers/news"

jest.mock("../../src/services/finnhub", () => ({
  searchNews: jest.fn(),
  getMarketHolidays: jest.fn(),
  checkFinnhubHealth: jest.fn(),
}))
jest.mock("../../src/services/replicate", () => ({
  generateComment: jest.fn(),
  generateImage: jest.fn(),
  checkReplicateHealth: jest.fn(),
}))
jest.mock("../../src/domain/fanout", () => ({
  fanout: jest.fn(),
  buildPostApiResponse: jest.fn(),
  fanoutAll: jest.fn(),
}))
jest.mock("../../src/controllers/targets", () => ({
  SOCIAL_TARGETS: [],
}))

import { searchNews } from "../../src/services/finnhub"
import { generateComment, generateImage } from "../../src/services/replicate"
import { fanout, buildPostApiResponse } from "../../src/domain/fanout"
import { NewsItem } from "../../src/services/finnhub"

const mockSearchNews = searchNews as jest.MockedFunction<typeof searchNews>
const mockGenerateComment = generateComment as jest.MockedFunction<typeof generateComment>
const mockGenerateImage = generateImage as jest.MockedFunction<typeof generateImage>
const mockFanout = fanout as jest.MockedFunction<typeof fanout>
const mockBuildPostApiResponse = buildPostApiResponse as jest.MockedFunction<typeof buildPostApiResponse>

const makeMockRes = () => {
  const json = jest.fn().mockReturnThis()
  const send = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json, send })
  return { res: { status, json, send } as unknown as Response, status, json, send }
}

const makeNewsItem = (): NewsItem => ({
  id: 1,
  headline: "Uranium Demand Rises",
  summary: "Market summary here",
  url: "https://news.example.com/uranium",
  source: "Reuters",
  category: "company",
  related: "CCJ",
  image: "",
  datetime: Date.now(),
})

const req = {} as Request

beforeEach(() => {
  jest.clearAllMocks()
  mockFanout.mockResolvedValue([{ platform: "X", success: true, id: "tweet-1" }])
  mockBuildPostApiResponse.mockReturnValue({ created_at: new Date(), tweet_id: "tweet-1" })
})

const DARK_STYLE_TERMS = [
  "moody",
  "volumetric haze",
  "dark sci-fi",
  "lone human",
  "silhouette",
  "cinematic",
  "nocturnal",
  "underexposed",
  "low-key",
  "pitch black",
  "gloomy",
  "horror",
  "grim",
  "monochrome",
  "desaturated",
  "rusty",
  "crushed black",
  "smog",
  "muted",
]

const URANIUM_SUBJECT_KEYWORDS = [
  "uranium",
  "nuclear",
  "reactor",
  "fuel",
  "centrifuge",
  "Geiger",
  "SMR",
]

describe("news image styles and palettes", () => {
  it("lists only bright styles", () => {
    expect(IMAGE_STYLES).toHaveLength(4)
    const joined = IMAGE_STYLES.join("\n").toLowerCase()
    for (const term of DARK_STYLE_TERMS) {
      expect(joined).not.toContain(term)
    }
    expect(joined).toContain("bold flat vector illustration")
    expect(joined).toContain("bright 3d isometric illustration")
    expect(joined).toContain("sunlit photoreal editorial photograph")
    expect(joined).toContain("light background")
    expect(joined).toContain("saturated colors")
  })

  it("lists saturated daylight palettes", () => {
    expect([...IMAGE_PALETTES]).toEqual([
      "teal, electric blue, and warm gold on a pale sky",
      "lime-green glow and coral on sunlit white stone",
      "cobalt, amber, and cream in clear daylight",
    ])
  })
})

describe("buildNewsImagePrompt", () => {
  it("puts the chosen motif in the mandatory uranium subject clause", () => {
    const news = makeNewsItem()
    const style = IMAGE_STYLES[0]
    const palette = IMAGE_PALETTES[1]
    const motif = URANIUM_MOTIFS[0]
    const prompt = buildNewsImagePrompt(news, style, palette, motif)

    expect(prompt).toContain(motif)
    expect(prompt).toContain("MANDATORY uranium/nuclear subject")
    expect(prompt).toContain(`the image MUST clearly show ${motif} as the dominant focal subject`)
    expect(prompt).toContain(`Headline: "${news.headline}"`)
    expect(prompt).toContain(`Style: ${style}.`)
    expect(prompt).toContain(palette)
    expect(prompt).toContain("Lighting: bright natural daylight or a luminous sky")
    expect(prompt).toContain("Absolutely no text, letters, numbers, charts, graphs, logos, or watermarks anywhere in the image.")
    expect(prompt).toContain("Even for negative news, keep the image bright and stylish rather than gloomy.")
    expect(prompt).toContain("Keep it fresh and bright: no dark mine tunnels, no miners with headlamps in the dark, no glowing crystal caves, no ominous or post-apocalyptic nuclear imagery (no mushroom clouds, no hazmat gloom).")
    expect(prompt).toContain("balloons, generic landscapes, unrelated scenery, stock-photo travel scenes.")
    expect(prompt).not.toContain("not a literal mine or reactor")
    expect(prompt).not.toContain("cooling towers")
  })

  it("names a uranium or nuclear subject in every motif", () => {
    expect(URANIUM_MOTIFS).toHaveLength(8)
    for (const motif of URANIUM_MOTIFS) {
      const namesSubject = URANIUM_SUBJECT_KEYWORDS.some((keyword) => motif.includes(keyword))
      expect(namesSubject).toBe(true)
    }
  })
})

describe("postUraNews", () => {
  it("returns 200 when news is found, comment generated, and post succeeds", async () => {
    mockSearchNews.mockResolvedValue([makeNewsItem()])
    mockGenerateComment.mockResolvedValue("Great uranium news!")

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    expect(mockGenerateComment).toHaveBeenCalled()
    expect(mockFanout).toHaveBeenCalled()
    expect(status).toHaveBeenCalledWith(200)
  })

  it("returns 503 when Finnhub is rate-limited", async () => {
    const rateLimitErr = Object.assign(new Error("429"), { isAxiosError: true, response: { status: 429 } })
    mockSearchNews.mockRejectedValue(rateLimitErr)

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    expect(status).toHaveBeenCalledWith(503)
  })

  it("returns 204 when no news articles are found across all tickers and windows", async () => {
    mockSearchNews.mockResolvedValue([])

    const { res, status, send } = makeMockRes()
    await postUraNews(req, res)

    expect(status).toHaveBeenCalledWith(204)
    expect(send).toHaveBeenCalled()
  })

  it("returns 503 when all Finnhub calls error (no successful call)", async () => {
    mockSearchNews.mockRejectedValue(new Error("network error"))

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    expect(status).toHaveBeenCalledWith(503)
  })

  it("returns 503 when Replicate comment generation fails", async () => {
    mockSearchNews.mockResolvedValue([makeNewsItem()])
    mockGenerateComment.mockRejectedValue(new Error("model unavailable"))

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    expect(status).toHaveBeenCalledWith(503)
  })

  it("returns 502 when all social targets fail to post", async () => {
    mockSearchNews.mockResolvedValue([makeNewsItem()])
    mockGenerateComment.mockResolvedValue("comment")
    mockFanout.mockResolvedValue([{ platform: "X", success: false, error: "auth failed" }])

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    expect(status).toHaveBeenCalledWith(502)
  })

  it("always generates an image and passes it to fanout", async () => {
    const news = makeNewsItem()
    mockSearchNews.mockResolvedValue([news])
    mockGenerateComment.mockResolvedValue("comment")
    mockGenerateImage.mockResolvedValue("https://replicate.delivery/news.jpg")

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    const prompt = mockGenerateImage.mock.calls[0][0]
    expect(prompt).toContain(`Headline: "${news.headline}"`)
    expect(prompt).toContain(`Context: ${news.summary}`)
    expect(prompt).toContain(`Company or ticker: ${news.related}`)
    expect(prompt).not.toContain("${")
    expect(prompt).toContain("Bright, colorful editorial hero image")
    expect(prompt).toContain("Even for negative news, keep the image bright and stylish rather than gloomy")
    expect(prompt).toContain("Lighting: bright natural daylight or a luminous sky")
    expect(prompt).toContain("open negative space and no heavy vignetting")
    expect(prompt).toContain("Palette: vibrant and high-key — ")
    expect(prompt).toContain("Absolutely no text, letters, numbers, charts, graphs, logos, or watermarks anywhere in the image.")
    expect(prompt).toContain("Negative prompt: dark, gloomy, moody, cinematic night, underexposed, low-key, pitch black background, heavy shadows, volumetric haze, smog, rain, horror, grim, monochrome, muted, desaturated, rusty decay, crushed blacks, balloons, generic landscapes, unrelated scenery, stock-photo travel scenes.")
    expect(prompt).toContain("MANDATORY uranium/nuclear subject")
    expect(prompt).not.toContain("not a literal mine or reactor")
    expect(prompt).not.toContain("cooling towers")
    expect(prompt).not.toContain("restrained palette")
    expect(prompt).not.toContain("strong silhouette")

    const style = IMAGE_STYLES.find((entry) => prompt.includes(`Style: ${entry}.`))
    const palette = IMAGE_PALETTES.find((entry) => prompt.includes(entry))
    const motif = URANIUM_MOTIFS.find((entry) => prompt.includes(entry))
    expect(style).toBeDefined()
    expect(palette).toBeDefined()
    expect(motif).toBeDefined()

    const [, , imageUrlArg] = mockFanout.mock.calls[0]
    expect(imageUrlArg).toBe("https://replicate.delivery/news.jpg")
    expect(status).toHaveBeenCalledWith(200)
  })

  it("still posts without image when image generation fails", async () => {
    mockSearchNews.mockResolvedValue([makeNewsItem()])
    mockGenerateComment.mockResolvedValue("comment")
    mockGenerateImage.mockRejectedValue(new Error("model timeout"))

    const { res, status } = makeMockRes()
    await postUraNews(req, res)

    const [, , imageUrlArg] = mockFanout.mock.calls[0]
    expect(imageUrlArg).toBeUndefined()
    expect(status).toHaveBeenCalledWith(200)
  })
})
