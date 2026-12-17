import { type Bucket } from '@backblaze-labs/b2-sdk';
import { type B2Session } from './b2.js';
import { type Reporter } from './progress.js';
import { type Manifest } from './manifest.js';
/** A file version this sample wrote, so a caller can delete exactly what it created. */
export interface WrittenVersion {
    fileName: string;
    fileId: string;
}
export interface UploadResult {
    manifest: Manifest;
    /** Root prefix of the revision in B2 (`<prefix>models/<model>/<revision>/`). */
    revisionPrefix: string;
    written: WrittenVersion[];
    /** True when the revision was already in B2 and nothing was uploaded. */
    alreadyPresent: boolean;
}
export { cleanupTempDirs } from './tempdirs.js';
/** Reads and validates the manifest of one revision, or `null` when it is not there. */
export declare function readManifest(session: B2Session, prefix: string, model: string, revision: string): Promise<Manifest | null>;
export interface UploadOptions {
    prefix: string;
    model: string;
    /** Branch, tag or commit hash; resolved to the commit hash before anything is written. */
    revision: string;
    dtype: string;
    reporter?: Reporter;
    fetchImpl?: typeof fetch;
    /** Called after each file version is written, so a caller can delete them even if the upload fails partway. */
    onWritten?: (version: WrittenVersion) => void;
}
/**
 * Copies one pinned revision from the Hub to `<prefix>models/<model>/<revision>/` with the B2
 * SDK, every file checked against the Hub's recorded hash first, then writes `manifest.json`
 * last so a reader never sees a manifest for an incomplete revision.
 */
export declare function uploadRevision(session: B2Session, options: UploadOptions): Promise<UploadResult>;
export interface VerifyResult {
    manifest: Manifest;
    /** Every manifest file, with the sha256 of the bytes downloaded from B2. */
    checked: Array<{
        path: string;
        size: number;
        sha256: string;
        ok: boolean;
    }>;
    missing: string[];
    /** Files under the revision prefix that the manifest does not list. */
    extra: string[];
    ok: boolean;
}
/**
 * Lists the revision's files in B2, downloads each with the SDK and compares its size and
 * sha256 with the manifest.
 */
export declare function verifyRevision(session: B2Session, options: {
    prefix: string;
    model: string;
    revision: string;
    reporter?: Reporter;
}): Promise<VerifyResult>;
/**
 * Deletes every file version under one revision's prefix, manifest first so readers stop
 * trusting the revision before its files go. Touches nothing outside that prefix.
 */
export declare function removeRevision(session: B2Session, options: {
    prefix: string;
    model: string;
    revision: string;
    reporter?: Reporter;
}): Promise<string[]>;
/** Deletes exactly the given versions (used by remove and by the live test's cleanup). */
export declare function deleteVersions(bucket: Bucket, versions: WrittenVersion[], prefix: string, reporter?: Reporter): Promise<string[]>;
