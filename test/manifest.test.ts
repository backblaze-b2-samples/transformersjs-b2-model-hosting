import { describe, expect, it } from 'vitest'
import { formatManifest, parseManifest, type Manifest } from '../src/manifest.js'
import { ChecksumError, ConfigError } from '../src/errors.js'

const good: Manifest = {
  schema: 1,
  model: 'Xenova/all-MiniLM-L6-v2',
  revision: '751bff37182d3f1213fa05d7196b954e230abad9',
  dtype: 'q8',
  source: 'https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9',
  license: 'apache-2.0',
  uploadedAt: '2026-01-01T00:00:00.000Z',
  files: [{ path: 'config.json', size: 650, sha256: 'a'.repeat(64) }],
}

describe('manifest', () => {
  it('parses a valid manifest and formats it', () => {
    const m = parseManifest(JSON.stringify(good))
    expect(m.files).toHaveLength(1)
    expect(formatManifest(m)).toContain('config.json')
  })

  it('rejects non-JSON and unknown schemas', () => {
    expect(() => parseManifest('{')).toThrow(ChecksumError)
    expect(() => parseManifest(JSON.stringify({ ...good, schema: 2 }))).toThrow(ChecksumError)
  })

  it('rejects bad hashes, duplicates and the reserved name', () => {
    expect(() => parseManifest(JSON.stringify({ ...good, files: [{ path: 'a', size: 1, sha256: 'xyz' }] }))).toThrow(ChecksumError)
    const dup = { path: 'a', size: 1, sha256: 'b'.repeat(64) }
    expect(() => parseManifest(JSON.stringify({ ...good, files: [dup, dup] }))).toThrow(ChecksumError)
    expect(() => parseManifest(JSON.stringify({ ...good, files: [{ ...dup, path: 'manifest.json' }] }))).toThrow(ChecksumError)
  })

  it('rejects a path that escapes the revision folder', () => {
    expect(() => parseManifest(JSON.stringify({ ...good, files: [{ path: '../../other/config.json', size: 1, sha256: 'b'.repeat(64) }] }))).toThrow(ConfigError)
  })
  it('rejects terminal escape sequences in printed fields', () => {
    expect(() => parseManifest(JSON.stringify({ ...good, license: 'mit\u001b[2J' }))).toThrow(ChecksumError)
  })
})
