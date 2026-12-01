const mockRun = jest.fn()
jest.mock("replicate", () => ({ __esModule: true, default: jest.fn().mockImplementation(() => ({ run: mockRun, models: { get: jest.fn() } })) }))
import { generateImage } from "../../src/services/replicate"

beforeEach(() => jest.resetAllMocks())

describe("generateImage", () => {
  it("sends only the inputs Nano Banana 2 accepts", async () => {
    mockRun.mockResolvedValue("https://replicate.delivery/out.jpg")

    await expect(generateImage("a bright sky")).resolves.toBe("https://replicate.delivery/out.jpg")

    expect(mockRun).toHaveBeenCalledTimes(1)
    expect(mockRun.mock.calls[0][0]).toBe("google/nano-banana-2")
    expect(mockRun.mock.calls[0][1].input).toEqual({
      prompt: "a bright sky",
      aspect_ratio: "16:9",
      output_format: "jpg",
    })
    expect(mockRun.mock.calls[0][1].input).not.toHaveProperty("temperature")
    expect(mockRun.mock.calls[0][1].input).not.toHaveProperty("system_prompt")
    expect(mockRun.mock.calls[0][1].input).not.toHaveProperty("negative_prompt")
    expect(mockRun.mock.calls[0][1].input).not.toHaveProperty("resolution")
  })

  it("reads the URL from an array output", async () => {
    mockRun.mockResolvedValue(["https://replicate.delivery/first.jpg", "https://replicate.delivery/second.jpg"])
    await expect(generateImage("palette")).resolves.toBe("https://replicate.delivery/first.jpg")
  })

  it("throws when the model returns no URL", async () => {
    mockRun.mockResolvedValue("")
    await expect(generateImage("palette")).rejects.toThrow("No image URL returned by image model")
  })
})
