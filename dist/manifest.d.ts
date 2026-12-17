export interface ManifestFile {
    /** Path inside the model repo, for example `onnx/model_quantized.onnx`. */
    path: string;
    size: number;
    sha256: string;
}
/** Written last, at `<prefix>models/<model>/<revision>/manifest.json`. */
export interface Manifest {
    schema: 1;
    model: string;
    revision: string;
    /** Transformers.js dtype the ONNX file was chosen for, for example `q8`. */
    dtype: string;
    /** Hub page of the pinned revision the files were copied from. */
    source: string;
    /** License the Hub reports for the model, or `unknown`. */
    license: string;
    uploadedAt: string;
    files: ManifestFile[];
}
export declare function sha256Hex(data: Uint8Array): string;
/** Validates a manifest read from B2; anything malformed is rejected, not trusted. */
export declare function parseManifest(text: string): Manifest;
/** Human-readable manifest summary for the terminal. */
export declare function formatManifest(m: Manifest): string;
