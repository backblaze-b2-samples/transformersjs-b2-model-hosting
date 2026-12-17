import { B2Client, type Bucket } from '@backblaze-labs/b2-sdk'
import type { HttpTransport } from '@backblaze-labs/b2-sdk'
import type { B2Config } from './config.js'
import { AccessDeniedError, B2Error, ConfigError, ModelHostingError, NotFoundError } from './errors.js'

/** The user agent every storage request from this sample carries. */
export const USER_AGENT = 'b2ai-transformersjs-model-hosting'

export interface B2Session {
  client: B2Client
  bucket: Bucket
  /** Download origin from the authorize response, for example `https://f004.backblazeb2.com`. */
  downloadUrl: string
  bucketName: string
  /** Set when B2_REGION does not match the account's S3 endpoint. */
  regionWarning: string | undefined
}

/**
 * Builds the B2 client with this sample's user agent, authorizes and opens the bucket.
 * `transport` exists for offline tests (the SDK's simulator).
 */
export async function openB2(config: B2Config, transport?: HttpTransport): Promise<B2Session> {
  const client = new B2Client({
    applicationKeyId: config.applicationKeyId,
    applicationKey: config.applicationKey,
    userAgent: USER_AGENT,
    ...(transport ? { transport } : {}),
  })
  try {
    await client.authorize()
  } catch (err) {
    throw mapB2Error(err, '', 'authorize the key', {
      unauthorized:
        'B2 rejected B2_APPLICATION_KEY_ID / B2_APPLICATION_KEY. Copy both values again from the ' +
        'key you created; see docs/setup-b2.md#if-it-does-not-work',
    })
  }
  let bucket: Bucket | null
  try {
    bucket = await client.getBucket(config.bucketName)
  } catch (err) {
    throw mapB2Error(err, '', 'look up the bucket')
  }
  if (!bucket) {
    throw new ConfigError(
      'The bucket in B2_BUCKET_NAME was not found, or the key is not allowed to see it. ' +
        'Check the name and the key\'s bucket in docs/setup-b2.md.',
    )
  }
  const auth = client.accountInfo.getAuth()
  const s3 = auth?.apiInfo?.storageApi?.s3ApiUrl ?? ''
  const regionWarning =
    s3 && !s3.includes(`.${config.region}.`)
      ? 'B2_REGION does not match the region of the account this key belongs to; check .env.'
      : undefined
  return {
    client,
    bucket,
    downloadUrl: client.accountInfo.getDownloadUrl().replace(/\/+$/, ''),
    bucketName: config.bucketName,
    regionWarning,
  }
}

/** Turns an SDK error into one of this sample's errors, never echoing B2's raw message. */
export function mapB2Error(
  err: unknown,
  prefix: string,
  action: string,
  overrides: { unauthorized?: string } = {},
): ModelHostingError {
  if (err instanceof ModelHostingError) return err
  const status = typeof err === 'object' && err && 'status' in err ? Number((err as { status: unknown }).status) : 0
  const code = typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : ''
  if (status === 401 && overrides.unauthorized) return new ConfigError(overrides.unauthorized)
  if (status === 401 || status === 403 || code === 'unauthorized' || code === 'access_denied') {
    return new AccessDeniedError(prefix || '(bucket)', action)
  }
  if (status === 404 || code === 'not_found' || code === 'no_such_file' || code === 'file_not_present') {
    return new NotFoundError(`Not found in B2 while trying to ${action}${prefix ? ` under "${prefix}"` : ''}.`)
  }
  const kind = code || (err instanceof Error ? err.name : 'unknown error')
  return new B2Error(`B2 request failed while trying to ${action} (${kind}${status ? `, HTTP ${status}` : ''}). Try again.`)
}
