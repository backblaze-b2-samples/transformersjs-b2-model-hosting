import type { AppliedSource, TransformersEnv } from './transformers.js';
import { ModelHostingError } from './errors.js';
export interface EmbedResult {
    /** One mean-pooled, L2-normalized sentence embedding per input text. */
    embeddings: number[][];
    /** sha256 of the embeddings' float32 bytes: equal digests mean bit-identical output. */
    digest: string;
    requests: AppliedSource['requests'];
    otherHosts: string[];
    loadMs: number;
    inferMs: number;
}
/** Transformers.js's global `env`, typed with the fields this sample sets. */
export declare const transformersEnv: TransformersEnv;
/** Sentence-embedding pooling: `mean` (sentence-transformers models such as MiniLM) or `cls`. */
export declare const POOLING: readonly ['mean', 'cls'];
export type Pooling = (typeof POOLING)[number];
/**
 * Turns a failure while Transformers.js loads or runs the model into one of this sample's errors,
 * using the HTTP statuses the `env.fetch` wrapper recorded. `where` says what the files came from;
 * `scope` is the B2 prefix the files were read from, named in an access-denied error.
 */
export declare function mapLoadError(err: unknown, applied: Pick<AppliedSource, 'requests' | 'otherHosts'>, where: 'B2' | 'the Hub', scope?: string): ModelHostingError;
/**
 * Loads a feature-extraction pipeline for the pinned revision on CPU, from wherever `apply`
 * points Transformers.js (B2 or the Hub), and embeds `texts` with `pooling` and L2
 * normalization. Without `cacheDir`, downloads go to a new temporary cache that is deleted
 * afterwards, so every file is fetched again.
 */
export declare function embed(texts: string[], options: {
    model: string;
    revision: string;
    dtype: string;
    pooling?: Pooling;
    cacheDir?: string;
    where?: 'B2' | 'the Hub';
    /** B2 prefix of the revision, for error messages. */
    scope?: string;
    apply: (e: TransformersEnv, cache: {
        cacheDir: string;
    }) => AppliedSource;
}): Promise<EmbedResult>;
/** Cosine similarity of two normalized embeddings (their dot product). */
export declare function cosine(a: number[], b: number[]): number;
