const DEFAULT_API_INTERNAL_URL = 'http://127.0.0.1:4000';
const MAX_SEGMENT_LENGTH = 256;

const HOP_BY_HOP_REQUEST_HEADERS = new Set([
    'accept-encoding',
    'connection',
    'content-length',
    'host',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'te',
    'trailers',
    'transfer-encoding',
    'upgrade',
    'x-internal-secret'
]);

const SKIPPED_RESPONSE_HEADERS = new Set([
    'connection',
    'content-encoding',
    'keep-alive',
    'proxy-authenticate',
    'proxy-authorization',
    'set-cookie',
    'te',
    'trailers',
    'transfer-encoding',
    'upgrade'
]);

const NULL_BODY_STATUSES = new Set([204, 205, 304]);
const BODYLESS_METHODS = new Set(['GET', 'HEAD']);

type NodeRequestInit = RequestInit & { duplex?: 'half' };

export interface BffProxyOptions {
    apiInternalUrl?: string;
    internalSecret?: string;
    fetchImpl?: typeof fetch;
}

function hasControlChar(value: string): boolean {
    for (let i = 0; i < value.length; i++) {
        const code = value.charCodeAt(i);
        if (code < 0x20 || code === 0x7f) {
            return true;
        }
    }
    return false;
}

function isUnsafeSegment(value: string): boolean {
    return (
        value === '.' ||
        value === '..' ||
        value.includes('/') ||
        value.includes('\\') ||
        value.includes('?') ||
        value.includes('#') ||
        hasControlChar(value)
    );
}

export function sanitizePathSegments(segments: string[]): string[] | null {
    if (!Array.isArray(segments) || segments.length === 0) {
        return null;
    }

    const sanitized: string[] = [];
    for (const raw of segments) {
        if (typeof raw !== 'string' || raw.length === 0 || raw.length > MAX_SEGMENT_LENGTH) {
            return null;
        }
        let decoded: string;
        try {
            decoded = decodeURIComponent(raw);
        } catch {
            return null;
        }
        if (isUnsafeSegment(raw) || isUnsafeSegment(decoded) || decoded.includes('%')) {
            return null;
        }
        sanitized.push(encodeURIComponent(decoded).replace(/%3A/gi, ':'));
    }
    return sanitized;
}

function buildUpstreamHeaders(req: Request, internalSecret: string): Headers {
    const headers = new Headers();
    req.headers.forEach((value, key) => {
        if (!HOP_BY_HOP_REQUEST_HEADERS.has(key.toLowerCase())) {
            headers.append(key, value);
        }
    });
    headers.set('accept-encoding', 'identity');
    if (internalSecret) {
        headers.set('x-internal-secret', internalSecret);
    }
    return headers;
}

function readSetCookies(headers: Headers): string[] {
    if (typeof headers.getSetCookie === 'function') {
        const list = headers.getSetCookie();
        if (list.length > 0) {
            return list;
        }
    }
    const single = headers.get('set-cookie');
    return single ? [single] : [];
}

function buildResponseHeaders(upstreamHeaders: Headers): Headers {
    const headers = new Headers();
    const wasEncoded = upstreamHeaders.has('content-encoding');
    upstreamHeaders.forEach((value, key) => {
        const lower = key.toLowerCase();
        if (SKIPPED_RESPONSE_HEADERS.has(lower)) {
            return;
        }
        if (wasEncoded && lower === 'content-length') {
            return;
        }
        headers.append(key, value);
    });
    for (const cookie of readSetCookies(upstreamHeaders)) {
        headers.append('set-cookie', cookie);
    }
    return headers;
}

function trimTrailingSlashes(value: string): string {
    let end = value.length;
    while (end > 0 && value.charCodeAt(end - 1) === 47) {
        end -= 1;
    }
    return value.slice(0, end);
}

function buildUpstreamUrl(reqUrl: string, apiInternalUrl: string, safeSegments: string[]): string {
    const baseUrl = new URL(apiInternalUrl);
    const basePath = baseUrl.pathname === '/' ? '' : trimTrailingSlashes(baseUrl.pathname);
    const incomingUrl = new URL(reqUrl, 'http://localhost');
    const targetUrl = new URL(
        `${basePath}/api/v1/${safeSegments.join('/')}${incomingUrl.search}`,
        baseUrl.origin
    );
    return targetUrl.toString();
}

function jsonError(status: number, message: string): Response {
    return Response.json(
        { statusCode: status, message },
        {
            status,
            headers: {
                'cache-control': 'no-store',
                'x-content-type-options': 'nosniff'
            }
        }
    );
}

/**
 * Forward an incoming Next.js `/api/*` request to the private NestJS backend,
 * stripping spoofed internal secrets, preserving multi-value `Set-Cookie` and `302`
 * redirects (`redirect: 'manual'`), and streaming SSE/binary bodies without buffering.
 */
export async function forwardToApi(
    req: Request,
    pathSegments: string[],
    opts: BffProxyOptions = {}
): Promise<Response> {
    const safeSegments = sanitizePathSegments(pathSegments);
    if (!safeSegments) {
        return jsonError(400, 'Invalid API path.');
    }

    const apiInternalUrl =
        (opts.apiInternalUrl ?? process.env.API_INTERNAL_URL ?? DEFAULT_API_INTERNAL_URL).trim() ||
        DEFAULT_API_INTERNAL_URL;
    const internalSecret = (opts.internalSecret ?? process.env.INTERNAL_API_SECRET ?? '').trim();

    if (process.env.NODE_ENV === 'production' && !internalSecret) {
        return jsonError(500, 'Internal API configuration is missing.');
    }

    const targetUrl = buildUpstreamUrl(req.url, apiInternalUrl, safeSegments);
    const method = req.method.toUpperCase();
    const init: NodeRequestInit = {
        method,
        headers: buildUpstreamHeaders(req, internalSecret),
        redirect: 'manual',
        signal: req.signal
    };

    if (!BODYLESS_METHODS.has(method) && req.body) {
        init.body = req.body;
        init.duplex = 'half';
    }

    const fetchImpl = opts.fetchImpl ?? fetch;
    let upstream: Response;
    try {
        upstream = await fetchImpl(targetUrl, init);
    } catch {
        if (req.signal.aborted) {
            return new Response(null, { status: 499 });
        }
        return jsonError(502, 'Upstream API unavailable.');
    }

    return new Response(NULL_BODY_STATUSES.has(upstream.status) ? null : upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: buildResponseHeaders(upstream.headers)
    });
}
