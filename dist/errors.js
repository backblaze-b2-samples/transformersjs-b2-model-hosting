export class ModelHostingError extends Error {
    code;
    /** Process exit code the CLI uses for this error. */
    exitCode;
    constructor(code, message, exitCode) {
        super(message);
        this.name = new.target.name;
        this.code = code;
        this.exitCode = exitCode;
    }
}
/** Missing or invalid configuration: a `B2_*` variable, an option, a model id. */
export class ConfigError extends ModelHostingError {
    constructor(message) {
        super('CONFIG', message, 2);
    }
}
/** B2 refused the request for this prefix (wrong key, wrong prefix, missing capability). */
export class AccessDeniedError extends ModelHostingError {
    constructor(prefix, action) {
        super('ACCESS_DENIED', `B2 refused to ${action} under "${prefix}" (AccessDenied). The key must be created for this ` +
            'bucket and a prefix that contains it, with the capabilities in docs/setup-b2.md. ' +
            'See docs/setup-b2.md#if-it-does-not-work', 3);
    }
}
/** A model revision, manifest or file is not in B2 (or not on the Hub). */
export class NotFoundError extends ModelHostingError {
    constructor(message) {
        super('NOT_FOUND', message, 4);
    }
}
/** A file's bytes do not match the manifest or the Hub's recorded hash. */
export class ChecksumError extends ModelHostingError {
    constructor(message) {
        super('CHECKSUM', message, 5);
    }
}
/** The Hugging Face Hub could not be reached or returned something unexpected. */
export class HubError extends ModelHostingError {
    constructor(message) {
        super('HUB', message, 6);
    }
}
/** Any other B2 failure (network, service unavailable after retries). */
export class B2Error extends ModelHostingError {
    constructor(message) {
        super('B2', message, 7);
    }
}
/** Transformers.js loaded the files but could not run the model the way this sample uses it. */
export class ModelLoadError extends ModelHostingError {
    constructor(message) {
        super('MODEL', message, 8);
    }
}
