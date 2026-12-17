/** A new temporary folder, remembered so a Ctrl+C handler can delete it. */
export declare function makeTempDir(prefix: string): Promise<string>;
export declare function removeTempDir(dir: string): Promise<void>;
/** Deletes every temporary folder still in use (for a Ctrl+C handler). */
export declare function cleanupTempDirs(): void;
