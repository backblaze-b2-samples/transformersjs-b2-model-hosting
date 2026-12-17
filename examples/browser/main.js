// Browser example: Transformers.js loads a pinned model revision from Backblaze B2.
// `b2-model-hosting browser` serves this page and /config.json (remote host, path template,
// a short-lived download token scoped to the one revision, and the manifest).
import { env, pipeline } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/dist/transformers.min.js'

const $ = (id) => document.getElementById(id)

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props)
  node.append(...children)
  return node
}

function setStatus(text, kind = '') {
  $('status').className = kind
  $('status').textContent = text
}

function formatBytes(n) {
  return n >= 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${(n / 1e3).toFixed(1)} kB`
}

function showFacts(manifest) {
  const bytes = manifest.files.reduce((sum, f) => sum + f.size, 0)
  const facts = [['Model', manifest.model], ['Revision', manifest.revision.slice(0, 7)], ['dtype', manifest.dtype], ['Files', `${manifest.files.length}, ${formatBytes(bytes)}`], ['License', manifest.license]]
  $('facts').replaceChildren(...facts.map(([k, v]) => el('li', {}, `${k} `, el('b', { textContent: v }))))
}

function showFiles(rows) {
  $('files').replaceChildren(el('ul', { className: 'files' }, ...rows.map(({ ok, name }) =>
    el('li', {}, el('span', { className: `tag ${ok ? 'ok' : 'bad'}`, textContent: ok ? 'ok' : 'mismatch' }), ' ', name))))
}

function showResult({ manifest, device, loadMs, inferMs, texts, vectors, cos }) {
  const stat = (value, label) => el('div', { className: 'stat' }, el('b', { textContent: value }), el('span', { textContent: label }))
  $('result').replaceChildren(
    el('div', { className: 'stats' },
      stat(`${loadMs} ms`, 'model load from B2'),
      stat(`${inferMs} ms`, `embedded ${texts.length} texts`),
      stat(`${vectors.length} x ${vectors[0]?.length ?? 0}`, 'vectors'),
      ...(cos === null ? [] : [stat(cos.toFixed(4), 'cosine similarity of the first two texts')])),
    el('p', { className: 'model' }, el('code', { textContent: `${manifest.model} @ ${manifest.revision.slice(0, 12)}` }), ` (${manifest.dtype}, ${device})`),
    el('ul', { className: 'vectors' }, ...texts.map((t, i) =>
      el('li', {}, el('q', { textContent: t }), el('code', { textContent: `[${vectors[i].slice(0, 4).map((x) => x.toFixed(4)).join(', ')}, ...]` })))),
  )
}

async function sha256Hex(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

// The download token from `b2-model-hosting browser` lasts --token-ttl seconds (default an hour).
function tokenExpired(config) {
  return Boolean(config?.token && config.expiresAt && Date.parse(config.expiresAt) <= Date.now())
}

const EXPIRED_HELP =
  'Stop `b2-model-hosting browser` with Ctrl+C, start it again for a new token, then reload this page.'

// B2 error responses (401 for an expired token, 404 for a missing file) carry no CORS headers,
// so the browser reports any of them as a blocked request (a TypeError) and hides the status.
function failureMessage(err, config) {
  if (tokenExpired(config)) {
    return `Failed: the page's download token expired at ${new Date(config.expiresAt).toLocaleTimeString()}. ${EXPIRED_HELP}`
  }
  if (err instanceof TypeError) {
    return `Failed: the browser blocked a request to B2 (${err.message}). B2 errors carry no CORS headers, so check, in order: ` +
      'the model files are under this prefix (`b2-model-hosting verify` with the same --prefix); ' +
      'the bucket has a CORS rule for this exact origin; the server was started less than --token-ttl ago. ' +
      'See "If it does not work" in docs/setup-b2.md.'
  }
  return `Failed: ${err.message}`
}

async function run() {
  $('run').disabled = true
  let config
  try {
    setStatus('Reading the configuration...', 'busy')
    config = await (await fetch('./config.json', { cache: 'no-store' })).json()
    if (tokenExpired(config)) throw new Error('token expired')
    const { manifest } = config
    const expected = new Map(manifest.files.map((f) => [`${manifest.model}/${manifest.revision}/${f.path}`, f.sha256]))
    const host = config.remoteHost.endsWith('/') ? config.remoteHost : `${config.remoteHost}/`

    // Documented Transformers.js settings: where to load from, and which path to use.
    env.remoteHost = host
    env.remotePathTemplate = config.remotePathTemplate
    env.allowLocalModels = false
    env.useBrowserCache = false // so every load really comes from B2; turn it on in an app

    // Private bucket: B2 accepts the download token as an `Authorization` query parameter,
    // which keeps requests CORS-simple. Each file from B2 is checked against the manifest.
    const rows = []
    const otherHosts = new Set()
    const unlisted = new Set()
    const baseFetch = env.fetch
    env.fetch = async (input, init) => {
      const url = String(input)
      if (!url.startsWith(host)) {
        otherHosts.add(new URL(url, location.href).host)
        return baseFetch(input, init)
      }
      const path = url.slice(host.length)
      const target = new URL(url)
      if (config.token) target.searchParams.set('Authorization', config.token)
      const res = await baseFetch(target, init)
      if (res.ok && !expected.has(path)) unlisted.add(path.split('/').slice(3).join('/'))
      if (res.ok && expected.has(path) && init?.method !== 'HEAD' && !new Headers(init?.headers).has('Range')) {
        const actual = await sha256Hex(await res.clone().arrayBuffer())
        const ok = actual === expected.get(path)
        const name = path.split('/').slice(3).join('/')
        if (!rows.some((r) => r.name === name)) rows.push({ ok, name })
        showFiles(rows)
        if (!ok) throw new Error(`${path} does not match the manifest`)
      }
      return res
    }

    const device = $('webgpu').checked && 'gpu' in navigator ? 'webgpu' : 'wasm'
    setStatus(`Loading ${manifest.model} (${manifest.dtype}) from B2 on ${device}...`, 'busy')
    const t0 = performance.now()
    const extractor = await pipeline('feature-extraction', manifest.model, {
      revision: manifest.revision,
      dtype: manifest.dtype,
      device,
    })
    const t1 = performance.now()
    const texts = $('texts').value.split('\n').map((t) => t.trim()).filter(Boolean)
    const output = await extractor(texts, { pooling: config.pooling ?? 'mean', normalize: true })
    const t2 = performance.now()
    const vectors = output.tolist()
    const cos = vectors.length > 1 ? vectors[0].reduce((s, x, i) => s + x * vectors[1][i], 0) : null
    showResult({ manifest, device, loadMs: Math.round(t1 - t0), inferMs: Math.round(t2 - t1), texts, vectors, cos })
    // The CDN serves Transformers.js and its WebAssembly runtime; only model files are expected from B2.
    const modelHosts = [...otherHosts].filter((h) => h !== 'cdn.jsdelivr.net')
    if (modelHosts.length || unlisted.size) {
      throw new Error(`files came from ${modelHosts.join(', ') || 'B2'} that the manifest does not cover: ${[...unlisted].join(', ') || 'see the network tab'}`)
    }
    setStatus('Done: every model file came from B2, and each full download matched the manifest.', 'ok')
  } catch (err) {
    setStatus(failureMessage(err, config), 'bad')
  } finally {
    $('run').disabled = false
  }
}

$('run').addEventListener('click', run)
// Show which revision the page will load before the button is pressed.
// Warn up front when the token has already run out, instead of failing on the first click.
fetch('./config.json', { cache: 'no-store' }).then((r) => r.json()).then((c) => {
  showFacts(c.manifest)
  if (tokenExpired(c)) setStatus(`The page's download token expired at ${new Date(c.expiresAt).toLocaleTimeString()}. ${EXPIRED_HELP}`, 'bad')
}).catch(() => {})
