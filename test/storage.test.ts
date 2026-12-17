import { beforeEach, describe, expect, it } from 'vitest'
import { B2Client, BucketType, BufferSource } from '@backblaze-labs/b2-sdk'
import { B2Simulator } from '@backblaze-labs/b2-sdk/simulator'
import { openB2, type B2Session } from '../src/b2.js'
import { deleteVersions, readManifest, removeRevision, uploadRevision, verifyRevision, type WrittenVersion } from '../src/storage.js'
import { revisionPrefix } from '../src/layout.js'
import { ChecksumError, ConfigError, NotFoundError } from '../src/errors.js'
import { FILES, MODEL, REV, fakeHub } from './helpers/fake-hub.js'

const config = { applicationKeyId: 'test', applicationKey: 'test', bucketName: 'sample-bucket', region: 'test-region-001', publicUrlBase: undefined }
const PREFIX = 'transformersjs-b2-model-hosting/test-run/'

let sim: B2Simulator
let session: B2Session

beforeEach(async () => {
  sim = new B2Simulator()
  const admin = new B2Client({ applicationKeyId: 'test', applicationKey: 'test', transport: sim.transport() })
  await admin.authorize()
  await admin.createBucket({ bucketName: 'sample-bucket', bucketType: BucketType.AllPrivate })
  session = await openB2(config, sim.transport())
})

describe('storage against the SDK simulator', () => {
  it('uploads a pinned revision, manifest last, and verifies it', async () => {
    const result = await uploadRevision(session, { prefix: PREFIX, model: MODEL, revision: 'main', dtype: 'q8', fetchImpl: fakeHub() })
    expect(result.manifest.revision).toBe(REV)
    expect(result.written.at(-1)!.fileName).toBe(`${revisionPrefix(PREFIX, MODEL, REV)}manifest.json`)
    expect(result.manifest.files.map((f) => f.path)).toEqual(['config.json', 'tokenizer.json', 'tokenizer_config.json', 'onnx/model_quantized.onnx'])
    expect(result.manifest.files.find((f) => f.path === 'onnx/model_quantized.onnx')!.size).toBe(FILES['onnx/model_quantized.onnx']!.length)

    const verified = await verifyRevision(session, { prefix: PREFIX, model: MODEL, revision: REV })
    expect(verified.ok).toBe(true)
    expect(verified.checked).toHaveLength(4)
  })

  it('does not upload again when the revision already has a manifest', async () => {
    await uploadRevision(session, { prefix: PREFIX, model: MODEL, revision: REV, dtype: 'q8', fetchImpl: fakeHub() })
    const again = await uploadRevision(session, { prefix: PREFIX, model: MODEL, revision: REV, dtype: 'q8', fetchImpl: fakeHub() })
    expect(again.alreadyPresent).toBe(true)
    expect(again.written).toEqual([])
  })

  it('reports a file whose bytes in B2 no longer match the manifest', async () => {
    await uploadRevision(session, { prefix: PREFIX, model: MODEL, revision: REV, dtype: 'q8', fetchImpl: fakeHub() })
    await session.bucket.upload({ fileName: `${revisionPrefix(PREFIX, MODEL, REV)}config.json`, source: new BufferSource(new TextEncoder().encode('{"tampered":true}')) })
    const verified = await verifyRevision(session, { prefix: PREFIX, model: MODEL, revision: REV })
    expect(verified.ok).toBe(false)
    expect(verified.checked.find((c) => c.path === 'config.json')!.ok).toBe(false)
  })

  it('writes no manifest when a Hub file fails its checksum, and reports what it wrote for cleanup', async () => {
    const written: WrittenVersion[] = []
    await expect(
      uploadRevision(session, { prefix: PREFIX, model: MODEL, revision: REV, dtype: 'q8', fetchImpl: fakeHub({ tamper: 'onnx/model_quantized.onnx' }), onWritten: (v) => written.push(v) }),
    ).rejects.toThrow(ChecksumError)
    expect(await readManifest(session, PREFIX, MODEL, REV)).toBeNull()
    expect(written).toHaveLength(3)
    await deleteVersions(session.bucket, written, PREFIX)
    expect((await session.bucket.listFileNames({ prefix: PREFIX })).files).toEqual([])
  })

  it('verify without an upload says to upload first', async () => {
    await expect(verifyRevision(session, { prefix: PREFIX, model: MODEL, revision: REV })).rejects.toThrow(NotFoundError)
  })

  it('remove deletes every version under the revision and nothing else', async () => {
    await session.bucket.upload({ fileName: `${PREFIX}unrelated.txt`, source: new BufferSource(new Uint8Array([1])) })
    await uploadRevision(session, { prefix: PREFIX, model: MODEL, revision: REV, dtype: 'q8', fetchImpl: fakeHub() })
    const removed = await removeRevision(session, { prefix: PREFIX, model: MODEL, revision: REV })
    expect(removed).toHaveLength(5)
    expect(removed[0]).toMatch(/manifest\.json$/)
    const left = await session.bucket.listFileNames({ prefix: PREFIX })
    expect(left.files.map((f) => f.fileName)).toEqual([`${PREFIX}unrelated.txt`])
  })

  it('names a missing bucket without echoing the bucket name', async () => {
    await expect(openB2({ ...config, bucketName: 'no-such-bucket' }, sim.transport())).rejects.toThrow(ConfigError)
    await expect(openB2({ ...config, bucketName: 'no-such-bucket' }, sim.transport())).rejects.not.toThrow(/no-such-bucket/)
  })
})
