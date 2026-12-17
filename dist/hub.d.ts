import type { Reporter } from './progress.js';
export declare const HUB = "https://huggingface.co";
/** Transformers.js dtype → ONNX file suffix (from its DEFAULT_DTYPE_SUFFIX_MAPPING). */
export declare const DTYPE_SUFFIX: Readonly<Record<string, string>>;
export interface HubFile {
    path: string;
    size: number;
    /** sha256 of the content for LFS files, as the Hub records it. */
    lfsSha256: string | undefined;
    /** Git blob id (sha1 of `blob <size>\0<content>`) for files stored in git. */
    gitOid: string;
}
export interface HubRevision {
    model: string;
    revision: string;
    license: string;
    files: HubFile[];
}
type FetchLike = typeof fetch;
/** Resolves a branch, tag or hash to the commit hash and reads the license. */
export declare function resolveRevision(model: string, revision: string, fetchImpl?: FetchLike): Promise<{
    revision: string;
    license: string;
}>;
/** Lists every file of a pinned revision with its size and recorded hash. */
export declare function listRevisionFiles(model: string, revision: string, fetchImpl?: FetchLike): Promise<HubFile[]>;
/**
 * The files Transformers.js needs for one dtype: the root configuration and tokenizer files
 * (no dotfiles) plus `onnx/model<suffix>.onnx` and any external-data shards next to it.
 */
export declare function selectFiles(files: HubFile[], dtype: string): HubFile[];
/**
 * Downloads one file of the pinned revision to `dest`, verifying it against the hash the Hub
 * records (sha256 for LFS files, the git blob id otherwise). Returns the content's sha256.
 */
export declare function downloadHubFile(model: string, revision: string, file: HubFile, dest: string, reporter: Reporter, fetchImpl?: FetchLike): Promise<string>;
export {};
