import fs from 'node:fs';
import path from 'node:path';

let loaded = false;

/**
 * Load `.env` from the current app directory and the monorepo root (`../../.env`)
 * without overwriting variables already present in `process.env` (e.g. Docker / shell).
 */
export function loadMonorepoEnv(cwd: string = process.cwd()): void {
    const candidates = [path.resolve(cwd, '.env'), path.resolve(cwd, '../../.env')];
    const seen = new Set<string>();
    for (const filePath of candidates) {
        if (seen.has(filePath)) {
            continue;
        }
        seen.add(filePath);
        if (fs.existsSync(/* turbopackIgnore: true */ filePath)) {
            process.loadEnvFile(filePath);
        }
    }
}

export function ensureMonorepoEnvLoaded(): void {
    if (loaded || process.env.VITEST) {
        return;
    }
    loaded = true;
    loadMonorepoEnv();
}
