# Transformers.js self-hosted models on Backblaze B2

Self-host Transformers.js models: this TypeScript library and CLI copy a pinned model revision
from the Hugging Face Hub to your bucket, write a manifest with a SHA-256 checksum for every file,
and set `env.remoteHost` and `env.remotePathTemplate` so Transformers.js loads the ONNX model from
your bucket in Node and in the browser. It stores the model files and the manifest in [Backblaze B2 Cloud Storage](https://www.backblaze.com/sign-up/ai-cloud-storage?utm_source=github&utm_medium=referral&utm_campaign=ai_artifacts&utm_content=b2ai-transformersjs-model-hosting) through the official [`@backblaze-labs/b2-sdk`](https://github.com/backblaze-labs/b2-sdk-typescript).

## Example output

`upload` copies the 7 files of the default model, the sentence-embedding model [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9)
(Apache-2.0, an ONNX export of `sentence-transformers/all-MiniLM-L6-v2`) at commit
`751bff37182d3f1213fa05d7196b954e230abad9`, with its 8-bit ONNX weights (23.9 MB), to
`<prefix>models/Xenova/all-MiniLM-L6-v2/<revision>/` and writes `manifest.json` last. `run` then
loads the model from B2 with Transformers.js on the CPU and embeds the input texts. Output similar
to (illustrative):

```text
Loaded Xenova/all-MiniLM-L6-v2 @ 751bff37182d (q8) from B2 in 3449 ms, 4 files: config.json, tokenizer_config.json, tokenizer.json, onnx/model_quantized.onnx
Embedded 2 texts in 4 ms: 384 dimensions each
  [-0.0507, -0.0644, -0.1202, -0.0056, ...]  Backblaze B2 stores the model files.
  [-0.1065, 0.0032, -0.0026, 0.0504, ...]  Transformers.js loads them in Node.
Cosine similarity of the first two texts: 0.1455
Output digest (sha256 of the float32 embeddings): 597ee5e6be95…
```

Correctness evidence, from the tests against a real bucket (`npm test`):

- `verify` downloads every file back with the SDK: all 7 match the manifest's size and SHA-256.
- `compare` loads the same revision from B2 and from the Hub in separate processes, each with an
  empty cache: the embeddings are bit-identical (same SHA-256 digest of the float32 output).
- The browser example hashes each model file it downloads in full from B2 and stops if one does
  not match the manifest or comes from elsewhere.

Measured on an Apple M5 Pro laptop (48 GB): loading the model from B2
took 3 to 10 seconds in Node across runs, about 9 seconds in headless Chrome (WebAssembly), and
embedding a few sentences took milliseconds. Load time is mostly the 23.9 MB download.

## Why Backblaze B2

Your app decides which model revision ships: the files sit in your bucket next to your other
assets, under a path that names the exact commit, and a manifest proves they are unchanged.
Users download the model from B2 instead of the Hub, so a model update on the Hub or a Hub outage
never changes or breaks what your app loads. A private bucket works too: the sample gives
Transformers.js a short-lived download token that can read only that one revision.

## Quick start

You need Node.js 22.12 or later, a Backblaze B2 bucket and the application key in
[docs/setup-b2.md](docs/setup-b2.md), which shows how to create them. `b2-model-hosting` is the
command-line tool this repo ships (source in `src/cli.ts`); it is not part of the official B2 CLI.
It reads the variables in [.env.example](.env.example) from the environment or from a `.env` in
the current directory.

The first command installs `b2-model-hosting` globally from this repo. `upload` downloads the
pinned revision from the Hub itself (there is no separate download step), checks each file
against the Hub's hash and writes it under `$B2_SAMPLE_ROOT` in your bucket. `run` loads the model
from there and embeds two sample texts.

```bash
npm install --global github:backblaze-b2-samples/transformersjs-b2-model-hosting
b2-model-hosting upload --prefix "$B2_SAMPLE_ROOT"
b2-model-hosting run --prefix "$B2_SAMPLE_ROOT" --show-manifest
```

It produces the [example output](#example-output). Step by step, with the test inputs in
`examples/`, including the browser example: [docs/walkthrough.md](docs/walkthrough.md).

`remove` deletes every file version under the revision's folder, manifest first, and nothing else:

```bash
b2-model-hosting remove --prefix "$B2_SAMPLE_ROOT"
```

In your own app, the library does the same in a few lines:

```ts
import { env, pipeline } from '@huggingface/transformers'
import { createModelSource, loadConfig, openB2, useB2Models } from 'transformersjs-model-hosting'

const session = await openB2(loadConfig())
const source = await createModelSource(session, { prefix: 'my-app/', model: 'Xenova/all-MiniLM-L6-v2', revision: '751bff37182d3f1213fa05d7196b954e230abad9' })
useB2Models(env as any, source, { cacheDir: './.cache/models' })
const extractor = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2', { revision: '751bff37182d3f1213fa05d7196b954e230abad9', dtype: 'q8' })
```

## When to use it

- You ship Transformers.js in a web or Node app and want to pin the exact model files it loads.
- You want model files under your own storage, access rules and retention, next to your app's
  assets, with checksums you can audit.
- You serve users who cannot reach the Hugging Face Hub.

Use the Hub directly while you are still picking a model, and a Hub-compatible mirror (such as
the [`b2-hf-model-mirror`](https://github.com/backblaze-b2-samples/b2-hf-model-mirror) sample) when Python clients need the Hub's API, not only its files.

## Limits

- Public, ungated Hub models that already have Transformers.js ONNX weights under `onnx/`. It does
  not convert models to ONNX.
- `run`, `compare` and the browser example run sentence-embedding models only: a
  feature-extraction pipeline, mean pooling (`--pooling cls` for CLS-pooled models) and L2
  normalization. `upload`, `verify` and `remove` work for any such model repo; other tasks
  (classification, generation) need a change in `src/inference.ts`.
- One dtype per revision folder (`--dtype`, default `q8`), plus the repo's root files. For
  another dtype of the same revision, upload to another `--prefix`.
- The revision is written into `env.remotePathTemplate` (`{model}/<commit>/`): Transformers.js
  4.3.2 requests some files at revision `main` even when you pass `revision`, so a `{revision}`
  placeholder would miss the pinned folder. One template serves one revision at a time.
- Transformers.js 4.3.2 hands ONNX weights to onnxruntime-node only through its filesystem cache,
  so Node always uses a cache folder; the CLI uses a new temporary one per run.
- The browser example needs a CORS rule on the bucket, which a bucket admin adds
  ([docs/setup-b2.md](docs/setup-b2.md#cors-for-the-browser-example)). Browsers do not let pages
  set `User-Agent`, so only Node requests carry the sample's user agent.
- The browser example's download token lasts one hour by default (`--token-ttl`): restart
  `b2-model-hosting browser` after that for a new one.
- No CDN setup and no server-side GPU inference: Node runs on the CPU.

## FAQ

**What does it need to run?**
Node.js 22.12 or later and a B2 bucket with one application key. Inference runs on the CPU; the
browser example can use WebGPU when the browser supports it.

**Can I use my own model?**
Yes, a sentence-embedding model with Transformers.js ONNX weights: pass `--model owner/name` and
`--revision`, a branch or tag that `upload` pins to a commit and prints, then the same `--model`
and `--revision` to the other commands. Use `--pooling cls` if the model card says CLS pooling.

**Does it work with a public bucket?**
Yes. Set `B2_PUBLIC_URL_BASE` and Transformers.js reads the files without a token.

**Why does `run` say access denied?**
The key was created for a different prefix than the one you pass, or `B2_SAMPLE_ROOT` is not
exported in this terminal. See [If it does not work](docs/setup-b2.md#if-it-does-not-work).

## Docs and license

- [docs/commands.md](docs/commands.md): every command, and other ways to install.
- [docs/setup-b2.md](docs/setup-b2.md): the bucket, the key and the CORS rule.
- [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md): the model and dependency licenses.

MIT, see [LICENSE](LICENSE).
