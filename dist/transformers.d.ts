import { type B2Session } from './b2.js';
/**
 * Where Transformers.js reads model files from B2. `remoteHost` and `token` are secret-adjacent
 * (they name the bucket, the token is a bearer credential): never print them.
 */
export interface B2ModelSource {
    /** Value for `env.remoteHost`: `<download origin>/file/<bucket>/<prefix>models/` or the public base. */
    remoteHost: string;
    /** Value for `env.remotePathTemplate`. */
    remotePathTemplate: string;
    /** B2 download authorization token for one revision prefix; absent for a public bucket. */
    token: string | undefined;
    /** When the token stops working (ISO time), if there is one. */
    expiresAt: string | undefined;
}
/** Subset of Transformers.js `env` this sample changes. */
export interface TransformersEnv {
    remoteHost: string;
    remotePathTemplate: string;
    allowLocalModels: boolean;
    allowRemoteModels: boolean;
    useFSCache: boolean;
    useBrowserCache: boolean;
    cacheDir: string | null;
    fetch: (input: string | URL, init?: any) => Promise<any>;
}
/**
 * Where Transformers.js keeps downloaded files in Node. Transformers.js 4.3.2 hands ONNX
 * weights to onnxruntime-node only through its filesystem cache, so the cache stays on; pass a
 * new empty directory to prove every file comes from the remote host, or a long-lived one to
 * reuse downloads across runs.
 */
export interface CacheOptions {
    cacheDir?: string;
}
/**
 * Builds the model source for one pinned revision. For a private bucket it asks B2 for a
 * download authorization scoped to that revision's prefix only, valid for `ttlSeconds`.
 */
export declare function createModelSource(session: B2Session, options: {
    prefix: string;
    model: string;
    revision: string;
    publicUrlBase?: string | undefined;
    ttlSeconds?: number;
}): Promise<B2ModelSource>;
export interface AppliedSource {
    /** Paths (relative to `remoteHost`) Transformers.js requested from B2, with their HTTP status. */
    requests: Array<{
        path: string;
        status: number;
    }>;
    /** Any request that went somewhere other than B2 (should stay empty). */
    otherHosts: string[];
    /** Puts back the env values that were there before. */
    restore(): void;
}
/**
 * Points Transformers.js at B2 through its documented settings: `env.remoteHost`,
 * `env.remotePathTemplate` and `env.fetch`. The fetch wrapper adds this sample's user agent
 * and, for a private bucket, the download token as an `Authorization` header, only on
 * requests to `remoteHost`; any other host is recorded in `otherHosts`. Local model folders
 * are turned off.
 */
export declare function useB2Models(env: TransformersEnv, source: B2ModelSource, options?: CacheOptions): AppliedSource;
/**
 * Settings that load the same pinned revision straight from the Hugging Face Hub, for
 * comparison. The hash is written into the path template for the reason in `remotePathTemplate`.
 */
export declare function useHubModels(env: TransformersEnv, revision: string, options?: CacheOptions): AppliedSource;
