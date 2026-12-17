/**
 * Errors callers can tell apart by class and by `code`. Messages never contain credentials,
 * tokens, signed URLs or bucket names.
 */
export type ErrorCode =
  | 'CONFIG'
  | 'USAGE'
  | 'ACCESS_DENIED'
  | 'NOT_FOUND'
  | 'CHECKSUM'
  | 'HUB'
  | 'B2'
  | 'MODEL'

export class ModelHostingError extends Error {
  readonly code: ErrorCode
  /** Process exit code the CLI uses for this error. */
  readonly exitCode: number

  constructor(code: ErrorCode, message: string, exitCode: number) {
    super(message)
    this.name = new.target.name
    this.code = code
    this.exitCode = exitCode
  }
}

/** Missing or invalid configuration: a `B2_*` variable, an option, a model id. */
export class ConfigError extends ModelHostingError {
  constructor(message: string) {
    super('CONFIG', message, 2)
  }
}

/** B2 refused the request for this prefix (wrong key, wrong prefix, missing capability). */
export class AccessDeniedError extends ModelHostingError {
  constructor(prefix: string, action: string) {
    super(
      'ACCESS_DENIED',
      `B2 refused to ${action} under "${prefix}" (AccessDenied). The key must be created for this ` +
        'bucket and a prefix that contains it, with the capabilities in docs/setup-b2.md. ' +
        'See docs/setup-b2.md#if-it-does-not-work',
      3,
    )
  }
}

/** A model revision, manifest or file is not in B2 (or not on the Hub). */
export class NotFoundError extends ModelHostingError {
  constructor(message: string) {
    super('NOT_FOUND', message, 4)
  }
}

/** A file's bytes do not match the manifest or the Hub's recorded hash. */
export class ChecksumError extends ModelHostingError {
  constructor(message: string) {
    super('CHECKSUM', message, 5)
  }
}

/** The Hugging Face Hub could not be reached or returned something unexpected. */
export class HubError extends ModelHostingError {
  constructor(message: string) {
    super('HUB', message, 6)
  }
}

/** Any other B2 failure (network, service unavailable after retries). */
export class B2Error extends ModelHostingError {
  constructor(message: string) {
    super('B2', message, 7)
  }
}

/** Transformers.js loaded the files but could not run the model the way this sample uses it. */
export class ModelLoadError extends ModelHostingError {
  constructor(message: string) {
    super('MODEL', message, 8)
  }
}
