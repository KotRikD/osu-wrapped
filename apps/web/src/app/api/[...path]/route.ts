import { ensureMonorepoEnvLoaded, forwardToApi } from '@/shared/server-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface RouteContext {
    params: Promise<{ path: string[] }>;
}

async function handle(req: Request, context: RouteContext): Promise<Response> {
    ensureMonorepoEnvLoaded();
    const { path } = await context.params;
    return forwardToApi(req, path);
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
