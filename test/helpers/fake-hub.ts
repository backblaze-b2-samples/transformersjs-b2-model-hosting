import { createHash } from 'node:crypto'

/** A tiny in-memory stand-in for the Hugging Face Hub's revision, tree and resolve endpoints. */
export const REV = 'a'.repeat(40)
export const MODEL = 'test-owner/tiny-model'

const enc = (s: string) => new TextEncoder().encode(s)
export const FILES: Record<string, Uint8Array> = {
  'config.json': enc('{"model_type":"bert"}'),
  'tokenizer.json': enc('{"version":"1.0"}'),
  'tokenizer_config.json': enc('{}'),
  '.gitattributes': enc('*.onnx filter=lfs'),
  'onnx/model.onnx': new Uint8Array(4096).fill(7),
  'onnx/model_quantized.onnx': new Uint8Array(2048).fill(3),
}

const gitOid = (b: Uint8Array) => createHash('sha1').update(`blob ${b.length}\0`).update(b).digest('hex')
const sha256 = (b: Uint8Array) => createHash('sha256').update(b).digest('hex')

export function fakeHub(options: { tamper?: string } = {}): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input))
    if (url.pathname === `/api/models/${MODEL}/revision/main` || url.pathname === `/api/models/${MODEL}/revision/${REV}`) {
      return Response.json({ sha: REV, cardData: { license: 'apache-2.0' } })
    }
    if (url.pathname === `/api/models/${MODEL}/tree/${REV}`) {
      return Response.json([
        { type: 'directory', path: 'onnx' },
        ...Object.entries(FILES).map(([path, b]) =>
          path.endsWith('.onnx') ? { type: 'file', path, size: b.length, oid: gitOid(enc('pointer')), lfs: { oid: sha256(b) } } : { type: 'file', path, size: b.length, oid: gitOid(b) },
        ),
      ])
    }
    const prefix = `/${MODEL}/resolve/${REV}/`
    if (url.pathname.startsWith(prefix)) {
      const path = url.pathname.slice(prefix.length)
      const body = FILES[path]
      if (!body) return new Response('missing', { status: 404 })
      const out = path === options.tamper ? new Uint8Array(body).fill(9) : body
      return new Response(out as Uint8Array<ArrayBuffer>)
    }
    return new Response('not found', { status: 404 })
  }) as typeof fetch
}
