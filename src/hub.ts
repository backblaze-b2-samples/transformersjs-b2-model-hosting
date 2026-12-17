import { createHash } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { once } from 'node:events'
import { checkModelId, checkRepoPath, isCommitHash } from './layout.js'
import { ChecksumError, ConfigError, HubError, NotFoundError } from './errors.js'
import type { Reporter } from './progress.js'

export const HUB = 'https://huggingface.co'

/** Transformers.js dtype → ONNX file suffix (from its DEFAULT_DTYPE_SUFFIX_MAPPING). */
export const DTYPE_SUFFIX: Readonly<Record<string, string>> = {
  fp32: '',
  fp16: '_fp16',
  q8: '_quantized',
  int8: '_int8',
  uint8: '_uint8',
  q4: '_q4',
  q4f16: '_q4f16',
  bnb4: '_bnb4',
}

export interface HubFile {
  path: string
  size: number
  /** sha256 of the content for LFS files, as the Hub records it. */
  lfsSha256: string | undefined
  /** Git blob id (sha1 of `blob <size>\0<content>`) for files stored in git. */
  gitOid: string
}

export interface HubRevision {
  model: string
  revision: string
  license: string
  files: HubFile[]
}

type FetchLike = typeof fetch

async function getJson(url: string, what: string, fetchImpl: FetchLike): Promise<unknown> {
  let res: Response
  try {
    res = await fetchImpl(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(60_000) })
  } catch {
    throw new HubError(`Could not reach the Hugging Face Hub to ${what}. Check your network and try again.`)
  }
  if (res.status === 401 || res.status === 403 || res.status === 404) {
    throw new NotFoundError(`The Hub has no public ${what.replace(/^read /, '')}. Check the model id and revision; gated and private models are not supported.`)
  }
  if (!res.ok) throw new HubError(`The Hub returned HTTP ${res.status} when asked to ${what}. Try again later.`)
  return res.json()
}

/** Resolves a branch, tag or hash to the commit hash and reads the license. */
export async function resolveRevision(model: string, revision: string, fetchImpl: FetchLike = fetch): Promise<{ revision: string; license: string }> {
  checkModelId(model)
  if (!/^[A-Za-z0-9._/-]{1,200}$/.test(revision) || revision.includes('..')) {
    throw new ConfigError(`Revision "${revision}" is not a valid branch, tag or commit hash.`)
  }
  const info = (await getJson(
    `${HUB}/api/models/${model}/revision/${encodeURIComponent(revision)}`,
    `read model ${model} at revision ${revision}`,
    fetchImpl,
  )) as { sha?: unknown; cardData?: { license?: unknown } }
  if (typeof info.sha !== 'string' || !isCommitHash(info.sha)) {
    throw new HubError('The Hub did not return a commit hash for this revision.')
  }
  const raw = info.cardData?.license
  const license = typeof raw === 'string' && /^[\x20-\x7e]{1,100}$/.test(raw) ? raw : 'unknown'
  return { revision: info.sha, license }
}

/** Lists every file of a pinned revision with its size and recorded hash. */
export async function listRevisionFiles(model: string, revision: string, fetchImpl: FetchLike = fetch): Promise<HubFile[]> {
  const entries = (await getJson(
    `${HUB}/api/models/${model}/tree/${revision}?recursive=true&expand=false`,
    `read the file list of ${model}`,
    fetchImpl,
  )) as Array<{ type?: string; path?: string; size?: number; oid?: string; lfs?: { oid?: string } }>
  if (!Array.isArray(entries)) throw new HubError('The Hub returned an unexpected file list.')
  return entries
    .filter((e) => e.type === 'file' && typeof e.path === 'string')
    .map((e) => ({
      path: checkRepoPath(e.path as string),
      size: Number(e.size ?? 0),
      lfsSha256: e.lfs?.oid,
      gitOid: String(e.oid ?? ''),
    }))
}

/**
 * The files Transformers.js needs for one dtype: the root configuration and tokenizer files
 * (no dotfiles) plus `onnx/model<suffix>.onnx` and any external-data shards next to it.
 */
export function selectFiles(files: HubFile[], dtype: string): HubFile[] {
  const suffix = DTYPE_SUFFIX[dtype]
  if (suffix === undefined) {
    throw new ConfigError(`Unknown dtype "${dtype}". Use one of: ${Object.keys(DTYPE_SUFFIX).join(', ')}.`)
  }
  const onnx = `onnx/model${suffix}.onnx`
  const root = files.filter((f) => !f.path.includes('/') && !f.path.startsWith('.'))
  const weights = files.filter((f) => f.path === onnx || f.path.startsWith(`${onnx}_data`))
  if (!weights.some((f) => f.path === onnx)) {
    const available = Object.entries(DTYPE_SUFFIX)
      .filter(([, s]) => files.some((f) => f.path === `onnx/model${s}.onnx`))
      .map(([d]) => d)
    throw new NotFoundError(
      `This revision has no ${onnx}. ${available.length ? `Dtypes it has: ${available.join(', ')}.` : 'It has no Transformers.js ONNX weights under onnx/.'}`,
    )
  }
  if (!root.some((f) => f.path === 'config.json')) {
    throw new NotFoundError('This revision has no config.json, so Transformers.js cannot load it.')
  }
  return [...root, ...weights]
}

/**
 * Downloads one file of the pinned revision to `dest`, verifying it against the hash the Hub
 * records (sha256 for LFS files, the git blob id otherwise). Returns the content's sha256.
 */
export async function downloadHubFile(
  model: string,
  revision: string,
  file: HubFile,
  dest: string,
  reporter: Reporter,
  fetchImpl: FetchLike = fetch,
): Promise<string> {
  const url = `${HUB}/${model}/resolve/${revision}/${file.path}`
  let res: Response
  try {
    res = await fetchImpl(url, { signal: AbortSignal.timeout(30 * 60_000) })
  } catch {
    throw new HubError(`Could not download ${file.path} from the Hub. Check your network and try again.`)
  }
  if (!res.ok || !res.body) throw new HubError(`The Hub returned HTTP ${res.status} for ${file.path}.`)
  const sha256 = createHash('sha256')
  const blob = createHash('sha1').update(`blob ${file.size}\0`)
  const out = createWriteStream(dest)
  let done = 0
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    sha256.update(chunk)
    blob.update(chunk)
    done += chunk.length
    if (!out.write(chunk)) await once(out, 'drain')
    reporter.bytes(`download ${file.path}`, done, file.size)
  }
  out.end()
  await once(out, 'finish')
  reporter.done()
  const digest = sha256.digest('hex')
  const ok = done === file.size && (file.lfsSha256 ? digest === file.lfsSha256 : blob.digest('hex') === file.gitOid)
  if (!ok) throw new ChecksumError(`${file.path} from the Hub does not match the hash the Hub records for it.`)
  return digest
}
