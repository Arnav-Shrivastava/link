import type { z } from 'zod';

/** A service refused the saved sign-in, so the user has to connect again. */
export class SignInExpired extends Error {
  constructor(service: string) {
    super(`Your ${service} connection has expired. Open Integrations and choose Reconnect.`);
    this.name = 'SignInExpired';
  }
}

export interface ApiRequest<T> {
  service: string;
  url: string;
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  json?: unknown;
  form?: Record<string, string>;
  /** Checks the reply. Leave out when there is nothing to read. */
  schema?: z.ZodType<T>;
  signal: AbortSignal;
  /** Friendlier messages for particular status codes. */
  explain?: Partial<Record<number, string>>;
}

/** Calls a service. Error messages never include the address, the token or the service's text. */
export async function callApi<T = undefined>(
  { service, url, method = 'GET', json, form, schema, signal, ...rest }: ApiRequest<T>,
  request: typeof fetch = fetch,
): Promise<T> {
  let response: Response;
  try {
    response = await request(url, {
      method,
      headers: {
        ...(json === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...rest.headers,
      },
      ...(json === undefined ? {} : { body: JSON.stringify(json) }),
      ...(form ? { body: new URLSearchParams(form) } : {}),
      // A redirect could carry the token to another address.
      redirect: 'error',
      signal: AbortSignal.any([signal, AbortSignal.timeout(30_000)]),
    });
  } catch {
    signal.throwIfAborted();
    throw new Error(`Could not reach ${service}. Check your connection and try again.`);
  }
  if (response.status === 401) throw new SignInExpired(service);
  if (!response.ok) {
    const known: Partial<Record<number, string>> = {
      403: `${service} did not allow that. The connection may lack a permission.`,
      404: `${service} could not find that.`,
      429: `${service} is busy. Try again in a few minutes.`,
      ...rest.explain,
    };
    throw new Error(
      known[response.status] ?? `${service} had a problem (error ${response.status}).`,
    );
  }
  if (!schema) return undefined as T;
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error(`${service} sent an unexpected reply.`);
  return parsed.data;
}
