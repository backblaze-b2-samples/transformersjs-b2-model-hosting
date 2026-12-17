// Against real B2 and the Hugging Face Hub. Needs the B2_* variables (or ./.env); without them
// the suite is skipped. LIVE_TEST_PREFIX picks the root prefix; by default it is new per run.
// Cleanup deletes exactly the file versions this run uploaded.
import { existsSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { loadConfig, type B2Config } from '../src/config.js'
import { openB2, type B2Session } from '../src/b2.js'
import { deleteVersions, uploadRevision, verifyRevision, type WrittenVersion } from '../src/storage.js'
import { normalizePrefix, revisionPrefix } from '../src/layout.js'
import { DEFAULT_MODEL, DEFAULT_REVISION } from '../src/cli.js'

const root = join(import.meta.dirname, '..')
let config: B2Config | undefined
try {
  config = loadConfig(process.env, root)
} catch {
  config = undefined
}
if (!config) console.warn('SKIPPED live B2 tests: the B2_* variables are not set (see .env.example).')

const prefix = normalizePrefix(
  process.env.LIVE_TEST_PREFIX ?? `transformersjs-b2-model-hosting/live-test-${Date.now()}-${Math.random().toString(16).slice(2, 6)}/`,
)
const cli = join(root, 'dist', 'cli.js')
let session: B2Session | undefined
const written: WrittenVersion[] = []

function cliJson(args: string[]): any {
  const r = spawnSync(process.execPath, [cli, ...args], { cwd: root, env: process.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  if (r.status !== 0) throw new Error(`b2-model-hosting ${args[0]} exited ${r.status}: ${r.stderr.trim().split('\n').pop()}`)
  return r.stdout
}

afterAll(async () => {
  if (session && written.length) {
    await deleteVersions(session.bucket, written, prefix)
    const left = await session.bucket.listFileNames({ prefix })
    expect(left.files.filter((f) => written.some((w) => w.fileName === f.fileName))).toEqual([])
  }
})

describe.skipIf(!config)('live: B2 and Transformers.js', () => {
  it('uploads the pinned revision with the SDK and every checksum matches the manifest', async () => {
    expect(existsSync(cli)).toBe(true)
    session = await openB2(config!)
    // onWritten records each version as it lands, so afterAll cleans up even if the upload fails partway.
    const result = await uploadRevision(session, { prefix, model: DEFAULT_MODEL, revision: DEFAULT_REVISION, dtype: 'q8', onWritten: (v) => written.push(v) })
    expect(result.alreadyPresent).toBe(false)
    expect(result.written.at(-1)!.fileName).toBe(`${revisionPrefix(prefix, DEFAULT_MODEL, DEFAULT_REVISION)}manifest.json`)

    const verified = await verifyRevision(session, { prefix, model: DEFAULT_MODEL, revision: DEFAULT_REVISION })
    expect(verified.missing).toEqual([])
    expect(verified.extra).toEqual([])
    expect(verified.checked).toHaveLength(result.manifest.files.length)
    for (const c of verified.checked) {
      const m = result.manifest.files.find((f) => f.path === c.path)!
      expect({ path: c.path, size: c.size, sha256: c.sha256 }).toEqual({ path: m.path, size: m.size, sha256: m.sha256 })
    }
  })

  it('loads the model from B2 in Node and gets output identical to the Hub', () => {
    const texts = ['--text-file', join(root, 'examples', 'sentences.txt')]
    const b2 = JSON.parse(cliJson(['run', '--json', '--prefix', prefix, ...texts]))
    expect(b2.source).toBe('b2')
    expect(b2.filesFromSource).toEqual(expect.arrayContaining(['config.json', 'tokenizer.json', 'onnx/model_quantized.onnx']))
    expect(b2.dims).toBe(384)

    const hub = JSON.parse(cliJson(['run', '--json', '--source', 'hub', '--dtype', 'q8', ...texts]))
    expect(hub.digest).toBe(b2.digest)
    expect(hub.embeddings).toEqual(b2.embeddings)

    const out = cliJson(['compare', '--prefix', prefix, ...texts])
    expect(out).toContain('PASS: identical output from B2 and from the Hub')
  })
})
