import { describe, expect, it } from 'vitest'
import { USER_AGENT } from '../src/b2.js'
import { useB2Models, useHubModels, type TransformersEnv } from '../src/transformers.js'

const REV = '751bff37182d3f1213fa05d7196b954e230abad9'
const HOST = 'https://f000.backblazeb2.com/file/bucket/root/models/'

function fakeEnv() {
  const seen: Array<{ url: string; headers: Headers }> = []
  const env: TransformersEnv = {
    remoteHost: 'https://huggingface.co/',
    remotePathTemplate: '{model}/resolve/{revision}/',
    allowLocalModels: true,
    allowRemoteModels: true,
    useFSCache: true,
    useBrowserCache: true,
    cacheDir: '/original',
    fetch: async (input, init) => {
      seen.push({ url: String(input), headers: new Headers(init?.headers) })
      return new Response('{}', { status: 200 })
    },
  }
  return { env, seen }
}

describe('useB2Models', () => {
  it('sets the documented settings and adds the user agent and token only for B2', async () => {
    const { env, seen } = fakeEnv()
    const applied = useB2Models(env, { remoteHost: HOST, remotePathTemplate: `{model}/${REV}/`, token: 'tok', expiresAt: undefined }, { cacheDir: '/tmp/x' })
    expect(env.remoteHost).toBe(HOST)
    expect(env.remotePathTemplate).toBe(`{model}/${REV}/`)
    expect(env.allowLocalModels).toBe(false)
    expect(env.cacheDir).toBe('/tmp/x')

    await env.fetch(`${HOST}owner/model/${REV}/config.json`, { headers: { 'User-Agent': 'transformers.js/4' } })
    await env.fetch('https://example.com/other.json')
    expect(seen[0]!.headers.get('User-Agent')).toBe(`${USER_AGENT} transformers.js/4`)
    expect(seen[0]!.headers.get('Authorization')).toBe('tok')
    expect(seen[1]!.headers.get('Authorization')).toBeNull()
    expect(applied.requests).toEqual([{ path: `owner/model/${REV}/config.json`, status: 200 }])
    expect(applied.otherHosts).toEqual(['example.com'])

    applied.restore()
    expect(env.remoteHost).toBe('https://huggingface.co/')
    expect(env.cacheDir).toBe('/original')
    expect(env.allowLocalModels).toBe(true)
  })

  it('sends no Authorization header for a public bucket', async () => {
    const { env, seen } = fakeEnv()
    useB2Models(env, { remoteHost: HOST, remotePathTemplate: `{model}/${REV}/`, token: undefined, expiresAt: undefined })
    await env.fetch(`${HOST}owner/model/${REV}/config.json`)
    expect(seen[0]!.headers.get('Authorization')).toBeNull()
    expect(seen[0]!.headers.get('User-Agent')).toBe(USER_AGENT)
  })
})

describe('useHubModels', () => {
  it('pins the revision in the Hub path template', () => {
    const { env } = fakeEnv()
    useHubModels(env, REV)
    expect(env.remotePathTemplate).toBe(`{model}/resolve/${REV}/`)
  })
})
