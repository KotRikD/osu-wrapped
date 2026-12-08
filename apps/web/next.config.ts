import type { NextConfig } from 'next';
import fs from 'node:fs';
import path from 'node:path';

for (const candidate of [
    path.resolve(process.cwd(), '.env'),
    path.resolve(process.cwd(), '../../.env')
]) {
    if (fs.existsSync(candidate)) {
        process.loadEnvFile(candidate);
    }
}

const nextConfig: NextConfig = {
    output: 'standalone',
    reactStrictMode: true,
    allowedDevOrigins: ['127.0.0.1'],
    transpilePackages: ['@osu-wrapped/contracts', '@osu-wrapped/domain'],
    images: {
        unoptimized: true,
        remotePatterns: [
            { protocol: 'https', hostname: 'assets.ppy.sh', pathname: '/**' },
            { protocol: 'https', hostname: 'a.ppy.sh', pathname: '/**' },
            { protocol: 'https', hostname: 'osu.ppy.sh', pathname: '/**' },
            { protocol: 'https', hostname: 'lazer.play-osu.pro', pathname: '/**' }
        ]
    }
};

export default nextConfig;
