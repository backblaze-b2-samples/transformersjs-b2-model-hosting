import { B2Client, type Bucket } from '@backblaze-labs/b2-sdk';
import type { HttpTransport } from '@backblaze-labs/b2-sdk';
import type { B2Config } from './config.js';
import { ModelHostingError } from './errors.js';
/** The user agent every storage request from this sample carries. */
export declare const USER_AGENT = "b2ai-transformersjs-model-hosting";
export interface B2Session {
    client: B2Client;
    bucket: Bucket;
    /** Download origin from the authorize response, for example `https://f004.backblazeb2.com`. */
    downloadUrl: string;
    bucketName: string;
    /** Set when B2_REGION does not match the account's S3 endpoint. */
    regionWarning: string | undefined;
}
/**
 * Builds the B2 client with this sample's user agent, authorizes and opens the bucket.
 * `transport` exists for offline tests (the SDK's simulator).
 */
export declare function openB2(config: B2Config, transport?: HttpTransport): Promise<B2Session>;
/** Turns an SDK error into one of this sample's errors, never echoing B2's raw message. */
export declare function mapB2Error(err: unknown, prefix: string, action: string, overrides?: {
    unauthorized?: string;
}): ModelHostingError;
