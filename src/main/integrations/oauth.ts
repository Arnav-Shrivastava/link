import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import { callApi, SignInExpired } from './http';

export interface OAuthClient {
  service: string;
  authUrl: string;
  tokenUrl: string;
  clientId: string;
  clientSecret: string | null;
  scopes: string[];
  /** Extra parameters for the sign-in page. */
  extra?: Record<string, string>;
}

export const tokensSchema = z.object({
  access: z.string(),
  refresh: z.string(),
  /** Milliseconds since 1970. */
  expiresAt: z.number(),
  scopes: z.array(z.string()),
});
export type Tokens = z.infer<typeof tokensSchema>;

const replySchema = z.object({
  access_token: z.string(),
  expires_in: z.number(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
});

const WAIT_MS = 5 * 60_000;
const PAGE = (text: string) =>
  `<!doctype html><meta charset="utf-8"><title>Link</title><body style="font:16px system-ui;margin:20vh auto;max-width:30rem;text-align:center">${text}`;

const same = (a: string, b: string) =>
  a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Signs in through the user's own browser and a one-time address on this computer. PKCE and a
 * random state make sure that the answer belongs to this request.
 */
export async function signIn(
  client: OAuthClient,
  openBrowser: (url: string) => Promise<void>,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<Tokens> {
  const verifier = randomBytes(48).toString('base64url');
  const state = randomBytes(24).toString('base64url');
  const deadline = AbortSignal.any([signal, AbortSignal.timeout(WAIT_MS)]);
  let finish: (code: string | null) => void = () => undefined;
  const answered = new Promise<string | null>((resolve) => {
    finish = resolve;
  });
  const server = createServer((incoming, response) => {
    const url = new URL(incoming.url ?? '/', 'http://127.0.0.1');
    // Anything on this computer can call this address, so ignore whatever lacks the state.
    if (url.pathname !== '/callback' || !same(url.searchParams.get('state') ?? '', state)) {
      response.writeHead(404).end();
      return;
    }
    const code = url.searchParams.get('code');
    response.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
    response.end(PAGE(code ? 'Connected. You can close this tab.' : 'Link was not connected.'));
    finish(code);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const stop = () => {
    finish(null);
  };
  deadline.addEventListener('abort', stop, { once: true });
  try {
    const redirect = `http://127.0.0.1:${(server.address() as AddressInfo).port}/callback`;
    const url = new URL(client.authUrl);
    url.search = new URLSearchParams({
      client_id: client.clientId,
      redirect_uri: redirect,
      response_type: 'code',
      scope: client.scopes.join(' '),
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      ...client.extra,
    }).toString();
    await openBrowser(url.href);
    const code = await answered;
    signal.throwIfAborted();
    if (!code) throw new Error(`${client.service} was not connected.`);
    const tokens = await exchange(
      client,
      { grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier },
      null,
      signal,
      request,
    );
    return tokens;
  } finally {
    deadline.removeEventListener('abort', stop);
    server.close();
    server.closeAllConnections();
  }
}

/** Gets a new access token. Throws `SignInExpired` when the user has to sign in again. */
export async function refresh(
  client: OAuthClient,
  old: Tokens,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<Tokens> {
  return exchange(
    client,
    { grant_type: 'refresh_token', refresh_token: old.refresh },
    old,
    signal,
    request,
  );
}

async function exchange(
  client: OAuthClient,
  form: Record<string, string>,
  old: Tokens | null,
  signal: AbortSignal,
  request: typeof fetch,
): Promise<Tokens> {
  const refused = 'refused';
  try {
    const reply = await callApi(
      {
        service: client.service,
        url: client.tokenUrl,
        method: 'POST',
        form: {
          ...form,
          client_id: client.clientId,
          ...(client.clientSecret ? { client_secret: client.clientSecret } : {}),
        },
        schema: replySchema,
        signal,
        explain: { 400: refused },
      },
      request,
    );
    const refreshToken = reply.refresh_token ?? old?.refresh;
    if (!refreshToken) throw new Error(`${client.service} did not allow a lasting connection.`);
    return {
      access: reply.access_token,
      refresh: refreshToken,
      expiresAt: Date.now() + reply.expires_in * 1000,
      // The user can untick permissions, so keep what was granted, not what was asked.
      scopes: reply.scope?.split(' ') ?? old?.scopes ?? client.scopes,
    };
  } catch (error) {
    const rejected =
      error instanceof SignInExpired || (error instanceof Error && error.message === refused);
    if (!rejected) throw error;
    if (old) throw new SignInExpired(client.service);
    throw new Error(`${client.service} did not accept the client ID or secret. Check both.`, {
      cause: error,
    });
  }
}
