# AGENTS.md

Canonical instructions for AI coding agents and people working on
`transformersjs-b2-model-hosting`. `CLAUDE.md` only points here.

## What this is

A TypeScript library and CLI (`b2-model-hosting`) that copy a pinned Hugging Face model revision to
Backblaze B2 with a checksum manifest and point Transformers.js at it with `env.remoteHost` and
`env.remotePathTemplate`, in Node and in the browser.

- Entrypoints: `src/cli.ts` (the `b2-model-hosting` command), `src/index.ts` (library exports),
  `examples/browser/` (browser example served by `b2-model-hosting browser`).
- Extension points: a new command in `src/cli.ts` (`main`'s command table); another task than
  feature extraction in `src/inference.ts` (`embed`); other files to copy in `src/hub.ts`
  (`selectFiles`); manifest fields in `src/manifest.ts` (`Manifest`, `parseManifest`).

## Commands

| Purpose | Command | Needs B2 credentials |
|---|---|---|
| Setup | `make setup` | No |
| Offline tests | `make test` | No |
| Demo against real B2 | `make demo PREFIX=<prefix>/` | Yes |
| Cleanup | `make clean-b2 PREFIX=<prefix>/` | Yes |

`npm test` (or `make test-live`) runs the offline tests plus `test/live.test.ts` against real B2 and the Hub (skipped
when the `B2_*` variables are missing); `LIVE_TEST_PREFIX` sets its root prefix.

## B2 integration

- `@backblaze-labs/b2-sdk` over the B2 native API, as the card requires (upload,
  download, listFileNames, plus download authorization and delete for tokens and cleanup). Every
  storage client sets the user agent `b2ai-transformersjs-model-hosting` where it is constructed:
  the SDK client in `src/b2.ts` (`openB2`, `USER_AGENT`), and the requests Transformers.js makes
  to B2 in `src/transformers.ts` (`useB2Models`, its `env.fetch` wrapper). `test/user-agent.test.ts`
  and `test/transformers.test.ts` fail if either loses it.
- Configuration comes only from the environment or `.env`, under `B2_APPLICATION_KEY_ID`,
  `B2_APPLICATION_KEY`, `B2_BUCKET_NAME`, `B2_REGION` and `B2_PUBLIC_URL_BASE`, with no aliases.
- Every key goes under a prefix given at run time (`--prefix`), by default
  `transformersjs-b2-model-hosting/<UTC timestamp>/` for `upload`. Files go to
  `<prefix>models/<model>/<revision>/`, `manifest.json` last. The demo and tests against real B2
  take a new prefix per run and clean up only the exact keys that run wrote. No bucket,
  lifecycle, CORS or key changes.
- Private buckets: `createModelSource` asks B2 for a download token scoped to one revision's prefix
  (`--token-ttl`, default 3600 seconds); Node sends it as an `Authorization` header, the browser
  example as the `Authorization` query parameter.

## Conventions

- Credentials, bucket names, account and bucket ids, tokens and signed URLs never reach output,
  logs or commits. `.env` and `.local/` stay gitignored. `B2ModelSource.remoteHost` names the
  bucket and `token` is a bearer credential: never print either.
- Keep the user informed: a command that does work prints at once (`--help`, `--version`,
  usage and validation errors print only their own text); announce each step that may take
  over 10 seconds (what it does, size or duration if known); show n of N, bytes or percent
  when the total is known; progress goes to stderr and animates only on a terminal.
- Missing prerequisites, invalid configuration and external failures give short, actionable,
  secret-safe errors that callers can tell apart (`src/errors.ts`, one exit code per class). An
  error or interrupted run leaves the sample usable: an interrupted upload writes no manifest.
- Untrusted input stays checked: Hub files must match the Hub's recorded hash before upload,
  model ids, prefixes and manifest paths cannot escape their folder, and a manifest read from B2
  is validated before use (negative tests in `test/hub.test.ts`, `test/layout.test.ts`,
  `test/manifest.test.ts`). ONNX loading stays in onnxruntime; nothing executes model code.
- Transformers.js 4.3.2 quirks the code depends on: the pinned hash is written into
  `env.remotePathTemplate` (`layout.ts`, `remotePathTemplate`) because some requests ignore the
  `revision` option, and Node keeps the filesystem cache on because ONNX weights load through it.
