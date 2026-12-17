import { describe, expect, it } from 'vitest'
import { checkModelId, checkRepoPath, checkRevision, defaultPrefix, normalizePrefix, remotePathTemplate, revisionPrefix } from '../src/layout.js'
import { ConfigError } from '../src/errors.js'

const REV = '751bff37182d3f1213fa05d7196b954e230abad9'

describe('layout', () => {
  it('puts a revision under <prefix>models/<model>/<revision>/', () => {
    expect(revisionPrefix('root/run1', 'Xenova/all-MiniLM-L6-v2', REV)).toBe(`root/run1/models/Xenova/all-MiniLM-L6-v2/${REV}/`)
  })

  it('writes the pinned hash into the Transformers.js path template', () => {
    expect(remotePathTemplate(REV)).toBe(`{model}/${REV}/`)
  })

  it('defaults the prefix to the sample name and a UTC timestamp', () => {
    expect(defaultPrefix(new Date('2026-01-02T03:04:05.678Z'))).toBe('transformersjs-b2-model-hosting/20260102T030405Z/')
  })

  it.each(['../evil', 'a/../../b', '/abs/', '', 'a//b'])('rejects unsafe prefix %j', (p) => {
    expect(() => normalizePrefix(p)).toThrow(ConfigError)
  })

  it.each(['evil', 'a/b/c', '../x', 'a/..', 'owner/na me'])('rejects model id %j', (m) => {
    expect(() => checkModelId(m)).toThrow(ConfigError)
  })

  it.each(['main', 'v1.0', REV.slice(0, 12), REV.toUpperCase()])('requires a full commit hash, not %j', (r) => {
    expect(() => checkRevision(r)).toThrow(ConfigError)
  })

  it.each(['../config.json', '/etc/passwd', 'onnx/../../x', 'a\\b', ''])('rejects repo path %j', (p) => {
    expect(() => checkRepoPath(p)).toThrow(ConfigError)
  })
})
