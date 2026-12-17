/** Settings read from the standard `B2_*` environment variables. */
export interface B2Config {
    applicationKeyId: string;
    applicationKey: string;
    bucketName: string;
    /** Region of the bucket's S3 endpoint (B2_REGION); used only as a sanity check. */
    region: string;
    /** Public base URL that serves the bucket's files without a token (public buckets only). */
    publicUrlBase: string | undefined;
}
/**
 * Fills unset variables from a `.env` in `cwd` (never overriding the environment), then reads
 * the `B2_*` names. No aliases are read.
 */
export declare function loadConfig(env?: NodeJS.ProcessEnv, cwd?: string): B2Config;
