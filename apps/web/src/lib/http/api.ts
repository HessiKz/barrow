/**
 * The one way the browser talks to our /api routes.
 * Always resolves with parsed data or throws ApiError with a Persian message;
 * never throws on a non-JSON body and never hangs.
 */

export type ApiErrorCode = string;

export class ApiError extends Error {
  /** HTTP status; 0 when no answer arrived. */
  readonly status: number;
  /** Server `code` (e.g. payment_required), or offline / network / timeout / bad_response. */
  readonly code?: ApiErrorCode;
  /** The parsed error body, for extra fields such as amountDue or maxDistanceKm. */
  readonly data: Record<string, unknown>;

  constructor(message: string, status: number, code?: string, data: Record<string, unknown> = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

const BY_CODE: Record<string, string> = {
  offline: 'اینترنت قطع است. بعد از وصل شدن دوباره تلاش کنید.',
  network: 'ارتباط با سرور برقرار نشد. کمی بعد دوباره تلاش کنید.',
  timeout: 'پاسخ سرور دیر رسید. دوباره تلاش کنید.',
  bad_response: 'پاسخ سرور خوانده نشد. دوباره تلاش کنید.',
};

const BY_STATUS: Record<number, string> = {
  400: 'درخواست نادرست است. اطلاعات را بررسی کنید.',
  401: 'برای ادامه دوباره وارد شوید.',
  403: 'اجازهٔ این کار را ندارید.',
  404: 'موردی که دنبالش بودید پیدا نشد.',
  409: 'وضعیت تغییر کرده است. صفحه را تازه کنید.',
  413: 'حجم فایل زیاد است.',
  429: 'درخواست‌ها زیاد شد. کمی صبر کنید.',
};

const PERSIAN = /[\u0600-\u06FF]/;

export function errorMessage(error: unknown): string {
  if (error instanceof Error && PERSIAN.test(error.message)) return error.message;
  return 'مشکلی پیش آمد. دوباره تلاش کنید.';
}

function statusMessage(status: number): string {
  return BY_STATUS[status] ?? (status >= 500 ? BY_CODE.network : 'مشکلی پیش آمد. دوباره تلاش کنید.');
}

export type ApiInit = Omit<RequestInit, 'body'> & {
  body?: BodyInit | null;
  /** Serialised as the JSON body; sets the method to POST if none is given. */
  json?: unknown;
  /** Default 15000, or 60000 for FormData and Blob bodies. */
  timeoutMs?: number;
};

export async function apiFetch<T = unknown>(url: string, init: ApiInit = {}): Promise<T> {
  const { json, timeoutMs, signal, headers, ...rest } = init;
  const upload = typeof init.body === 'object' && init.body !== null;
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs ?? (upload ? 60_000 : 15_000));
  const onAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  signal?.addEventListener('abort', onAbort);

  let response: Response;
  let text: string;
  try {
    response = await fetch(url, {
      ...rest,
      ...(json === undefined
        ? { headers }
        : {
            method: rest.method ?? 'POST',
            body: JSON.stringify(json),
            headers: { 'Content-Type': 'application/json', ...(headers as Record<string, string>) },
          }),
      signal: controller.signal,
    });
    text = await response.text();
  } catch (cause) {
    // A caller's own abort (React Query cancelling) passes through untouched.
    if (signal?.aborted) throw cause;
    const code = timedOut ? 'timeout' : typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'network';
    throw new ApiError(BY_CODE[code], 0, code);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }

  let data: unknown = null;
  let parsed = true;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      parsed = false;
    }
  }

  if (!response.ok) {
    const body = (parsed && data && typeof data === 'object' ? data : {}) as Record<string, unknown>;
    const raw = typeof body.error === 'string' ? body.error : '';
    const code = typeof body.code === 'string' ? body.code : undefined;
    throw new ApiError(PERSIAN.test(raw) ? raw : statusMessage(response.status), response.status, code, body);
  }
  if (!parsed) throw new ApiError(BY_CODE.bad_response, response.status, 'bad_response');
  return data as T;
}
