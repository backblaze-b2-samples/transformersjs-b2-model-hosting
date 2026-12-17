import { USER_AGENT, mapB2Error, type B2Session } from './b2.js'
import { checkRevision, modelsRoot, remotePathTemplate, revisionPrefix } from './layout.js'
import { ConfigError } from './errors.js'

/**
 * Where Transformers.js reads model files from B2. `remoteHost` and `token` are secret-adjacent
 * (they name the bucket, the token is a bearer credential): never print them.
 */
export interface B2ModelSource {
  /** Value for `env.remoteHost`: `<download origin>/file/<bucket>/<prefix>models/` or the public base. */
  remoteHost: string
  /** Value for `env.remotePathTemplate`. */
  remotePathTemplate: string
  /** B2 download authorization token for one revision prefix; absent for a public bucket. */
  token: string | undefined
  /** When the token stops working (ISO time), if there is one. */
  expiresAt: string | undefined
}

/** Subset of Transformers.js `env` this sample changes. */
export interface TransformersEnv {
  remoteHost: string
  remotePathTemplate: string
  allowLocalModels: boolean
  allowRemoteModels: boolean
  useFSCache: boolean
  useBrowserCache: boolean
  cacheDir: string | null
  fetch: (input: string | URL, init?: any) => Promise<any>
}

/**
 * Where Transformers.js keeps downloaded files in Node. Transformers.js 4.3.2 hands ONNX
 * weights to onnxruntime-node only through its filesystem cache, so the cache stays on; pass a
 * new empty directory to prove every file comes from the remote host, or a long-lived one to
 * reuse downloads across runs.
 */
export interface CacheOptions {
  cacheDir?: string
}

/**
 * Builds the model source for one pinned revision. For a private bucket it asks B2 for a
 * download authorization scoped to that revision's prefix only, valid for `ttlSeconds`.
 */
export async function createModelSource(
  session: B2Session,
  options: { prefix: string; model: string; revision: string; publicUrlBase?: string | undefined; ttlSeconds?: number },
): Promise<B2ModelSource> {
  const root = modelsRoot(options.prefix)
  if (options.publicUrlBase) {
    return { remoteHost: `${options.publicUrlBase}/${root}`, remotePathTemplate: remotePathTemplate(options.revision), token: undefined, expiresAt: undefined }
  }
  const ttl = options.ttlSeconds ?? 3600
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > 604_800) {
    throw new ConfigError('The token lifetime must be between 1 and 604800 seconds.')
  }
  const scope = revisionPrefix(options.prefix, options.model, options.revision)
  let token: string
  try {
    token = (await session.bucket.getDownloadAuthorization(scope, ttl)).authorizationToken
  } catch (err) {
    throw mapB2Error(err, scope, 'create a download token (needs the shareFiles capability)')
  }
  return {
    remoteHost: `${session.downloadUrl}/file/${session.bucketName}/${root}`,
    remotePathTemplate: remotePathTemplate(options.revision),
    token,
    expiresAt: new Date(Date.now() + ttl * 1000).toISOString(),
  }
}

export interface AppliedSource {
  /** Paths (relative to `remoteHost`) Transformers.js requested from B2, with their HTTP status. */
  requests: Array<{ path: string; status: number }>
  /** Any request that went somewhere other than B2 (should stay empty). */
  otherHosts: string[]
  /** Puts back the env values that were there before. */
  restore(): void
}

function applySettings(
  env: TransformersEnv,
  settings: { remoteHost: string; remotePathTemplate: string; cacheDir: string | undefined },
  wrap: (base: TransformersEnv['fetch'], applied: AppliedSource) => TransformersEnv['fetch'],
): AppliedSource {
  const saved = {
    remoteHost: env.remoteHost,
    remotePathTemplate: env.remotePathTemplate,
    allowLocalModels: env.allowLocalModels,
    allowRemoteModels: env.allowRemoteModels,
    useFSCache: env.useFSCache,
    useBrowserCache: env.useBrowserCache,
    cacheDir: env.cacheDir,
    fetch: env.fetch,
  }
  const applied: AppliedSource = { requests: [], otherHosts: [], restore: () => Object.assign(env, saved) }
  env.remoteHost = settings.remoteHost
  env.remotePathTemplate = settings.remotePathTemplate
  env.allowLocalModels = false
  env.allowRemoteModels = true
  if (settings.cacheDir) {
    env.useFSCache = true
    env.cacheDir = settings.cacheDir
  }
  env.useBrowserCache = false
  env.fetch = wrap(saved.fetch, applied)
  return applied
}

/**
 * Points Transformers.js at B2 through its documented settings: `env.remoteHost`,
 * `env.remotePathTemplate` and `env.fetch`. The fetch wrapper adds this sample's user agent
 * and, for a private bucket, the download token as an `Authorization` header, only on
 * requests to `remoteHost`; any other host is recorded in `otherHosts`. Local model folders
 * are turned off.
 */
export function useB2Models(env: TransformersEnv, source: B2ModelSource, options: CacheOptions = {}): AppliedSource {
  const host = source.remoteHost.endsWith('/') ? source.remoteHost : `${source.remoteHost}/`
  return applySettings(env, { remoteHost: host, remotePathTemplate: source.remotePathTemplate, cacheDir: options.cacheDir }, (base, applied) =>
    async (input: string | URL, init: any = {}) => {
      const url = String(input)
      if (!url.startsWith(host)) {
        applied.otherHosts.push(new URL(url).host)
        return base(input, init)
      }
      const headers = new Headers(init.headers)
      headers.set('User-Agent', `${USER_AGENT} ${headers.get('User-Agent') ?? ''}`.trim())
      if (source.token) headers.set('Authorization', source.token)
      const res = await base(url, { ...init, headers })
      applied.requests.push({ path: url.slice(host.length), status: res.status })
      return res
    },
  )
}

/**
 * Settings that load the same pinned revision straight from the Hugging Face Hub, for
 * comparison. The hash is written into the path template for the reason in `remotePathTemplate`.
 */
export function useHubModels(env: TransformersEnv, revision: string, options: CacheOptions = {}): AppliedSource {
  const template = `{model}/resolve/${checkRevision(revision)}/`
  return applySettings(env, { remoteHost: 'https://huggingface.co/', remotePathTemplate: template, cacheDir: options.cacheDir }, (base, applied) =>
    async (input: string | URL, init: any = {}) => {
      const res = await base(input, init)
      const url = new URL(String(input))
      if (url.host === 'huggingface.co') applied.requests.push({ path: url.pathname, status: res.status })
      else applied.otherHosts.push(url.host)
      return res
    },
  )
}
