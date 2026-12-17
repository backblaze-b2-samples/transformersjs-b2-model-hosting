import type { Manifest } from './manifest.js';
import type { B2ModelSource } from './transformers.js';
/**
 * Serves examples/browser on http://localhost:<port> with a `/config.json` that tells the page
 * where the revision lives in B2. The token in it can only read that one revision and expires;
 * the server listens on localhost only.
 */
export declare function serveBrowserExample(options: {
    port: number;
    source: B2ModelSource;
    manifest: Manifest;
    pooling?: 'mean' | 'cls';
}): Promise<{
    url: string;
    close: () => Promise<void>;
}>;
