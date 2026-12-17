import { request } from 'node:http'
import { describe, expect, it } from 'vitest'
import { serveBrowserExample } from '../src/browser.js'
import type { Manifest } from '../src/manifest.js'

function get(port: number, host: string, path: string): Promise<number> {
  return new Promise((resolve, reject) => {
    const req = request({ host: 'localhost', port, path, headers: { Host: host } }, (res) => {
      res.resume()
      resolve(res.statusCode ?? 0)
    })
    req.on('error', reject)
    req.end()
  })
}

describe('browser example server', () => {
  it('serves the token config only to localhost Host headers (no DNS rebinding)', async () => {
    const port = 20_000 + Math.floor(Math.random() * 20_000)
    const manifest = { schema: 1, model: 'a/b', revision: 'c'.repeat(40), dtype: 'q8', source: 's', license: 'l', uploadedAt: 'u', files: [] } as Manifest
    const server = await serveBrowserExample({ port, source: { remoteHost: 'https://b2.invalid/', remotePathTemplate: '{model}/x/', token: 't', expiresAt: undefined }, manifest })
    try {
      expect(await get(port, `localhost:${port}`, '/config.json')).toBe(200)
      expect(await get(port, `evil.example:${port}`, '/config.json')).toBe(403)
      expect(await get(port, 'evil.example', '/')).toBe(403)
    } finally {
      await server.close()
    }
  })

  it('passes the chosen pooling to the page', async () => {
    const port = 20_000 + Math.floor(Math.random() * 20_000)
    const manifest = { schema: 1, model: 'a/b', revision: 'c'.repeat(40), dtype: 'q8', source: 's', license: 'l', uploadedAt: 'u', files: [] } as Manifest
    const server = await serveBrowserExample({ port, source: { remoteHost: 'https://b2.invalid/', remotePathTemplate: '{model}/x/', token: 't', expiresAt: undefined }, manifest, pooling: 'cls' })
    try {
      const res = await fetch(`http://localhost:${port}/config.json`)
      expect((await res.json()).pooling).toBe('cls')
    } finally {
      await server.close()
    }
  })
})
