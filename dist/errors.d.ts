/**
 * Errors callers can tell apart by class and by `code`. Messages never contain credentials,
 * tokens, signed URLs or bucket names.
 */
export type ErrorCode = 'CONFIG' | 'USAGE' | 'ACCESS_DENIED' | 'NOT_FOUND' | 'CHECKSUM' | 'HUB' | 'B2' | 'MODEL';
export declare class ModelHostingError extends Error {
    readonly code: ErrorCode;
    /** Process exit code the CLI uses for this error. */
    readonly exitCode: number;
    constructor(code: ErrorCode, message: string, exitCode: number);
}
/** Missing or invalid configuration: a `B2_*` variable, an option, a model id. */
export declare class ConfigError extends ModelHostingError {
    constructor(message: string);
}
/** B2 refused the request for this prefix (wrong key, wrong prefix, missing capability). */
export declare class AccessDeniedError extends ModelHostingError {
    constructor(prefix: string, action: string);
}
/** A model revision, manifest or file is not in B2 (or not on the Hub). */
export declare class NotFoundError extends ModelHostingError {
    constructor(message: string);
}
/** A file's bytes do not match the manifest or the Hub's recorded hash. */
export declare class ChecksumError extends ModelHostingError {
    constructor(message: string);
}
/** The Hugging Face Hub could not be reached or returned something unexpected. */
export declare class HubError extends ModelHostingError {
    constructor(message: string);
}
/** Any other B2 failure (network, service unavailable after retries). */
export declare class B2Error extends ModelHostingError {
    constructor(message: string);
}
/** Transformers.js loaded the files but could not run the model the way this sample uses it. */
export declare class ModelLoadError extends ModelHostingError {
    constructor(message: string);
}
