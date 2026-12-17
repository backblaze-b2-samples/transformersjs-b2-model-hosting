# Commands

## Install

The README installs `b2-model-hosting` globally with `npm install --global github:backblaze-b2-samples/transformersjs-b2-model-hosting`. Other ways:

- Try it without installing: `npx --yes github:backblaze-b2-samples/transformersjs-b2-model-hosting -h`.
- From a clone, `make setup` then `make install` installs the same command from your checkout;
  `node dist/cli.js` runs it without installing.
- As a library in your app: `npm install github:backblaze-b2-samples/transformersjs-b2-model-hosting`,
  then import from `transformersjs-model-hosting`, the package name (see `src/index.ts`).

## Reference

Every command except `upload` needs `--prefix`, the same root prefix the revision was uploaded to.
`--model` and `--revision` default to `Xenova/all-MiniLM-L6-v2` at commit
`751bff37182d3f1213fa05d7196b954e230abad9`.

| Command | What it does |
|---|---|
| `b2-model-hosting upload` | Pins `--revision` to a commit, copies the root files and the `--dtype` ONNX weights from the Hub to `<prefix>models/<model>/<revision>/`, checking each against the Hub's hash, then writes `manifest.json` |
| `b2-model-hosting verify` | Lists the revision's files in B2, downloads each and compares its size and SHA-256 with the manifest; prints `PASS` or `FAIL` |
| `b2-model-hosting run` | Loads the model from B2 with Transformers.js on the CPU and embeds the texts given as arguments or in `--text-file` (one per line); `--show-manifest` prints the manifest, `--json` prints the result as JSON, `--source hub` loads from the Hub instead |
| `b2-model-hosting compare` | Runs the same inference with the model loaded from B2 and from the Hub, each in its own process with an empty cache; prints `PASS` when the outputs are bit-identical |
| `b2-model-hosting browser` | Serves the browser example on `http://localhost:8080` (`--port`) with a token for the revision that lasts `--token-ttl` seconds (restart it after that); needs the bucket's CORS rule |
| `b2-model-hosting remove` | Deletes every file version under the revision's folder, manifest first |

| Option | Meaning |
|---|---|
| `--prefix P` | Root prefix in the bucket; `upload` defaults to `transformersjs-b2-model-hosting/<UTC timestamp>/` and prints it |
| `--model M` | Hub model id, `owner/name` |
| `--revision R` | Commit hash; `upload` also accepts a branch or tag and prints the commit it pinned |
| `--dtype D` | `upload`: weights to copy; `run --source hub`: weights to load (a B2 run uses the manifest's): `fp32`, `fp16`, `q8` (default), `int8`, `uint8`, `q4`, `q4f16`, `bnb4` |
| `--token-ttl N` | Seconds a private-bucket download token stays valid (default 3600) |
| `--pooling P` | `run`, `compare` and `browser`: `mean` (default) or `cls` sentence-embedding pooling; outputs are always L2-normalized |

## Make targets

| Target | What it does |
|---|---|
| `make setup` | Installs dependencies with the pinned pnpm and builds `dist/` |
| `make test` | Typecheck and offline tests (no B2 credentials) |
| `make test-live` | All tests, including uploading, loading and cleaning up against real B2 and the Hub; `npm test` does the same with only Node installed |
| `make demo PREFIX=<prefix>/` | `upload`, then one inference that prints the manifest (`npm run demo -- --prefix <prefix>/` runs the second part alone) |
| `make browser PREFIX=<prefix>/` | `browser` for the default revision |
| `make clean-b2 PREFIX=<prefix>/` | `remove` for the default revision |

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Success |
| 1 | `compare` found different outputs, or an unexpected failure |
| 2 | Usage or configuration error (a missing `B2_*` variable, a bad option, model id or prefix) |
| 3 | B2 refused access to the prefix |
| 4 | Not found (no manifest under the prefix, an unknown model or revision on the Hub) |
| 5 | A checksum did not match (`verify` `FAIL`, or a Hub file that does not match its hash) |
| 6 | The Hub could not be reached |
| 7 | Another B2 failure |
| 8 | Transformers.js could not run the model as a sentence-embedding model |
