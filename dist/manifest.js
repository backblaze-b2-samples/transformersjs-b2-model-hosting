import { createHash } from 'node:crypto';
import { checkModelId, checkRepoPath, checkRevision, MANIFEST_NAME } from './layout.js';
import { ChecksumError } from './errors.js';
export function sha256Hex(data) {
    return createHash('sha256').update(data).digest('hex');
}
/** Validates a manifest read from B2; anything malformed is rejected, not trusted. */
export function parseManifest(text) {
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch {
        throw new ChecksumError(`${MANIFEST_NAME} in B2 is not valid JSON.`);
    }
    const m = raw;
    const fail = (why) => {
        throw new ChecksumError(`${MANIFEST_NAME} in B2 is malformed: ${why}.`);
    };
    if (!m || typeof m !== 'object' || m.schema !== 1)
        fail('unknown schema');
    if (typeof m.model !== 'string' || typeof m.revision !== 'string')
        fail('missing model or revision');
    checkModelId(m.model);
    checkRevision(m.revision);
    if (typeof m.dtype !== 'string' || !/^[a-z0-9]+$/.test(m.dtype))
        fail('missing dtype');
    for (const key of ['license', 'source', 'uploadedAt']) {
        const v = m[key];
        // Printed to the terminal: plain printable text only, no escape sequences.
        if (typeof v !== 'string' || v.length > 500 || !/^[\x20-\x7e]*$/.test(v))
            fail(`bad ${key}`);
    }
    if (!Array.isArray(m.files) || m.files.length === 0)
        fail('no files');
    const seen = new Set();
    for (const f of m.files) {
        if (!f || typeof f.path !== 'string' || !Number.isSafeInteger(f.size) || f.size < 0)
            fail('bad file entry');
        if (typeof f.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(f.sha256))
            fail(`bad sha256 for ${f.path}`);
        checkRepoPath(f.path);
        if (f.path === MANIFEST_NAME || seen.has(f.path))
            fail(`duplicate or reserved path ${f.path}`);
        seen.add(f.path);
    }
    return m;
}
/** Human-readable manifest summary for the terminal. */
export function formatManifest(m) {
    const lines = [
        `model:    ${m.model}`,
        `revision: ${m.revision}`,
        `dtype:    ${m.dtype}`,
        `license:  ${m.license}`,
        `source:   ${m.source}`,
        `uploaded: ${m.uploadedAt}`,
        'files:',
        ...m.files.map((f) => `  ${f.sha256}  ${String(f.size).padStart(10)}  ${f.path}`),
    ];
    return lines.join('\n');
}
