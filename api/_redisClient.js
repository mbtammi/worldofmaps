// One Redis client for the three endpoints that keep daily counters.
//
// The provider decides the transport. Upstash's REST API is one fetch per command and
// needs no socket, which suits serverless. Vercel's Marketplace Redis gives only a
// rediss:// string, which needs a real connection. Both sit behind the same three methods
// so a handler never learns which one it got.
//
// Only hgetall/hset/hincrby exist because only those three are used. A new command has to
// be written twice, once per transport, which is the point: handlers cannot quietly start
// depending on something one transport does not implement.

import { createClient } from 'redis'
import { resolveRedisEnv, resolveRedisUrl } from './_redisEnv.js'

function restTransport({ url, token }) {
  const call = async (...path) => {
    const res = await fetch(`${url}/${path.map(encodeURIComponent).join('/')}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!res.ok) throw new Error(`Redis REST ${res.status} on ${path[0]}`)
    return res.json()
  }
  return {
    transport: 'rest',
    async hgetall(key) {
      // Upstash wraps the reply and answers HGETALL as a flat [field, value, ...] array.
      const { result } = await call('hgetall', key)
      const out = {}
      if (Array.isArray(result)) {
        for (let i = 0; i < result.length; i += 2) out[result[i]] = result[i + 1]
      }
      return out
    },
    async hset(key, field, value) {
      await call('hset', key, field, String(value))
    },
    async hincrby(key, field, by) {
      await call('hincrby', key, field, String(by))
    },
  }
}

// Reused across invocations that land on the same warm container. node-redis reconnects a
// dropped socket on its own; the cache is cleared only when the client is past saving, so
// a warm container cannot keep handing back one that will never connect again.
let connection = null

async function connect(url) {
  if (connection) {
    try {
      const existing = await connection
      if (existing.isOpen) return existing
    } catch {
      // fall through and build a fresh one
    }
    connection = null
  }
  // Give up rather than retry forever. node-redis's default strategy reconnects without
  // limit, which in a serverless function means a request hangs until the platform kills it
  // instead of falling through to the error path.
  const client = createClient({
    url,
    socket: { connectTimeout: 5000, reconnectStrategy: (retries) => (retries > 2 ? false : 100) },
  })
  // An 'error' with no listener takes down the process, so this has to exist even though
  // the reconnect it reports is handled inside node-redis.
  client.on('error', (err) => console.error('redis socket error', err.message))
  connection = client.connect()
  try {
    return await connection
  } catch (err) {
    connection = null
    throw err
  }
}

function socketTransport({ url }) {
  return {
    transport: 'tcp',
    async hgetall(key) {
      return (await connect(url)).hGetAll(key)
    },
    async hset(key, field, value) {
      await (await connect(url)).hSet(key, field, String(value))
    },
    async hincrby(key, field, by) {
      await (await connect(url)).hIncrBy(key, field, by)
    },
  }
}

/**
 * @returns {{transport: 'rest'|'tcp', hgetall: Function, hset: Function, hincrby: Function} | null}
 * null means no store is configured and the caller should use its in-memory fallback.
 */
export function getRedis(env = process.env) {
  const rest = resolveRedisEnv(env)
  if (rest) return restTransport(rest)
  const direct = resolveRedisUrl(env)
  if (direct) return socketTransport(direct)
  return null
}

export default getRedis
