# Walkthrough

This walkthrough hosts the default model, [`Xenova/all-MiniLM-L6-v2`](https://huggingface.co/Xenova/all-MiniLM-L6-v2/tree/751bff37182d3f1213fa05d7196b954e230abad9)
(Apache-2.0) at commit `751bff37182d3f1213fa05d7196b954e230abad9`, in your bucket, checks it, loads
it with Transformers.js in Node and in the browser, and removes it. The test input is
`examples/sentences.txt`: four short sentences, three about this workflow and one unrelated.

## 1. Set up

The repo ships its own command-line tool, `b2-model-hosting` (source in `src/cli.ts`, built to
`dist/cli.js`). It does every step below: `upload` downloads the pinned model from the Hugging Face
Hub and copies it to your bucket, `verify`, `run` and `compare` check and use it, `browser` serves
the browser example, and `remove` deletes it. `make install` puts the command on your PATH; to skip
that, run `node dist/cli.js` from the repo folder wherever this page says `b2-model-hosting`.

Clone the repo, install its dependencies (npm runs the pinned pnpm, then builds `dist/`) and
install the command. Create the bucket and key first, and keep
`B2_SAMPLE_ROOT` exported: [setup-b2.md](setup-b2.md).

```bash
git clone https://github.com/backblaze-b2-samples/transformersjs-b2-model-hosting
cd transformersjs-b2-model-hosting
make setup
make install
cp .env.example .env
```

Then open `.env` and fill in the key ID, the key, the bucket name and the region.

**Expected:**

**In the terminal:**

- `make setup` ends without errors and `b2-model-hosting --version` (or, without `make install`,
  `node dist/cli.js --version`) prints a version number.

**On disk:**

- `dist/cli.js` exists, and `.env` holds your values (it is gitignored).

If a command fails, see [If it does not work](setup-b2.md#if-it-does-not-work).

## 2. Upload the pinned revision

`upload` asks the Hub for the commit's file list, downloads the repo's root files and the 8-bit
ONNX weights (`--dtype q8`, 23.9 MB in all), checks each against the hash the Hub records, uploads it
with the B2 SDK and writes `manifest.json` last.

```bash
b2-model-hosting upload --prefix "$B2_SAMPLE_ROOT"
```

**Expected:**

**In the terminal:**

- Each of the 7 files is announced with its position out of 7 and its size, then the manifest
  is written.
- The last lines name the folder it uploaded to and the pinned revision `751bff3…`.

**In B2:**

- Under `<prefix>models/Xenova/all-MiniLM-L6-v2/751bff37182d3f1213fa05d7196b954e230abad9/` there
  are `config.json`, `tokenizer.json`, `tokenizer_config.json`, `special_tokens_map.json`,
  `vocab.txt`, `README.md`, `onnx/model_quantized.onnx` and `manifest.json`.

## 3. Check every file against the manifest

`verify` lists the revision's files in B2, downloads each one with the SDK and compares its size and
SHA-256 with the manifest.

```bash
b2-model-hosting verify --prefix "$B2_SAMPLE_ROOT"
```

**Expected:**

- One `ok` line per file, each with its SHA-256, and a final `PASS` for all 7 files.

## 4. Load the model from B2 in Node

`run` creates a download token that can read only this revision's folder, sets `env.remoteHost`,
`env.remotePathTemplate` and `env.fetch`, and lets Transformers.js load the model from B2 into a new
temporary cache. It embeds each line of the test input on the CPU and prints the manifest.

```bash
b2-model-hosting run --prefix "$B2_SAMPLE_ROOT" --text-file examples/sentences.txt --show-manifest
```

**Expected:**

**In the terminal:**

- It says it loaded the model from B2 and names the 4 files it downloaded: `config.json`,
  `tokenizer_config.json`, `tokenizer.json` and `onnx/model_quantized.onnx`.
- It embedded 4 texts with 384 dimensions each, one line per sentence.
- The cosine similarity of the first two sentences, both about this workflow, is positive.
- The manifest lists the model, the revision, dtype `q8`, license `apache-2.0` and the 7 files.

## 5. Compare with the Hub

`compare` runs the same inference twice, each in its own process with an empty cache: once with
the model loaded from B2, once with the same revision loaded from the Hub.

```bash
b2-model-hosting compare --prefix "$B2_SAMPLE_ROOT" --text-file examples/sentences.txt
```

**Expected:**

- Both runs loaded 4 files and print the same digest.
- The last line is `PASS`: the outputs are bit-identical.

## 6. Load the model from B2 in the browser

This step needs the bucket's CORS rule for `http://localhost:8080`
([setup-b2.md](setup-b2.md#cors-for-the-browser-example)). `browser` serves
`examples/browser/` on that origin with a download token for this revision that expires after an
hour; the page loads Transformers.js 4.3.2 from the jsDelivr CDN. Once the token expires, B2
refuses the page's requests: stop the server and start it again for a new token, or start it with
`--token-ttl <seconds>` for a longer session.

```bash
b2-model-hosting browser --prefix "$B2_SAMPLE_ROOT"
```

Open `http://localhost:8080`, click **Load the model from B2 and embed**, and stop the server with
Ctrl+C when you are done. Turn on **Use WebGPU** first to try WebGPU in a browser that supports it.

**Expected:**

**In the terminal:**

- It prints the page address, when the token expires, and that you restart it after that.

**In the app:**

- The status turns green and says every model file came from B2 and matched the manifest.
- Under Files loaded from B2, four `ok` lines: `config.json`, `tokenizer_config.json`,
  `tokenizer.json` and `onnx/model_quantized.onnx`.
- Under Result, 2 vectors of 384 dimensions, one line per text, and a cosine similarity.

## 7. Clean up

`remove` deletes every file version under the revision's folder, the manifest first.

```bash
b2-model-hosting remove --prefix "$B2_SAMPLE_ROOT"
```

**Expected:**

**In the terminal:**

- It deletes 8 file versions, numbered, starting with `manifest.json`.

**In B2:**

- The revision's folder under `<prefix>models/` is empty, and `verify` now says there is no
  manifest under this prefix.
