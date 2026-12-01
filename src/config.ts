import { readFileSync } from "fs"
import { join } from "path"

const env = (name: string): string => {
  const value = process.env[name]
  if (!value) throw new Error(`Missing required environment variable: ${name}`)
  return value
}

// package.json sits next to src/ in dev and next to dist/ in the production image.
const packageJsonPath = join(__dirname, "..", "package.json")
const packageJson = JSON.parse(readFileSync(packageJsonPath, "utf8")) as { version?: unknown }
if (typeof packageJson.version !== "string" || packageJson.version.length === 0) {
  throw new Error(`Missing "version" in ${packageJsonPath}`)
}

const config = {
  port: process.env.PORT || 8082,
  apiKey: env("API_KEY"),
  version: packageJson.version,

  finnhub: {
    apiKey: env("FINNHUB_API_KEY"),
  },

  x: {
    urabot: {
      consumerKey: env("URA_BOT_X_CONSUMER_KEY"),
      consumerSecret: env("URA_BOT_X_CONSUMER_KEY_SECRET"),
      accessToken: env("URA_BOT_X_ACCESS_TOKEN"),
      accessTokenSecret: env("URA_BOT_X_ACCESS_TOKEN_SECRET"),
    },
    bitcoinmetrx: {
      consumerKey: env("BITCOINMETRX_X_CONSUMER_KEY"),
      consumerSecret: env("BITCOINMETRX_X_CONSUMER_KEY_SECRET"),
      accessToken: env("BITCOINMETRX_X_ACCESS_TOKEN"),
      accessTokenSecret: env("BITCOINMETRX_X_ACCESS_TOKEN_SECRET"),
    },
  },

  replicate: {
    apiKey: env("REPLICATE_API_TOKEN"),
  },

} as const

export default config
