import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import type { Manifest } from './manifest.js'
import type { B2ModelSource } from './transformers.js'
import { ConfigError } from './errors.js'

const FILES: Record<string, string> = {
  '/': 'index.html',
  '/index.html': 'index.html',
  '/main.js': 'main.js',
}
const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8' }

/**
 * Serves examples/browser on http://localhost:<port> with a `/config.json` that tells the page
 * where the revision lives in B2. The token in it can only read that one revision and expires;
 * the server listens on localhost only.
 */
export async function serveBrowserExample(options: { port: number; source: B2ModelSource; manifest: Manifest; pooling?: 'mean' | 'cls' }): Promise<{ url: string; close: () => Promise<void> }> {
  // Only these Host values are served, so a DNS-rebinding page on another name cannot read the token.
  const allowedHosts = new Set([`localhost:${options.port}`, `127.0.0.1:${options.port}`, `[::1]:${options.port}`])
  const root = new URL('../examples/browser/', import.meta.url)
  const config = JSON.stringify({
    remoteHost: options.source.remoteHost,
    remotePathTemplate: options.source.remotePathTemplate,
    token: options.source.token ?? null,
    expiresAt: options.source.expiresAt ?? null,
    manifest: options.manifest,
    pooling: options.pooling ?? 'mean',
  })
  const server = createServer(async (req, res) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }
    if (!allowedHosts.has(String(req.headers.host ?? '').toLowerCase())) {
      res.writeHead(403, headers).end('forbidden host')
      return
    }
    if (path === '/config.json') {
      res.writeHead(200, { ...headers, 'Content-Type': 'application/json' }).end(config)
      return
    }
    const file = FILES[path]
    if (!file) {
      res.writeHead(404, headers).end('not found')
      return
    }
    try {
      const body = await readFile(new URL(file, root))
      res.writeHead(200, { ...headers, 'Content-Type': TYPES[file.split('.').pop() ?? ''] ?? 'text/plain' }).end(body)
    } catch {
      res.writeHead(500, headers).end('example file missing')
    }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', (err: NodeJS.ErrnoException) =>
      reject(err.code === 'EADDRINUSE' ? new ConfigError(`Port ${options.port} is in use; pass --port with a free one (and allow it in the bucket's CORS rule).`) : err),
    )
    server.listen(options.port, 'localhost', () => resolve())
  })
  return {
    url: `http://localhost:${options.port}/`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  }
}
