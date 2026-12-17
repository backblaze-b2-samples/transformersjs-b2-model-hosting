import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { makeTempDir, removeTempDir } from './tempdirs.js';
import { createHash } from 'node:crypto';
import { BufferSource, FileSource } from '@backblaze-labs/b2-sdk';
import { mapB2Error } from './b2.js';
import { ChecksumError, NotFoundError } from './errors.js';
import { downloadHubFile, HUB, listRevisionFiles, resolveRevision, selectFiles } from './hub.js';
import { MANIFEST_NAME, revisionPrefix } from './layout.js';
import { formatBytes, silentReporter } from './progress.js';
import { parseManifest } from './manifest.js';
export { cleanupTempDirs } from './tempdirs.js';
function contentType(path) {
    if (path.endsWith('.json'))
        return 'application/json';
    if (path.endsWith('.txt') || path.endsWith('.md'))
        return 'text/plain';
    return 'application/octet-stream';
}
async function readAll(stream) {
    return new Uint8Array(await new Response(stream).arrayBuffer());
}
/** Reads and validates the manifest of one revision, or `null` when it is not there. */
export async function readManifest(session, prefix, model, revision) {
    const dir = revisionPrefix(prefix, model, revision);
    try {
        const listing = await session.bucket.listFileNames({ prefix: `${dir}${MANIFEST_NAME}`, pageSize: 1 });
        if (!listing.files.some((f) => f.fileName === `${dir}${MANIFEST_NAME}`))
            return null;
        const { body } = await session.bucket.download(`${dir}${MANIFEST_NAME}`);
        return parseManifest(new TextDecoder().decode(await readAll(body)));
    }
    catch (err) {
        throw mapB2Error(err, dir, 'read the manifest');
    }
}
/**
 * Copies one pinned revision from the Hub to `<prefix>models/<model>/<revision>/` with the B2
 * SDK, every file checked against the Hub's recorded hash first, then writes `manifest.json`
 * last so a reader never sees a manifest for an incomplete revision.
 */
export async function uploadRevision(session, options) {
    const reporter = options.reporter ?? silentReporter;
    const fetchImpl = options.fetchImpl ?? fetch;
    reporter.step(`Resolving ${options.model} at ${options.revision} on the Hugging Face Hub`);
    const { revision, license } = await resolveRevision(options.model, options.revision, fetchImpl);
    if (revision !== options.revision)
        reporter.step(`Pinned ${options.revision} to commit ${revision}`);
    const dir = revisionPrefix(options.prefix, options.model, revision);
    const existing = await readManifest(session, options.prefix, options.model, revision);
    if (existing) {
        reporter.step('This revision already has a manifest in B2; nothing uploaded. Run verify to check it.');
        return { manifest: existing, revisionPrefix: dir, written: [], alreadyPresent: true };
    }
    const files = selectFiles(await listRevisionFiles(options.model, revision, fetchImpl), options.dtype);
    const total = files.reduce((n, f) => n + f.size, 0);
    reporter.step(`Copying ${files.length} files (${formatBytes(total)}) for dtype ${options.dtype} to B2`);
    const tmp = await makeTempDir('b2-model-hosting-');
    const written = [];
    const entries = [];
    try {
        for (const [i, file] of files.entries()) {
            reporter.step(`[${i + 1}/${files.length}] ${file.path} (${formatBytes(file.size)})`);
            const local = join(tmp, String(i));
            const sha256 = await downloadHubFile(options.model, revision, file, local, reporter, fetchImpl);
            const fileName = `${dir}${file.path}`;
            try {
                const version = await session.bucket.upload({
                    fileName,
                    source: await FileSource.fromPath(local),
                    contentType: contentType(file.path),
                    fileInfo: { sha256 },
                    onProgress: (e) => reporter.bytes(`upload ${file.path}`, e.bytesTransferred, e.totalBytes ?? file.size),
                });
                written.push({ fileName, fileId: String(version.fileId) });
                options.onWritten?.(written.at(-1));
            }
            catch (err) {
                throw mapB2Error(err, dir, 'upload model files');
            }
            reporter.done();
            await rm(local, { force: true });
            entries.push({ path: file.path, size: file.size, sha256 });
        }
        const manifest = {
            schema: 1,
            model: options.model,
            revision,
            dtype: options.dtype,
            source: `${HUB}/${options.model}/tree/${revision}`,
            license,
            uploadedAt: new Date().toISOString(),
            files: entries,
        };
        const bytes = new TextEncoder().encode(`${JSON.stringify(manifest, null, 2)}\n`);
        reporter.step(`Writing ${MANIFEST_NAME} last`);
        try {
            const version = await session.bucket.upload({ fileName: `${dir}${MANIFEST_NAME}`, source: new BufferSource(bytes), contentType: 'application/json' });
            written.push({ fileName: `${dir}${MANIFEST_NAME}`, fileId: String(version.fileId) });
            options.onWritten?.(written.at(-1));
        }
        catch (err) {
            throw mapB2Error(err, dir, 'upload the manifest');
        }
        return { manifest, revisionPrefix: dir, written, alreadyPresent: false };
    }
    catch (err) {
        if (written.length) {
            reporter.step(`Stopped after ${written.length} of ${files.length} files; no manifest was written. Run upload again to retry, or remove to delete them.`);
        }
        throw err;
    }
    finally {
        await removeTempDir(tmp);
    }
}
/**
 * Lists the revision's files in B2, downloads each with the SDK and compares its size and
 * sha256 with the manifest.
 */
export async function verifyRevision(session, options) {
    const reporter = options.reporter ?? silentReporter;
    const dir = revisionPrefix(options.prefix, options.model, options.revision);
    const manifest = await readManifest(session, options.prefix, options.model, options.revision);
    if (!manifest) {
        throw new NotFoundError(`No ${MANIFEST_NAME} for ${options.model} at ${options.revision} under this prefix. Run upload first, with the same --prefix.`);
    }
    if (manifest.model !== options.model || manifest.revision !== options.revision) {
        throw new ChecksumError(`${MANIFEST_NAME} names a different model or revision than its location.`);
    }
    const listed = new Map();
    try {
        for await (const f of session.bucket.paginateFileNames({ prefix: dir })) {
            listed.set(f.fileName.slice(dir.length), f.contentLength);
        }
    }
    catch (err) {
        throw mapB2Error(err, dir, 'list model files');
    }
    const checked = [];
    const missing = [];
    for (const [i, f] of manifest.files.entries()) {
        if (!listed.has(f.path)) {
            missing.push(f.path);
            continue;
        }
        reporter.step(`[${i + 1}/${manifest.files.length}] checking ${f.path} (${formatBytes(f.size)})`);
        const hash = createHash('sha256');
        let size = 0;
        try {
            const { body } = await session.bucket.download(`${dir}${f.path}`);
            for await (const chunk of body) {
                hash.update(chunk);
                size += chunk.length;
                reporter.bytes(`download ${f.path}`, size, f.size);
            }
        }
        catch (err) {
            throw mapB2Error(err, dir, 'download model files');
        }
        reporter.done();
        const sha256 = hash.digest('hex');
        checked.push({ path: f.path, size, sha256, ok: size === f.size && sha256 === f.sha256 });
    }
    const known = new Set([...manifest.files.map((f) => f.path), MANIFEST_NAME]);
    const extra = [...listed.keys()].filter((p) => !known.has(p));
    return { manifest, checked, missing, extra, ok: missing.length === 0 && checked.every((c) => c.ok) };
}
/**
 * Deletes every file version under one revision's prefix, manifest first so readers stop
 * trusting the revision before its files go. Touches nothing outside that prefix.
 */
export async function removeRevision(session, options) {
    const reporter = options.reporter ?? silentReporter;
    const dir = revisionPrefix(options.prefix, options.model, options.revision);
    const versions = [];
    try {
        for await (const v of session.bucket.paginateFileVersions({ prefix: dir })) {
            versions.push({ fileName: v.fileName, fileId: String(v.fileId) });
        }
    }
    catch (err) {
        throw mapB2Error(err, dir, 'list file versions');
    }
    versions.sort((a, b) => Number(b.fileName.endsWith(`/${MANIFEST_NAME}`)) - Number(a.fileName.endsWith(`/${MANIFEST_NAME}`)));
    return deleteVersions(session.bucket, versions, dir, reporter);
}
/** Deletes exactly the given versions (used by remove and by the live test's cleanup). */
export async function deleteVersions(bucket, versions, prefix, reporter = silentReporter) {
    const removed = [];
    for (const [i, v] of versions.entries()) {
        if (!v.fileName.startsWith(prefix))
            continue;
        reporter.step(`[${i + 1}/${versions.length}] deleting ${v.fileName.slice(prefix.length)}`);
        try {
            await bucket.deleteFileVersion(v.fileName, v.fileId);
        }
        catch (err) {
            throw mapB2Error(err, prefix, 'delete file versions (needs the deleteFiles capability)');
        }
        removed.push(v.fileName);
    }
    return removed;
}
