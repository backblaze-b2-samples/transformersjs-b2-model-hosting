# Set up Backblaze B2

This sample needs one private bucket and the application key below. Backblaze's docs cover
the generic steps: [Create and Manage Buckets](https://www.backblaze.com/docs/cloud-storage-create-and-manage-buckets),
[Create and Manage App Keys](https://www.backblaze.com/docs/cloud-storage-create-and-manage-app-keys)
and [Install the B2 Command-Line Tool](https://www.backblaze.com/docs/cloud-storage-command-line-tools).

Set the root prefix for this sample's objects before creating the key, and export it again in
each new terminal:

```bash
export B2_SAMPLE_ROOT=transformersjs-b2-model-hosting/my-first-run/
```

**Keys work only for the root prefix they were created for.** If you change `B2_SAMPLE_ROOT`,
B2 refuses the sample's requests with `AccessDenied`: create a new key for the new value.

Below, `<bucket>` is your bucket name.

## Keys

| Variables | Capabilities | File name prefix | Used for |
|---|---|---|---|
| `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY` | `listBuckets`, `listFiles`, `readFiles`, `shareFiles`, `writeFiles`, `deleteFiles` | `$B2_SAMPLE_ROOT` | Finding the bucket, uploading model files and the manifest, listing and downloading them for `verify`, creating the short-lived download token Transformers.js uses, and `remove` |

Copy `.env.example` to `.env` and set the key ID and secret, plus `B2_BUCKET_NAME` and
`B2_REGION` (the part of the bucket's Endpoint between `s3.` and `.backblazeb2.com`, for example
`us-west-004`). Leave `B2_PUBLIC_URL_BASE` unset for a private bucket.

An app that only loads models needs less: `listBuckets`, `listFiles`, `readFiles` and
`shareFiles` are enough for `verify`, `run`, `compare` and `browser`.

## Web console

Create the bucket as **Private**. Then open Application Keys, click Add a New Application Key and
fill in:

### transformersjs-model-hosting

| Field | Value |
|---|---|
| App key name | `transformersjs-model-hosting` |
| Allow Access to Bucket(s) | `<bucket>` |
| Allow List All Bucket Names | off |
| Access type | Read and Write |
| File name prefix | the table's prefix, with your `B2_SAMPLE_ROOT` value |
| Duration (seconds) | optional: the key expires after it |

Click Create New Key and copy the key ID and the secret right away: the console shows the
secret only once.

Backblaze's docs do not say which capabilities each access type grants, so the console cannot be
shown to create exactly the capabilities in the table: create the key with the CLI below for
least privilege. Check a console-made key with `b2 key list --long` and recreate with the CLI
any key that does not match the table.

## B2 CLI

Authorize the CLI with your master application key, once, for this setup only; the sample
itself uses only the key above. In the web console, under B2 Cloud Storage, click Application
Keys: the Master Application Key section has the Generate New Master Application Key button.
The console shows the master key only when it is generated, so use the key ID and key you
saved. **Generating a new master key invalidates the previous one**, so anything still using
the old one stops working.

Run these where `B2_APPLICATION_KEY_ID` and `B2_APPLICATION_KEY` are unset (a new terminal,
not one that loaded this sample's `.env`): the `b2` CLI reads the same variables and would
silently act with the sample's narrow key.

`b2 account authorize` prompts for the key ID and key, which keeps them out of shell history:

```bash
b2 account authorize
```

Create the bucket, once:

```bash
b2 bucket create <bucket> allPrivate
```

Then create the key. The command prints the key ID and the secret, shown only once: copy
both into `.env` right away.

The sample's key, for uploading, checking, loading and removing model revisions under
`$B2_SAMPLE_ROOT`:

```bash
b2 key create --bucket <bucket> --name-prefix "$B2_SAMPLE_ROOT" transformersjs-model-hosting listBuckets,listFiles,readFiles,shareFiles,writeFiles,deleteFiles
```

`b2 key list --long` shows each key's bucket, prefix and capabilities. When setup is done,
`b2 account clear` removes the cached authorization, so the master key is no longer stored on
this machine.

## CORS for the browser example

Only the browser example needs this; Node does not. A bucket admin adds a CORS rule that lets
the page's origin, `http://localhost:8080`, download files. The sample never changes bucket
settings itself.

**`b2 bucket update --cors-rules` replaces every CORS rule on the bucket.** If the bucket already
has rules (`b2 bucket get <bucket>` shows them under `corsRules`), add this rule to that list
instead of running the command as is. In the web console, the same rule is under Buckets, CORS
Rules, "Share everything in this bucket with this one origin" with the origin below and the
B2 native API selected.

```bash
b2 bucket update --cors-rules '[{"corsRuleName":"transformersjs-localhost","allowedOrigins":["http://localhost:8080"],"allowedOperations":["b2_download_file_by_name","s3_get","s3_head"],"allowedHeaders":["range"],"exposeHeaders":["content-length","content-range"],"maxAgeSeconds":3600}]' <bucket>
```

For your own site, use its origin (for example `https://app.example.com`) instead of
`http://localhost:8080`. The `s3_get` and `s3_head` operations matter only when
`B2_PUBLIC_URL_BASE` is an S3-style URL.

## If it does not work

| What you see | Likely cause | What to do |
|---|---|---|
| `B2 refused to ... under "<prefix>" (AccessDenied)` | The prefix the sample uses is not the root the key was created for, `B2_SAMPLE_ROOT` is not exported in this terminal, or the key lacks a capability in the table | Compare `echo "$B2_SAMPLE_ROOT"` with the prefix `b2 key list --long` shows; export the root the key was made for, or create a new key for the new value with every capability in the table |
| `B2 rejected B2_APPLICATION_KEY_ID / B2_APPLICATION_KEY` | In `.env`, a key ID and its secret are swapped, mistyped or from different keys | Copy both values again; if the secret is lost, create the key again, since B2 shows it only once |
| `B2_APPLICATION_KEY_ID is not set` (or another `B2_*` name) | `.env` is not filled in, or the command runs from a folder without it | Copy `.env.example` to `.env`, fill in every variable, and run from that folder |
| `No manifest.json for ... under this prefix` | `run`, `verify` or `browser` got a different `--prefix`, `--model` or `--revision` than `upload` | Pass the values `upload` printed |
| The browser page says its download token expired | `b2-model-hosting browser` gives the page a token that lasts one hour (`--token-ttl`, in seconds); the server was started longer ago than that | Stop the server with Ctrl+C, start it again, and reload the page; for a longer session start it with, for example, `--token-ttl 28800` |
| The browser page says the browser blocked a request to B2 (`Failed to fetch`, `Load failed`) | B2 error responses carry no CORS headers, so a missing CORS rule, a missing model file and an expired token all look like a blocked request | Run `b2-model-hosting verify` with the same `--prefix` to check the files are there; add the rule in [CORS for the browser example](#cors-for-the-browser-example) and open the page at the exact origin it allows; restart the server if it has run longer than its token lasts |
| The `b2` CLI is refused, or acts with an unexpected key | `B2_APPLICATION_KEY_ID` and `B2_APPLICATION_KEY` are exported in this shell, and the CLI uses them instead of the master key | Open a new terminal, or run `unset B2_APPLICATION_KEY_ID B2_APPLICATION_KEY`, then `b2 account authorize` again |
| `no such file or directory` after pasting a command | A placeholder such as `<bucket>` was pasted without your value | Replace every `<...>` with your own value |
