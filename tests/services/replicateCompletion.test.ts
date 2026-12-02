const mockRun = jest.fn()
jest.mock("replicate", () => ({ __esModule: true, default: jest.fn().mockImplementation(() => ({ run: mockRun, models: { get: jest.fn() } })) }))
import { generateCompletion } from "../../src/services/replicate"

beforeEach(() => jest.resetAllMocks())

describe("generateCompletion", () => {
  it("sends the caller prompts with no broadcast persona", async () => {
    mockRun.mockResolvedValue(["da", "rk"])

    await expect(generateCompletion("Return one word.", "{\"headline\":\"outage\"}", 0.1, 16)).resolves.toBe("dark")

    expect(mockRun).toHaveBeenCalledTimes(1)
    expect(mockRun.mock.calls[0][0]).toBe("meta/meta-llama-3-70b-instruct")
    expect(mockRun.mock.calls[0][1].input).toEqual({
      system_prompt: "Return one word.",
      prompt: "{\"headline\":\"outage\"}",
      temperature: 0.1,
      max_tokens: 16,
    })
    expect(mockRun.mock.calls[0][1].input.system_prompt).not.toContain("This post:")
    expect(mockRun.mock.calls[0][1].input.system_prompt).not.toContain("You write with authority")
  })

  it("returns an empty string when the model returns nothing", async () => {
    mockRun.mockResolvedValue(null)
    await expect(generateCompletion("label", "news", 0.1, 16)).resolves.toBe("")
  })
})
