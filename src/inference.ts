import { makeTempDir, removeTempDir } from './tempdirs.js'
import { env, pipeline } from '@huggingface/transformers'
import type { AppliedSource, TransformersEnv } from './transformers.js'
import { AccessDeniedError, B2Error, HubError, ModelHostingError, ModelLoadError, NotFoundError } from './errors.js'

export interface EmbedResult {
  /** One mean-pooled, L2-normalized sentence embedding per input text. */
  embeddings: number[][]
  /** sha256 of the embeddings' float32 bytes: equal digests mean bit-identical output. */
  digest: string
  requests: AppliedSource['requests']
  otherHosts: string[]
  loadMs: number
  inferMs: number
}

/** Transformers.js's global `env`, typed with the fields this sample sets. */
export const transformersEnv = env as unknown as TransformersEnv

/** Sentence-embedding pooling: `mean` (sentence-transformers models such as MiniLM) or `cls`. */
export const POOLING = ['mean', 'cls'] as const
export type Pooling = (typeof POOLING)[number]

/**
 * Turns a failure while Transformers.js loads or runs the model into one of this sample's errors,
 * using the HTTP statuses the `env.fetch` wrapper recorded. `where` says what the files came from;
 * `scope` is the B2 prefix the files were read from, named in an access-denied error.
 */
export function mapLoadError(err: unknown, applied: Pick<AppliedSource, 'requests' | 'otherHosts'>, where: 'B2' | 'the Hub', scope = '(model revision)'): ModelHostingError {
  if (err instanceof ModelHostingError) return err
  const failed = applied.requests.find((q) => q.status >= 400)
  if (failed) {
    const file = failed.path.replace(/^.*\/(resolve\/)?[0-9a-f]{40}\//, '')
    if (failed.status === 401 || failed.status === 403) {
      return where === 'B2'
        ? new AccessDeniedError(scope, `download ${file} (the download token may have expired; run again, or raise --token-ttl)`)
        : new NotFoundError(`The Hub refused ${file} (HTTP ${failed.status}): the model is gated, private or does not exist.`)
    }
    if (failed.status === 404) {
      return where === 'B2'
        ? new NotFoundError(`${file} is missing from this revision in B2. Run verify with the same --prefix to see what is missing, then upload to a new prefix.`)
        : new NotFoundError(`The Hub has no ${file} for this model and revision. Check --model and --revision.`)
    }
    return where === 'B2' ? new B2Error(`B2 returned HTTP ${failed.status} for ${file}. Try again.`) : new HubError(`The Hub returned HTTP ${failed.status} for ${file}. Try again later.`)
  }
  if (err instanceof TypeError && /fetch/i.test(err.message)) {
    return where === 'B2' ? new B2Error('Could not reach B2 to download the model. Check your network and try again.') : new HubError('Could not reach the Hugging Face Hub. Check your network and try again.')
  }
  const kind = err instanceof Error ? err.name : 'error'
  return new ModelLoadError(
    `Transformers.js could not run this model as a sentence-embedding (feature-extraction) model (${kind}). ` +
      'The sample supports sentence-embedding models with ONNX weights; see README Limits.',
  )
}

/**
 * Loads a feature-extraction pipeline for the pinned revision on CPU, from wherever `apply`
 * points Transformers.js (B2 or the Hub), and embeds `texts` with `pooling` and L2
 * normalization. Without `cacheDir`, downloads go to a new temporary cache that is deleted
 * afterwards, so every file is fetched again.
 */
export async function embed(
  texts: string[],
  options: {
    model: string
    revision: string
    dtype: string
    pooling?: Pooling
    cacheDir?: string
    where?: 'B2' | 'the Hub'
    /** B2 prefix of the revision, for error messages. */
    scope?: string
    apply: (e: TransformersEnv, cache: { cacheDir: string }) => AppliedSource
  },
): Promise<EmbedResult> {
  const cacheDir = options.cacheDir ?? (await makeTempDir('b2-model-hosting-cache-'))
  const applied = options.apply(transformersEnv, { cacheDir })
  try {
    const t0 = performance.now()
    let extractor
    try {
      extractor = await pipeline('feature-extraction', options.model, {
        revision: options.revision,
        dtype: options.dtype as never,
        device: 'cpu',
      })
    } catch (err) {
      throw mapLoadError(err, applied, options.where ?? 'B2', options.scope)
    }
    const t1 = performance.now()
    let output
    try {
      output = await extractor(texts, { pooling: options.pooling ?? 'mean', normalize: true })
    } catch (err) {
      throw mapLoadError(err, { requests: [], otherHosts: [] }, options.where ?? 'B2', options.scope)
    }
    const t2 = performance.now()
    const data = output.data as Float32Array
    const { createHash } = await import('node:crypto')
    const digest = createHash('sha256').update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)).digest('hex')
    await extractor.dispose()
    return {
      embeddings: output.tolist() as number[][],
      digest,
      requests: applied.requests,
      otherHosts: applied.otherHosts,
      loadMs: Math.round(t1 - t0),
      inferMs: Math.round(t2 - t1),
    }
  } finally {
    applied.restore()
    if (!options.cacheDir) await removeTempDir(cacheDir)
  }
}

/** Cosine similarity of two normalized embeddings (their dot product). */
export function cosine(a: number[], b: number[]): number {
  return a.reduce((s, x, i) => s + x * (b[i] ?? 0), 0)
}
