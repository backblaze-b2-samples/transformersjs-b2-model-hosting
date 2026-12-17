#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { loadConfig } from './config.js'
import { openB2, type B2Session } from './b2.js'
import { ChecksumError, ConfigError, ModelHostingError, NotFoundError } from './errors.js'
import { checkModelId, checkRevision, defaultPrefix, normalizePrefix, revisionPrefix } from './layout.js'
import { DTYPE_SUFFIX } from './hub.js'
import { formatManifest } from './manifest.js'
import { formatBytes, stderrReporter } from './progress.js'
import { cleanupTempDirs, readManifest, removeRevision, uploadRevision, verifyRevision } from './storage.js'
import { createModelSource, useB2Models, useHubModels } from './transformers.js'

export const DEFAULT_MODEL = 'Xenova/all-MiniLM-L6-v2'
export const DEFAULT_REVISION = '751bff37182d3f1213fa05d7196b954e230abad9'
export const DEFAULT_DTYPE = 'q8'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string }

const HELP = `b2-model-hosting ${pkg.version}: host pinned Transformers.js model revisions in Backblaze B2.
A sample, not part of the official B2 CLI. Reads B2_* variables from the environment or ./.env.

Usage:
  b2-model-hosting upload  [--model M] [--revision R] [--dtype D] [--prefix P]
  b2-model-hosting verify  --prefix P [--model M] [--revision R]
  b2-model-hosting run     --prefix P [--model M] [--revision R] [--text-file F] [TEXT...]
  b2-model-hosting compare --prefix P [--model M] [--revision R] [--text-file F] [TEXT...]
  b2-model-hosting browser --prefix P [--model M] [--revision R] [--port N]
  b2-model-hosting remove  --prefix P [--model M] [--revision R]

Options:
  --model M        Hub model id (default ${DEFAULT_MODEL})
  --revision R     commit hash; upload also accepts a branch or tag and pins it
                   (default ${DEFAULT_REVISION})
  --dtype D        upload: ONNX weights to copy: fp32, fp16, q8, int8, uint8, q4, q4f16, bnb4
                   (default ${DEFAULT_DTYPE}); run --source hub: weights to load. B2 runs use the manifest's
  --prefix P       root prefix in the bucket; files go to P/models/<model>/<revision>/
                   (upload defaults to transformersjs-b2-model-hosting/<timestamp>/)
  --text-file F    one input text per line (run, compare)
  --source S       run only: b2 (default) or hub
  --pooling P      run, compare, browser: mean (default) or cls sentence-embedding pooling
  --show-manifest  run only: print the manifest after the result
  --json           run only: print the result as JSON
  --token-ttl N    seconds a private-bucket download token stays valid (default 3600)
  --port N         browser only: local port (default 8080)
  -h, --help       show this help
  -v, --version    show the version
`

const DEFAULT_TEXTS = ['Backblaze B2 stores the model files.', 'Transformers.js loads them in Node.']

interface Opts {
  model: string
  revision: string
  dtype: string
  dtypeGiven: boolean
  pooling: 'mean' | 'cls'
  prefix: string | undefined
  textFile: string | undefined
  source: string
  showManifest: boolean
  json: boolean
  tokenTtl: number
  port: number
  texts: string[]
  /** Option names given on the command line. */
  given: string[]
}

function parse(argv: string[]): { command: string | undefined; opts: Opts; help: boolean; version: boolean } {
  let parsed
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        model: { type: 'string' },
        revision: { type: 'string' },
        dtype: { type: 'string' },
        prefix: { type: 'string' },
        'text-file': { type: 'string' },
        source: { type: 'string' },
        pooling: { type: 'string' },
        'show-manifest': { type: 'boolean' },
        json: { type: 'boolean' },
        'token-ttl': { type: 'string' },
        port: { type: 'string' },
        help: { type: 'boolean', short: 'h' },
        version: { type: 'boolean', short: 'v' },
      },
    })
  } catch (err) {
    throw new ConfigError(`${(err as Error).message}. Run b2-model-hosting --help.`)
  }
  const v = parsed.values
  const [command, ...texts] = parsed.positionals
  const int = (s: string | undefined, d: number, name: string): number => {
    if (s === undefined) return d
    if (!/^\d+$/.test(s)) throw new ConfigError(`--${name} must be a whole number.`)
    return Number(s)
  }
  return {
    command,
    help: Boolean(v.help),
    version: Boolean(v.version),
    opts: {
      model: v.model ?? DEFAULT_MODEL,
      revision: v.revision ?? DEFAULT_REVISION,
      dtype: v.dtype ?? DEFAULT_DTYPE,
      dtypeGiven: v.dtype !== undefined,
      pooling: (v.pooling ?? 'mean') as 'mean' | 'cls',
      prefix: v.prefix,
      textFile: v['text-file'],
      source: v.source ?? 'b2',
      showManifest: Boolean(v['show-manifest']),
      json: Boolean(v.json),
      tokenTtl: int(v['token-ttl'], 3600, 'token-ttl'),
      port: int(v.port, 8080, 'port'),
      texts,
      given: Object.keys(v).filter((k) => k !== 'help' && k !== 'version'),
    },
  }
}

/** Checks options before any network call, so usage errors print only their own text. */
function validate(command: string, opts: Opts): void {
  if (!(opts.dtype in DTYPE_SUFFIX)) {
    throw new ConfigError(`Unknown dtype "${opts.dtype}". Use one of: ${Object.keys(DTYPE_SUFFIX).join(', ')}.`)
  }
  if (opts.pooling !== 'mean' && opts.pooling !== 'cls') throw new ConfigError('--pooling must be mean or cls.')
  if (opts.tokenTtl < 1 || opts.tokenTtl > 604_800) throw new ConfigError('--token-ttl must be between 1 and 604800 seconds.')
  if (opts.port < 1 || opts.port > 65_535) throw new ConfigError('--port must be between 1 and 65535.')
  if (opts.source !== 'b2' && opts.source !== 'hub') throw new ConfigError('--source must be b2 or hub.')
  const allowed: Record<string, string[]> = {
    upload: ['model', 'revision', 'dtype', 'prefix'],
    verify: ['model', 'revision', 'prefix'],
    run: ['model', 'revision', 'dtype', 'prefix', 'text-file', 'source', 'pooling', 'show-manifest', 'json', 'token-ttl'],
    compare: ['model', 'revision', 'prefix', 'text-file', 'pooling', 'token-ttl'],
    browser: ['model', 'revision', 'prefix', 'pooling', 'token-ttl', 'port'],
    remove: ['model', 'revision', 'prefix'],
  }
  const extra = opts.given.filter((o) => !(allowed[command] ?? []).includes(o))
  const hubRun = command === 'run' && opts.source === 'hub'
  if (hubRun && opts.given.includes('prefix')) extra.push('prefix')
  if (extra.length) throw new ConfigError(`${command}${hubRun ? ' --source hub' : ''} does not take --${extra.join(', --')}. Run b2-model-hosting --help.`)
  if (!['run', 'compare'].includes(command) && opts.texts.length) {
    throw new ConfigError(`${command} takes no positional arguments (got "${opts.texts[0]}"). Run b2-model-hosting --help.`)
  }
  checkModelId(opts.model)
  if (command !== 'upload') checkRevision(opts.revision)
  if (opts.prefix !== undefined) normalizePrefix(opts.prefix)
}

function needPrefix(opts: Opts): string {
  if (!opts.prefix) {
    throw new ConfigError('--prefix is required: pass the same prefix you uploaded to (upload prints it).')
  }
  return normalizePrefix(opts.prefix)
}

function inputTexts(opts: Opts): string[] {
  if (opts.textFile) {
    let text: string
    try {
      text = readFileSync(opts.textFile, 'utf8')
    } catch {
      throw new ConfigError(`Cannot read --text-file ${opts.textFile}.`)
    }
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
    if (!lines.length) throw new ConfigError(`--text-file ${opts.textFile} has no non-empty lines.`)
    return lines
  }
  return opts.texts.length ? opts.texts : DEFAULT_TEXTS
}

async function session(say: (m: string) => void): Promise<B2Session> {
  const config = loadConfig()
  say('Connecting to Backblaze B2')
  const s = await openB2(config)
  if (s.regionWarning) say(`Warning: ${s.regionWarning}`)
  return s
}

async function cmdUpload(opts: Opts): Promise<number> {
  const r = stderrReporter()
  checkModelId(opts.model)
  const prefix = opts.prefix ? normalizePrefix(opts.prefix) : defaultPrefix()
  const s = await session((m) => r.step(m))
  const result = await uploadRevision(s, { prefix, model: opts.model, revision: opts.revision, dtype: opts.dtype, reporter: r })
  const bytes = result.manifest.files.reduce((n, f) => n + f.size, 0)
  console.log(result.alreadyPresent ? 'Already in B2:' : `Uploaded ${result.manifest.files.length} files (${bytes} bytes) and the manifest to:`)
  console.log(`  ${result.revisionPrefix}`)
  console.log(`Pinned revision: ${result.manifest.revision}`)
  if (!opts.prefix) console.log(`Pass --prefix ${prefix} to the other commands.`)
  return 0
}

async function cmdVerify(opts: Opts): Promise<number> {
  const r = stderrReporter()
  const prefix = needPrefix(opts)
  checkModelId(opts.model)
  checkRevision(opts.revision)
  const s = await session((m) => r.step(m))
  const result = await verifyRevision(s, { prefix, model: opts.model, revision: opts.revision, reporter: r })
  for (const c of result.checked) console.log(`${c.ok ? 'ok      ' : 'MISMATCH'}  ${c.sha256}  ${c.path}`)
  for (const m of result.missing) console.log(`MISSING   ${m}`)
  for (const e of result.extra) console.log(`not in manifest: ${e}`)
  console.log(result.ok ? `PASS: all ${result.checked.length} files match the manifest` : 'FAIL: B2 does not match the manifest')
  return result.ok ? 0 : 5
}

interface RunOutput {
  source: string
  model: string
  revision: string
  dtype: string
  texts: string[]
  dims: number
  digest: string
  embeddings: number[][]
  filesFromSource: string[]
  loadMs: number
  inferMs: number
}

/** The manifest must describe the folder it was read from, and the dtype the caller asked for. */
function checkManifestLocation(manifest: { model: string; revision: string; dtype: string }, opts: Opts): void {
  if (manifest.model !== opts.model || manifest.revision !== opts.revision) {
    throw new ChecksumError('manifest.json names a different model or revision than its location; upload again to a new prefix.')
  }
  if (opts.dtypeGiven && opts.dtype !== manifest.dtype) {
    throw new ConfigError(`This revision was uploaded with dtype ${manifest.dtype}, not ${opts.dtype}. Leave out --dtype, or upload ${opts.dtype} to another --prefix.`)
  }
}

async function runOnce(opts: Opts, say: (m: string) => void): Promise<{ out: RunOutput; manifestText: string | undefined }> {
  checkModelId(opts.model)
  checkRevision(opts.revision)
  const texts = inputTexts(opts)
  const { embed } = await import('./inference.js')
  if (opts.source === 'hub') {
    say(`Loading ${opts.model} (${opts.dtype}) from the Hugging Face Hub on CPU: downloads the model files first`)
    const res = await embed(texts, { model: opts.model, revision: opts.revision, dtype: opts.dtype, pooling: opts.pooling, where: 'the Hub', apply: (e, c) => useHubModels(e, opts.revision, c) })
    return { out: toOutput('hub', opts.dtype, texts, opts, res), manifestText: undefined }
  }
  const prefix = needPrefix(opts)
  const config = loadConfig()
  say('Connecting to Backblaze B2')
  const s = await openB2(config)
  if (s.regionWarning) say(`Warning: ${s.regionWarning}`)
  const manifest = await readManifest(s, prefix, opts.model, opts.revision)
  if (!manifest) {
    throw new NotFoundError(`No manifest for ${opts.model} at ${opts.revision} under this prefix. Run upload first, with the same --prefix.`)
  }
  checkManifestLocation(manifest, opts)
  const source = await createModelSource(s, { prefix, model: opts.model, revision: opts.revision, publicUrlBase: config.publicUrlBase, ttlSeconds: opts.tokenTtl })
  const size = manifest.files.reduce((n, f) => n + f.size, 0)
  say(`Loading ${opts.model} (${manifest.dtype}, ${formatBytes(size)}) from B2 with Transformers.js on CPU`)
  const res = await embed(texts, { model: opts.model, revision: opts.revision, dtype: manifest.dtype, pooling: opts.pooling, where: 'B2', scope: revisionPrefix(prefix, opts.model, opts.revision), apply: (e, c) => useB2Models(e, source, c) })
  if (res.otherHosts.length) {
    throw new ModelHostingError('B2', `Transformers.js requested files from ${[...new Set(res.otherHosts)].join(', ')} instead of B2.`, 7)
  }
  const loaded = res.requests.filter((q) => q.status >= 200 && q.status < 300).map((q) => q.path)
  const listed = new Set(manifest.files.map((f) => `${opts.model}/${opts.revision}/${f.path}`))
  const unlisted = loaded.filter((p) => !listed.has(p))
  if (unlisted.length) throw new ModelHostingError('CHECKSUM', `Transformers.js loaded files the manifest does not list: ${unlisted.join(', ')}`, 5)
  return { out: toOutput('b2', manifest.dtype, texts, opts, res), manifestText: formatManifest(manifest) }
}

function toOutput(source: string, dtype: string, texts: string[], opts: Opts, res: Awaited<ReturnType<typeof import('./inference.js').embed>>): RunOutput {
  return {
    source,
    model: opts.model,
    revision: opts.revision,
    dtype,
    texts,
    dims: res.embeddings[0]?.length ?? 0,
    digest: res.digest,
    embeddings: res.embeddings,
    filesFromSource: [...new Set(res.requests.filter((q) => q.status === 200).map((q) => q.path.replace(/^.*\/(resolve\/)?[0-9a-f]{40}\//, '')))],
    loadMs: res.loadMs,
    inferMs: res.inferMs,
  }
}

async function cmdRun(opts: Opts): Promise<number> {
  const r = stderrReporter()
  const { out, manifestText } = await runOnce(opts, (m) => r.step(m))
  if (opts.json) {
    console.log(JSON.stringify(out))
    return 0
  }
  console.log(`Loaded ${out.model} @ ${out.revision.slice(0, 12)} (${out.dtype}) from ${out.source === 'b2' ? 'B2' : 'the Hub'} in ${out.loadMs} ms, ${out.filesFromSource.length} files: ${out.filesFromSource.join(', ')}`)
  console.log(`Embedded ${out.texts.length} texts in ${out.inferMs} ms: ${out.dims} dimensions each`)
  out.texts.forEach((t, i) => {
    const e = out.embeddings[i] ?? []
    console.log(`  [${e.slice(0, 4).map((x) => x.toFixed(4)).join(', ')}, ...]  ${t}`)
  })
  if (out.texts.length > 1) {
    const { cosine } = await import('./inference.js')
    console.log(`Cosine similarity of the first two texts: ${cosine(out.embeddings[0] ?? [], out.embeddings[1] ?? []).toFixed(4)}`)
  }
  console.log(`Output digest (sha256 of the float32 embeddings): ${out.digest}`)
  if (opts.showManifest && manifestText) console.log(`\nManifest:\n${manifestText}`)
  return 0
}

function runChild(args: string[]): Promise<RunOutput> {
  const cli = fileURLToPath(import.meta.url)
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [cli, 'run', '--json', ...args], { maxBuffer: 64 * 1024 * 1024, env: process.env }, (err, stdout, stderr) => {
      if (err) {
        const last = (stderr.trim().split('\n').pop() ?? '').replace(/^Error: /, '')
        reject(new ModelHostingError('B2', last || 'A comparison run failed.', typeof err.code === 'number' ? err.code : 1))
        return
      }
      try {
        resolve(JSON.parse(stdout) as RunOutput)
      } catch {
        reject(new ModelHostingError('B2', 'A comparison run printed unexpected output.', 1))
      }
    })
  })
}

async function cmdCompare(opts: Opts): Promise<number> {
  const r = stderrReporter()
  const prefix = needPrefix(opts)
  checkModelId(opts.model)
  checkRevision(opts.revision)
  const config = loadConfig()
  r.step('Connecting to Backblaze B2')
  const s = await openB2(config)
  const manifest = await readManifest(s, prefix, opts.model, opts.revision)
  if (!manifest) throw new NotFoundError('No manifest for this revision under this prefix. Run upload first, with the same --prefix.')
  checkManifestLocation(manifest, opts)
  const size = formatBytes(manifest.files.reduce((n, f) => n + f.size, 0))
  const common = ['--model', opts.model, '--revision', opts.revision, '--token-ttl', String(opts.tokenTtl), '--pooling', opts.pooling]
  const texts = opts.textFile ? ['--text-file', opts.textFile] : ['--', ...inputTexts(opts)]
  r.step(`[1/2] Running inference with the model loaded from B2 (separate process, fresh cache, downloads up to ${size})`)
  const b2 = await runChild([...common, '--prefix', prefix, ...texts])
  r.step(`[2/2] Running inference with the same revision loaded from the Hugging Face Hub (${b2.dtype}, downloads up to ${size})`)
  const hub = await runChild([...common, '--source', 'hub', '--dtype', b2.dtype, ...texts])
  const same = b2.digest === hub.digest && JSON.stringify(b2.embeddings) === JSON.stringify(hub.embeddings)
  console.log(`B2:  ${b2.filesFromSource.length} files, digest ${b2.digest}`)
  console.log(`Hub: ${hub.filesFromSource.length} files, digest ${hub.digest}`)
  console.log(`${b2.texts.length} texts x ${b2.dims} dimensions`)
  console.log(same ? 'PASS: identical output from B2 and from the Hub' : 'FAIL: the outputs differ')
  return same ? 0 : 1
}

async function cmdBrowser(opts: Opts): Promise<number> {
  const r = stderrReporter()
  const prefix = needPrefix(opts)
  checkModelId(opts.model)
  checkRevision(opts.revision)
  const config = loadConfig()
  r.step('Connecting to Backblaze B2')
  const s = await openB2(config)
  const manifest = await readManifest(s, prefix, opts.model, opts.revision)
  if (!manifest) throw new NotFoundError('No manifest for this revision under this prefix. Run upload first, with the same --prefix.')
  checkManifestLocation(manifest, opts)
  const source = await createModelSource(s, { prefix, model: opts.model, revision: opts.revision, publicUrlBase: config.publicUrlBase, ttlSeconds: opts.tokenTtl })
  const { serveBrowserExample } = await import('./browser.js')
  const { url } = await serveBrowserExample({ port: opts.port, source, manifest, pooling: opts.pooling })
  console.log(`Browser example: ${url}`)
  console.log(source.token ? `The page's download token expires at ${source.expiresAt}; after that, restart this command for a new one (--token-ttl sets how long it lasts).` : 'Reading from the public bucket URL.')
  console.log('The bucket needs a CORS rule for this origin (docs/setup-b2.md#cors-for-the-browser-example). Press Ctrl+C to stop.')
  await new Promise(() => {})
  return 0
}

async function cmdRemove(opts: Opts): Promise<number> {
  const r = stderrReporter()
  const prefix = needPrefix(opts)
  checkModelId(opts.model)
  checkRevision(opts.revision)
  const s = await session((m) => r.step(m))
  const removed = await removeRevision(s, { prefix, model: opts.model, revision: opts.revision, reporter: r })
  console.log(`Deleted ${removed.length} file versions under ${revisionPrefix(prefix, opts.model, opts.revision)}`)
  return 0
}

export async function main(argv: string[]): Promise<number> {
  const { command, opts, help, version } = parse(argv)
  if (version) {
    console.log(pkg.version)
    return 0
  }
  if (help || !command) {
    ;(help ? console.log : console.error)(HELP)
    return help ? 0 : 2
  }
  const commands: Record<string, (o: Opts) => Promise<number>> = {
    upload: cmdUpload,
    verify: cmdVerify,
    run: cmdRun,
    compare: cmdCompare,
    browser: cmdBrowser,
    remove: cmdRemove,
  }
  const fn = commands[command]
  if (!fn) throw new ConfigError(`Unknown command "${command}". Run b2-model-hosting --help.`)
  validate(command, opts)
  return fn(opts)
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === (await import('node:fs')).realpathSync(process.argv[1])
if (isMain) {
  // Ctrl+C: delete temporary downloads; an interrupted upload writes no manifest.
  process.once('SIGINT', () => {
    cleanupTempDirs()
    console.error('\nStopped; temporary downloads were deleted. An upload stopped before its manifest is never used: run it again or remove it.')
    process.exit(130)
  })
  main(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err: unknown) => {
      if (err instanceof ModelHostingError) {
        console.error(`Error: ${err.message}`)
        process.exit(err.exitCode)
      }
      console.error(`Error: unexpected failure (${err instanceof Error ? err.name : 'unknown'}). Run again; if it repeats, open an issue with the command you ran.`)
      process.exit(1)
    },
  )
}
