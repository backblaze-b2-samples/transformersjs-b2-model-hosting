import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { downloadHubFile, listRevisionFiles, resolveRevision, selectFiles } from '../src/hub.js'
import { ChecksumError, ConfigError, NotFoundError } from '../src/errors.js'
import { silentReporter } from '../src/progress.js'
import { FILES, MODEL, REV, fakeHub } from './helpers/fake-hub.js'

const dir = mkdtempSync(join(tmpdir(), 'hub-test-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('hub', () => {
  it('resolves a branch to its commit hash and license', async () => {
    expect(await resolveRevision(MODEL, 'main', fakeHub())).toEqual({ revision: REV, license: 'apache-2.0' })
  })

  it('selects root files (no dotfiles) and the ONNX file for the dtype', async () => {
    const files = await listRevisionFiles(MODEL, REV, fakeHub())
    expect(selectFiles(files, 'q8').map((f) => f.path)).toEqual(['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'])
    expect(selectFiles(files, 'fp32').map((f) => f.path)).toContain('onnx/model.onnx')
  })

  it('names the available dtypes when the requested one is missing', async () => {
    const files = await listRevisionFiles(MODEL, REV, fakeHub())
    expect(() => selectFiles(files, 'q4')).toThrow(/Dtypes it has: fp32, q8/)
    expect(() => selectFiles(files, 'nope')).toThrow(ConfigError)
  })

  it('downloads a file and checks it against the Hub hash (LFS and git)', async () => {
    const files = await listRevisionFiles(MODEL, REV, fakeHub())
    for (const f of files.filter((x) => x.path === 'config.json' || x.path === 'onnx/model_quantized.onnx')) {
      const dest = join(dir, f.path.replace('/', '_'))
      await downloadHubFile(MODEL, REV, f, dest, silentReporter, fakeHub())
      expect(new Uint8Array(readFileSync(dest))).toEqual(FILES[f.path])
    }
  })

  it('refuses a download whose bytes do not match the recorded hash', async () => {
    const files = await listRevisionFiles(MODEL, REV, fakeHub())
    const onnx = files.find((f) => f.path === 'onnx/model_quantized.onnx')!
    await expect(downloadHubFile(MODEL, REV, onnx, join(dir, 'bad'), silentReporter, fakeHub({ tamper: onnx.path }))).rejects.toThrow(ChecksumError)
  })

  it('reports an unknown model as not found', async () => {
    await expect(resolveRevision('nobody/missing', 'main', fakeHub())).rejects.toThrow(NotFoundError)
  })
})
