// Resolves the Redis credentials, whichever way the store was provisioned.
//
// Two different shapes arrive, depending on the provider:
//   - A REST pair (URL + token). Signing up at upstash.com and pasting the values by hand
//     gives UPSTASH_REDIS_REST_*; the Vercel KV generation used KV_REST_API_*.
//   - A single rediss:// connection string, which is what Vercel's Marketplace Redis
//     injects as REDIS_URL. That provider exposes no REST endpoint and no token at all,
//     so there is nothing to paste into the pair above.
//
// Hardcoding one shape means the store can be correctly provisioned and the site still
// silently falls back to its in-memory stub. That is the exact failure this project has
// already been bitten by, which is why both shapes are accepted here rather than in a
// caller that one day forgets.

const REST_PAIRS = [
  ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'],
  ['KV_REST_API_URL', 'KV_REST_API_TOKEN'],
  ['REDIS_REST_URL', 'REDIS_REST_TOKEN'],
]

const URL_KEYS = ['REDIS_URL', 'KV_URL', 'REDIS_TLS_URL']

/** @returns {{url: string, token: string, source: string} | null} */
export function resolveRedisEnv(env = process.env) {
  for (const [urlKey, tokenKey] of REST_PAIRS) {
    const url = env[urlKey]
    const token = env[tokenKey]
    if (url && token) return { url, token, source: urlKey }
  }
  return null
}

/** @returns {{url: string, source: string} | null} */
export function resolveRedisUrl(env = process.env) {
  for (const key of URL_KEYS) {
    const url = env[key]
    if (url && /^rediss?:\/\//i.test(url)) return { url, source: key }
  }
  return null
}

export { REST_PAIRS as REDIS_ENV_PAIRS, URL_KEYS as REDIS_URL_KEYS }
export default resolveRedisEnv
