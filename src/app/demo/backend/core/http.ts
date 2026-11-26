import type { HttpHeaders } from '@angular/common/http';

/** A request as the demo handlers see it (path relative to `/api/v1`, e.g. `/patients/42`). */
export interface DemoRequest {
  readonly method: string;
  readonly path: string;
  readonly params: Readonly<Record<string, string>>;
  readonly query: URLSearchParams;
  /** JSON bodies parsed; strings that hold JSON parsed too; FormData kept as is. */
  readonly body: unknown;
  readonly rawBody: unknown;
  readonly headers: HttpHeaders;
}

/** Full control over status / headers / body (blobs, paging headers, 201, 204…). */
export class DemoReply {
  constructor(
    readonly status: number,
    readonly body: unknown,
    readonly headers: Readonly<Record<string, string>> = {},
  ) {}
}

/** Thrown by a handler to answer an HTTP error with the backend's error envelope. */
export class DemoHttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly detail: string,
    readonly extra: Readonly<Record<string, unknown>> = {},
  ) {
    super(`${status} ${code}`);
  }

  get body(): Record<string, unknown> {
    return {
      errorCode: this.code,
      code: this.code,
      title: this.detail,
      detail: this.detail,
      message: this.detail,
      requestId: 'demo',
      ...this.extra,
    };
  }
}

export const notFound = (what = 'Ressource introuvable.'): DemoHttpError =>
  new DemoHttpError(404, 'NOT_FOUND', what);
export const conflict = (code: string, detail = 'Conflit de version.', extra = {}): DemoHttpError =>
  new DemoHttpError(409, code, detail, extra);
export const badRequest = (code: string, detail: string, extra = {}): DemoHttpError =>
  new DemoHttpError(400, code, detail, extra);

export type DemoHandler = (request: DemoRequest) => unknown;

interface Route {
  readonly method: string;
  readonly pattern: string;
  readonly regex: RegExp;
  readonly keys: readonly string[];
  readonly handler: DemoHandler;
}

/** Tiny method + path router. Patterns use `:name` segments, e.g. `/patients/:id/chart`. */
export class DemoRouter {
  private readonly routes: Route[] = [];

  get(pattern: string, handler: DemoHandler): this {
    return this.on('GET', pattern, handler);
  }
  post(pattern: string, handler: DemoHandler): this {
    return this.on('POST', pattern, handler);
  }
  put(pattern: string, handler: DemoHandler): this {
    return this.on('PUT', pattern, handler);
  }
  patch(pattern: string, handler: DemoHandler): this {
    return this.on('PATCH', pattern, handler);
  }
  delete(pattern: string, handler: DemoHandler): this {
    return this.on('DELETE', pattern, handler);
  }

  on(method: string, pattern: string, handler: DemoHandler): this {
    const keys: string[] = [];
    const source = pattern
      .split('/')
      .map((segment) => {
        if (segment.startsWith(':')) {
          keys.push(segment.slice(1));
          return '([^/]+)';
        }
        return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    this.routes.push({ method, pattern, regex: new RegExp(`^${source}/?$`), keys, handler });
    return this;
  }

  match(
    method: string,
    path: string,
  ): { readonly handler: DemoHandler; readonly params: Record<string, string>; readonly pattern: string } | null {
    for (const route of this.routes) {
      if (route.method !== method) continue;
      const found = route.regex.exec(path);
      if (found === null) continue;
      const params: Record<string, string> = {};
      route.keys.forEach((key, index) => (params[key] = decodeURIComponent(found[index + 1] ?? '')));
      return { handler: route.handler, params, pattern: route.pattern };
    }
    return null;
  }
}

/** Spring `PageDto` envelope. */
export function springPage<T>(all: readonly T[], page: number, size: number) {
  const safeSize = Math.max(1, size);
  const totalPages = Math.max(1, Math.ceil(all.length / safeSize));
  const content = all.slice(page * safeSize, page * safeSize + safeSize);
  return {
    content,
    totalElements: all.length,
    totalPages,
    size: safeSize,
    number: page,
    first: page === 0,
    last: page >= totalPages - 1,
    empty: content.length === 0,
    numberOfElements: content.length,
  };
}

export function intParam(value: string | null, fallback: number): number {
  if (value === null || value.trim() === '') return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** Accent- and case-insensitive text used for searches. */
export function fold(value: string | null | undefined): string {
  return (value ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLocaleLowerCase('fr');
}
