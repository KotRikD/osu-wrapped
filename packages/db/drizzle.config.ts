import { defineConfig } from 'drizzle-kit';

export default defineConfig({
    dialect: 'postgresql',
    schema: './dist/schema/index.js',
    out: './drizzle',
    dbCredentials: {
        url:
            process.env.DATABASE_URL ??
            'postgresql://osu_wrapped:osu_wrapped_dev@127.0.0.1:5432/osu_wrapped'
    }
});
