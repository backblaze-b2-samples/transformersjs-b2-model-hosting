import { describe, expect, it } from 'vitest'
import { embed, mapLoadError } from '../src/inference.js'
import { AccessDeniedError, B2Error, HubError, ModelLoadError, NotFoundError } from '../src/errors.js'
import type { AppliedSource, TransformersEnv } from '../src/transformers.js'

const REV = '751bff37182d3f1213fa05d7196b954e230abad9'
const HOST = 'https://b2.invalid/file/bucket/root/models/'

/** Points Transformers.js at a fake host that answers every request with `status`. */
function failingSource(status: number) {
  return (env: TransformersEnv, cache: { cacheDir: string }): AppliedSource => {
    const saved = { ...env }
    const applied: AppliedSource = { requests: [], otherHosts: [], restore: () => Object.assign(env, saved) }
    env.remoteHost = HOST
    env.remotePathTemplate = `{model}/${REV}/`
    env.allowLocalModels = false
    env.useFSCache = true
    env.cacheDir = cache.cacheDir
    env.fetch = async (input: string | URL) => {
      applied.requests.push({ path: String(input).slice(HOST.length), status })
      return new Response('{}', { status })
    }
    return applied
  }
}

describe('embed load errors', () => {
  it('reports a file missing from B2 as not found, naming it and pointing to verify', async () => {
    const err = await embed(['x'], { model: 'Xenova/all-MiniLM-L6-v2', revision: REV, dtype: 'q8', where: 'B2', apply: failingSource(404) }).catch((e) => e)
    expect(err).toBeInstanceOf(NotFoundError)
    expect(err.exitCode).toBe(4)
    expect(err.message).toContain('config.json')
    expect(err.message).toContain('verify')
  })

  it('reports a refused or expired token as access denied', async () => {
    const scope = 'runs/a/models/Xenova/all-MiniLM-L6-v2/' + REV + '/'
    const err = await embed(['x'], { model: 'Xenova/all-MiniLM-L6-v2', revision: REV, dtype: 'q8', where: 'B2', scope, apply: failingSource(401) }).catch((e) => e)
    expect(err).toBeInstanceOf(AccessDeniedError)
    expect(err.exitCode).toBe(3)
    expect(err.message).toContain(scope)
  })

  it('reports a B2 server error as a B2 failure, not a missing file', async () => {
    const err = await embed(['x'], { model: 'Xenova/all-MiniLM-L6-v2', revision: REV, dtype: 'q8', where: 'B2', apply: failingSource(503) }).catch((e) => e)
    expect(err).toBeInstanceOf(B2Error)
    expect(err.exitCode).toBe(7)
    expect(err.message).toContain('503')
  })

  it('reports an unknown Hub model as not found', async () => {
    const err = await embed(['x'], { model: 'nobody/missing', revision: REV, dtype: 'q8', where: 'the Hub', apply: failingSource(404) }).catch((e) => e)
    expect(err).toBeInstanceOf(NotFoundError)
  })
})

describe('mapLoadError', () => {
  it('turns a model that is not a sentence embedder into a model error, not an unexpected failure', () => {
    const err = mapLoadError(new TypeError("Cannot read properties of undefined (reading 'dims')"), { requests: [{ path: 'a/b/c', status: 200 }], otherHosts: [] }, 'the Hub')
    expect(err).toBeInstanceOf(ModelLoadError)
    expect(err.exitCode).toBe(8)
    expect(err.message).toContain('sentence-embedding')
  })

  it('reports an unreachable B2 as a B2 failure', () => {
    const err = mapLoadError(new TypeError('fetch failed'), { requests: [], otherHosts: [] }, 'B2')
    expect(err).toBeInstanceOf(B2Error)
    expect(err.exitCode).toBe(7)
  })

  it('separates a Hub outage from a missing model', () => {
    expect(mapLoadError(new Error('x'), { requests: [{ path: 'm/resolve/r/config.json', status: 503 }], otherHosts: [] }, 'the Hub')).toBeInstanceOf(HubError)
  })
})
