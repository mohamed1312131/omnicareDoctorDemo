import {
  HttpErrorResponse,
  HttpHeaders,
  HttpInterceptorFn,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { Observable, from, mergeMap, of, throwError, timer } from 'rxjs';

import { DemoHttpError, DemoReply, DemoRequest } from './core/http';
import { demoBackend } from './demo-backend';

const API_MARKER = '/api/v1';

/** Answers every `/api/v1` request in the browser. Nothing ever leaves for a server. */
export const demoBackendInterceptor: HttpInterceptorFn = (request, next) => {
  const path = apiPath(request.url);
  if (path === null) return next(request);
  return timer(latency(request.method)).pipe(mergeMap(() => answer(request, path)));
};

function answer(request: HttpRequest<unknown>, path: string): Observable<HttpResponse<unknown>> {
  const backend = demoBackend();
  const match = backend.router.match(request.method, path);
  if (match === null) {
    backend.unhandled.push(`${request.method} ${path}`);
    console.warn(`[démo] requête non simulée : ${request.method} ${API_MARKER}${path}`);
    return throwError(() => errorResponse(request, new DemoHttpError(404, 'DEMO_NOT_SIMULATED', 'Non disponible dans la démonstration.')));
  }
  const demoRequest: DemoRequest = {
    method: request.method,
    path,
    params: match.params,
    query: queryOf(request),
    body: parseBody(request.body),
    rawBody: request.body,
    headers: request.headers,
  };
  let result: unknown;
  try {
    result = match.handler(demoRequest);
  } catch (error) {
    return failure(request, error, match.pattern);
  }
  return from(Promise.resolve(result)).pipe(
    mergeMap((value) => of(toResponse(request, value))),
    (source) =>
      new Observable<HttpResponse<unknown>>((subscriber) =>
        source.subscribe({
          next: (value) => subscriber.next(value),
          complete: () => subscriber.complete(),
          error: (error: unknown) =>
            failure(request, error, match.pattern).subscribe({ error: (e: unknown) => subscriber.error(e) }),
        }),
      ),
  );
}

function failure(request: HttpRequest<unknown>, error: unknown, pattern: string): Observable<never> {
  if (error instanceof DemoHttpError) return throwError(() => errorResponse(request, error));
  console.error(`[démo] erreur du simulateur sur ${request.method} ${pattern}`, error);
  return throwError(() => errorResponse(request, new DemoHttpError(500, 'DEMO_ERROR', 'Erreur du simulateur.')));
}

function toResponse(request: HttpRequest<unknown>, value: unknown): HttpResponse<unknown> {
  const reply = value instanceof DemoReply ? value : new DemoReply(value === undefined ? 204 : 200, value ?? null);
  let body = reply.body;
  if (request.responseType === 'text' && body !== null && typeof body !== 'string') body = JSON.stringify(body);
  if (request.responseType === 'blob' && !(body instanceof Blob)) {
    body = new Blob([typeof body === 'string' ? body : JSON.stringify(body)], { type: 'application/octet-stream' });
  }
  return new HttpResponse({
    status: reply.status,
    statusText: 'OK',
    url: request.urlWithParams,
    headers: new HttpHeaders({ 'X-Request-Id': 'demo', ...reply.headers }),
    body,
  });
}

function errorResponse(request: HttpRequest<unknown>, error: DemoHttpError): HttpErrorResponse {
  return new HttpErrorResponse({
    status: error.status,
    statusText: error.code,
    url: request.urlWithParams,
    headers: new HttpHeaders({ 'X-Request-Id': 'demo', 'Content-Type': 'application/json' }),
    error: request.responseType === 'text' ? JSON.stringify(error.body) : error.body,
  });
}

function apiPath(url: string): string | null {
  let pathname: string;
  try {
    pathname = new URL(url, 'https://demo.omnicare.local').pathname;
  } catch {
    pathname = url.split(/[?#]/, 1)[0] ?? url;
  }
  const index = pathname.indexOf(`${API_MARKER}/`);
  if (index < 0) return null;
  return pathname.slice(index + API_MARKER.length).replace(/\/+$/, '') || '/';
}

function queryOf(request: HttpRequest<unknown>): URLSearchParams {
  const search = new URLSearchParams(request.params.toString());
  const inline = request.url.split('?')[1];
  if (inline) new URLSearchParams(inline.split('#')[0]).forEach((value, key) => search.append(key, value));
  return search;
}

function parseBody(body: unknown): unknown {
  if (typeof body !== 'string') return body ?? null;
  const trimmed = body.trim();
  if (trimmed === '') return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return body;
  }
}

function latency(method: string): number {
  const base = method === 'GET' ? 90 : 220;
  return base + Math.floor(Math.random() * 160);
}
