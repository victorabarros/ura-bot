import { readFileSync } from "fs"
import { join } from "path"
import { Request, Response } from "express"
import { heartbeat } from "../../src/controllers/heartbeat"

const appVersion = (
  JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as { version: string }
).version

function makeMockRes() {
  const json = jest.fn().mockReturnThis()
  const status = jest.fn().mockReturnValue({ json })
  return { res: { status, json } as unknown as Response, status, json }
}

const req = {} as Request

describe("heartbeat", () => {
  it("responds 200 with success and the package.json version", async () => {
    const { res, status, json } = makeMockRes()
    await heartbeat(req, res)
    expect(status).toHaveBeenCalledWith(200)
    expect(json).toHaveBeenCalledWith({ success: true, version: appVersion })
  })
})
