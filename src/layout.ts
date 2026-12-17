import { ConfigError } from './errors.js'

/** Default root prefix: named after the sample, with a fresh UTC timestamp. */
export function defaultPrefix(now = new Date()): string {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z')
  return `transformersjs-b2-model-hosting/${stamp}/`
}

const SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/

/** A Hub model id: `owner/name`, plain URL-safe segments, no `..`. */
export function checkModelId(model: string): string {
  const parts = model.split('/')
  if (parts.length !== 2 || !parts.every((p) => SEGMENT.test(p) && !p.includes('..'))) {
    throw new ConfigError(`Model id "${model}" must look like owner/name (letters, digits, . _ -).`)
  }
  return model
}

/** A pinned revision is a full 40-character commit hash. */
export function isCommitHash(revision: string): boolean {
  return /^[0-9a-f]{40}$/.test(revision)
}

export function checkRevision(revision: string): string {
  if (!isCommitHash(revision)) {
    throw new ConfigError(
      `Revision "${revision}" is not a pinned commit hash (40 hex characters). ` +
        'Run upload with a branch or tag to resolve it, then use the hash it prints.',
    )
  }
  return revision
}

/** Root prefix: relative, slash-separated, ending in `/`, no `..` or empty segments. */
export function normalizePrefix(prefix: string): string {
  const p = prefix.trim()
  const withSlash = p.endsWith('/') ? p : `${p}/`
  const segments = withSlash.slice(0, -1).split('/')
  // Letters, digits and . _ - only: the prefix becomes part of the URL Transformers.js requests.
  if (!p || p.startsWith('/') || segments.some((s) => !s || s === '.' || s === '..' || !/^[A-Za-z0-9._-]+$/.test(s))) {
    throw new ConfigError(`Prefix "${prefix}" must be a relative path of letters, digits, . _ - and /, such as my-app/models-root/.`)
  }
  return withSlash
}

/** A file path inside a model repo, as the Hub lists it: no absolute paths or `..`. */
export function checkRepoPath(path: string): string {
  const segments = path.split('/')
  if (!path || path.startsWith('/') || segments.some((s) => !s || s === '.' || s === '..' || /[\u0000-\u001f\\]/.test(s))) {
    throw new ConfigError(`Refusing unsafe file path "${path}" from the model repo.`)
  }
  return path
}

/** Where Transformers.js finds models: `<prefix>models/`. Its path template adds `{model}/{revision}/`. */
export function modelsRoot(prefix: string): string {
  return `${normalizePrefix(prefix)}models/`
}

/** `<prefix>models/<model>/<revision>/`: every file of one pinned revision lives here. */
export function revisionPrefix(prefix: string, model: string, revision: string): string {
  return `${modelsRoot(prefix)}${checkModelId(model)}/${checkRevision(revision)}/`
}

export const MANIFEST_NAME = 'manifest.json'

/**
 * The path template Transformers.js fills in after `env.remoteHost`, with the pinned commit
 * hash written in. Transformers.js 4.3.2 requests some files (the pipeline's config.json
 * pre-read, the tokenizer probe) at revision `main` even when `revision` is passed, so a
 * `{revision}` placeholder would send those requests to a folder that does not exist.
 */
export function remotePathTemplate(revision: string): string {
  return `{model}/${checkRevision(revision)}/`
}
