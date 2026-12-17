import { afterEach, describe, expect, it, vi } from 'vitest'
import { openB2, USER_AGENT } from '../src/b2.js'
import { ConfigError } from '../src/errors.js'

afterEach(() => vi.unstubAllGlobals())

describe('B2 client user agent', () => {
  it('sends b2ai-transformersjs-model-hosting on the first request and maps a bad key', async () => {
    const seen: string[] = []
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const headers = new Headers(input instanceof Request ? input.headers : init?.headers)
      seen.push(headers.get('User-Agent') ?? '')
      return Response.json({ status: 401, code: 'bad_auth_token', message: 'bad key' }, { status: 401 })
    })
    const err = await openB2({ applicationKeyId: 'id', applicationKey: 'secret-value', bucketName: 'b', region: 'test-region-001', publicUrlBase: undefined }).catch((e) => e)
    expect(err).toBeInstanceOf(ConfigError)
    expect(String(err.message)).not.toContain('secret-value')
    expect(seen.length).toBeGreaterThan(0)
    expect(seen[0]!.startsWith(USER_AGENT)).toBe(true)
  })
})
