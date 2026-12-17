# Third-party notices

This repository's own code is MIT-licensed (see [LICENSE](LICENSE)). It ships no model weights,
datasets or media; the model below is downloaded from the Hugging Face Hub when you run `upload`
or `compare`, under its own license.

## Model

| Model | Revision | License | Source |
|---|---|---|---|
| `Xenova/all-MiniLM-L6-v2` (ONNX export used by default) | `751bff37182d3f1213fa05d7196b954e230abad9` | Apache-2.0 | https://huggingface.co/Xenova/all-MiniLM-L6-v2 |
| `sentence-transformers/all-MiniLM-L6-v2` (the model it was exported from) | n/a | Apache-2.0 | https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2 |

Any other model you pass with `--model` keeps its own license; `upload` records the license the
Hub reports in the manifest.

## Dependencies

Installed by npm or pnpm from the npm registry, not vendored here.

| Package | License | Source |
|---|---|---|
| `@backblaze-labs/b2-sdk` | MIT | https://github.com/backblaze-labs/b2-sdk-typescript |
| `@huggingface/transformers` (Transformers.js) | Apache-2.0 | https://github.com/huggingface/transformers.js |
| `@huggingface/tokenizers`, `@huggingface/jinja` | Apache-2.0, MIT | https://github.com/huggingface/tokenizers.js, https://github.com/huggingface/huggingface.js |
| `onnxruntime-node`, `onnxruntime-web`, `onnxruntime-common` | MIT | https://github.com/microsoft/onnxruntime |
| `sharp` and its platform package `@img/sharp-<platform>` | Apache-2.0 | https://github.com/lovell/sharp |
| `@img/sharp-libvips-<platform>` (prebuilt libvips, installed with `sharp` as a Transformers.js dependency; this sample does not process images) | **LGPL-3.0-or-later** | https://github.com/lovell/sharp-libvips |
| `protobufjs` and `@protobufjs/*` | BSD-3-Clause | https://github.com/protobufjs/protobuf.js |

The browser example loads `@huggingface/transformers@4.3.2` from the jsDelivr CDN
(https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/), which in turn loads the
onnxruntime-web WebAssembly files from the same CDN. Its page inlines four Lucide icons (hard-drive,
message-square, download, sparkles) from `lucide-static@0.563.0`, ISC license,
https://github.com/lucide-icons/lucide.

The remaining transitive dependencies are MIT, ISC, Apache-2.0, BSD-3-Clause or
MIT OR CC0-1.0; `pnpm licenses list --prod` lists them all.
