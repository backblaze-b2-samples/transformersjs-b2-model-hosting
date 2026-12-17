import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigError } from './errors.js';
const PLACEHOLDER = /^(your[-_]|<)/i;
/**
 * Fills unset variables from a `.env` in `cwd` (never overriding the environment), then reads
 * the `B2_*` names. No aliases are read.
 */
export function loadConfig(env = process.env, cwd = process.cwd()) {
    const dotenv = join(cwd, '.env');
    if (env === process.env && existsSync(dotenv)) {
        process.loadEnvFile(dotenv);
    }
    const need = (name) => {
        const value = env[name]?.trim();
        if (!value || PLACEHOLDER.test(value)) {
            throw new ConfigError(`${name} is not set. Copy .env.example to .env and fill it in, or export it; ` +
                'docs/setup-b2.md shows where each value comes from.');
        }
        return value;
    };
    const config = {
        applicationKeyId: need('B2_APPLICATION_KEY_ID'),
        applicationKey: need('B2_APPLICATION_KEY'),
        bucketName: need('B2_BUCKET_NAME'),
        region: need('B2_REGION'),
        publicUrlBase: undefined,
    };
    const base = env.B2_PUBLIC_URL_BASE?.trim();
    if (base && !PLACEHOLDER.test(base)) {
        let url;
        try {
            url = new URL(base);
        }
        catch {
            throw new ConfigError('B2_PUBLIC_URL_BASE is not a URL. Leave it unset for a private bucket.');
        }
        if (url.protocol !== 'https:' || url.search || url.hash || url.username) {
            throw new ConfigError('B2_PUBLIC_URL_BASE must be a plain https:// URL with no query or credentials.');
        }
        config.publicUrlBase = base.replace(/\/+$/, '');
    }
    return config;
}
