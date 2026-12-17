/** Default root prefix: named after the sample, with a fresh UTC timestamp. */
export declare function defaultPrefix(now?: Date): string;
/** A Hub model id: `owner/name`, plain URL-safe segments, no `..`. */
export declare function checkModelId(model: string): string;
/** A pinned revision is a full 40-character commit hash. */
export declare function isCommitHash(revision: string): boolean;
export declare function checkRevision(revision: string): string;
/** Root prefix: relative, slash-separated, ending in `/`, no `..` or empty segments. */
export declare function normalizePrefix(prefix: string): string;
/** A file path inside a model repo, as the Hub lists it: no absolute paths or `..`. */
export declare function checkRepoPath(path: string): string;
/** Where Transformers.js finds models: `<prefix>models/`. Its path template adds `{model}/{revision}/`. */
export declare function modelsRoot(prefix: string): string;
/** `<prefix>models/<model>/<revision>/`: every file of one pinned revision lives here. */
export declare function revisionPrefix(prefix: string, model: string, revision: string): string;
export declare const MANIFEST_NAME = "manifest.json";
/**
 * The path template Transformers.js fills in after `env.remoteHost`, with the pinned commit
 * hash written in. Transformers.js 4.3.2 requests some files (the pipeline's config.json
 * pre-read, the tokenizer probe) at revision `main` even when `revision` is passed, so a
 * `{revision}` placeholder would send those requests to a folder that does not exist.
 */
export declare function remotePathTemplate(revision: string): string;
