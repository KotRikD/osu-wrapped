export interface ApiClientOptions {
    fetchImpl?: typeof fetch;
    baseUrl?: string;
}

export interface RequestOptions {
    method?: 'GET' | 'POST';
    body?: unknown;
    signal?: AbortSignal;
    cache?: RequestCache;
}

export class ApiError extends Error {
    readonly status: number;
    readonly retryAfterSec?: number;

    constructor(status: number, message: string, retryAfterSec?: number) {
        super(message);
        this.name = 'ApiError';
        this.status = status;
        if (retryAfterSec !== undefined) {
            this.retryAfterSec = retryAfterSec;
        }
    }
}

export function trimTrailingSlashes(value: string): string {
    let end = value.length;
    while (end > 0 && value.charCodeAt(end - 1) === 47) {
        end -= 1;
    }
    return value.slice(0, end);
}

function parseRetryAfterSec(header: string | null, bodyRetryAfter: unknown): number | undefined {
    if (
        typeof bodyRetryAfter === 'number' &&
        Number.isFinite(bodyRetryAfter) &&
        bodyRetryAfter >= 0
    ) {
        return bodyRetryAfter;
    }
    if (!header) {
        return undefined;
    }
    const trimmed = header.trim();
    const numeric = Number(trimmed);
    if (trimmed !== '' && Number.isFinite(numeric) && numeric >= 0) {
        return numeric;
    }
    const parsedDate = Date.parse(trimmed);
    if (Number.isFinite(parsedDate)) {
        return Math.max(0, Math.ceil((parsedDate - Date.now()) / 1000));
    }
    return undefined;
}

function extractErrorMessage(payload: Record<string, unknown> | null, response: Response): string {
    if (payload) {
        if (typeof payload.message === 'string' && payload.message.trim()) {
            return payload.message;
        }
        if (Array.isArray(payload.message) && payload.message.length > 0) {
            return payload.message.map((item) => String(item)).join('; ');
        }
        if (typeof payload.error === 'string' && payload.error.trim()) {
            return payload.error;
        }
    }
    return response.statusText || `Request failed (${response.status})`;
}

export async function toApiError(response: Response): Promise<ApiError> {
    let payload: Record<string, unknown> | null = null;
    try {
        const text = await response.text();
        if (text) {
            const parsed = JSON.parse(text) as unknown;
            if (parsed && typeof parsed === 'object') {
                payload = parsed as Record<string, unknown>;
            }
        }
    } catch {
        payload = null;
    }
    const retryAfterSec = parseRetryAfterSec(
        response.headers.get('retry-after'),
        payload?.retryAfterSec
    );
    return new ApiError(response.status, extractErrorMessage(payload, response), retryAfterSec);
}

export interface HttpRequester {
    baseUrl: string;
    requestResponse: (path: string, opts?: RequestOptions) => Promise<Response>;
    requestJson: (path: string, opts?: RequestOptions) => Promise<unknown>;
}

export function createHttpRequester(options: ApiClientOptions = {}): HttpRequester {
    const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
    const baseUrl = trimTrailingSlashes(options.baseUrl ?? '/api');

    async function requestResponse(path: string, opts: RequestOptions = {}): Promise<Response> {
        const headers = new Headers();
        let serializedBody: string | undefined;
        if (opts.body !== undefined) {
            headers.set('content-type', 'application/json');
            serializedBody = JSON.stringify(opts.body);
        }
        const response = await fetchImpl(`${baseUrl}${path}`, {
            method: opts.method ?? 'GET',
            credentials: 'same-origin',
            cache: opts.cache ?? 'no-store',
            ...(opts.signal ? { signal: opts.signal } : {}),
            ...(serializedBody !== undefined ? { headers, body: serializedBody } : {})
        });
        if (!response.ok) {
            throw await toApiError(response);
        }
        return response;
    }

    async function requestJson(path: string, opts: RequestOptions = {}): Promise<unknown> {
        const response = await requestResponse(path, opts);
        return response.json();
    }

    return { baseUrl, requestResponse, requestJson };
}
