export interface ParsedUrl {
    readonly origin: string;
    readonly protocol: string;
    readonly hostname: string;
    readonly pathname: string;
    readonly username: string;
    readonly password: string;
    readonly href: string;
    readonly searchParams: { get(name: string): string | null };
}

interface UrlConstructor {
    new (url: string, base?: string): ParsedUrl;
}

/** Parse a URL safely without depending on DOM lib declarations. */
export function tryParseUrl(value: string, base?: string): ParsedUrl | null {
    try {
        const UrlCtor = (globalThis as unknown as { URL: UrlConstructor }).URL;
        return base === undefined ? new UrlCtor(value) : new UrlCtor(value, base);
    } catch {
        return null;
    }
}

/** Deep-clone plain JSON-like values using global structuredClone when available. */
export function cloneData<T>(value: T): T {
    const clone = (globalThis as unknown as { structuredClone?: <V>(input: V) => V })
        .structuredClone;
    if (typeof clone === 'function') {
        return clone(value);
    }
    return JSON.parse(JSON.stringify(value)) as T;
}

/** Check whether a value is a finite number. */
export function isFiniteNumber(value: unknown): value is number {
    return typeof value === 'number' && Number.isFinite(value);
}

/** Check whether a value is a positive safe integer. */
export function isPositiveInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

/** Check whether a timestamp string falls in the given UTC calendar year. */
export function inUtcYear(value: string | null | undefined, year = 2026): boolean {
    return typeof value === 'string' && new Date(value).getUTCFullYear() === year;
}
