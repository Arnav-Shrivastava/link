import { z } from 'zod';
import { callApi, SignInExpired, type ApiRequest } from './http';
import { refresh, signIn, tokensSchema, type OAuthClient, type Tokens } from './oauth';
import type { Secrets } from './secrets';

export const GOOGLE_SCOPES = {
  calendar: 'https://www.googleapis.com/auth/calendar.events.owned',
  readMail: 'https://www.googleapis.com/auth/gmail.readonly',
  sendMail: 'https://www.googleapis.com/auth/gmail.compose',
} as const;
export type GoogleAccess = keyof typeof GOOGLE_SCOPES;

export const googleConfigSchema = z.object({
  clientId: z.string(),
  clientSecret: z.string(),
  access: z.array(z.enum(['calendar', 'readMail', 'sendMail'])),
});
export type GoogleConfig = z.infer<typeof googleConfigSchema>;
const savedSchema = z.object({
  config: googleConfigSchema,
  tokens: tokensSchema.nullable(),
  expired: z.boolean(),
});
type Saved = z.infer<typeof savedSchema>;

export interface GoogleUrls {
  auth: string;
  token: string;
  calendar: string;
  gmail: string;
}
export const GOOGLE_URLS: GoogleUrls = {
  auth: 'https://accounts.google.com/o/oauth2/v2/auth',
  token: 'https://oauth2.googleapis.com/token',
  calendar: 'https://www.googleapis.com/calendar/v3',
  gmail: 'https://gmail.googleapis.com/gmail/v1/users/me',
};

export type ConnectionState = 'off' | 'connected' | 'expired';

/** The user's Google account, reached with the user's own OAuth client. */
export class Google {
  #saved: Saved | null = null;
  #refreshing: Promise<Tokens> | null = null;

  constructor(
    private readonly secrets: Secrets,
    private readonly urls: GoogleUrls,
    private readonly openBrowser: (url: string) => Promise<void>,
    private readonly onChange: () => void,
    private readonly request: typeof fetch = fetch,
  ) {}

  async load(): Promise<void> {
    this.#saved = await this.secrets.get('google', savedSchema);
  }

  get state(): ConnectionState {
    if (!this.#saved?.tokens) return 'off';
    return this.#saved.expired ? 'expired' : 'connected';
  }

  get canReconnect(): boolean {
    return this.#saved !== null;
  }

  /** What the user both chose and granted. */
  allows(access: GoogleAccess): boolean {
    return this.state !== 'off' && !!this.#saved?.tokens?.scopes.includes(GOOGLE_SCOPES[access]);
  }

  get access(): GoogleAccess[] {
    return (Object.keys(GOOGLE_SCOPES) as GoogleAccess[]).filter((name) => this.allows(name));
  }

  #client(config: GoogleConfig): OAuthClient {
    return {
      service: 'Google',
      authUrl: this.urls.auth,
      tokenUrl: this.urls.token,
      clientId: config.clientId,
      clientSecret: config.clientSecret,
      scopes: config.access.map((name) => GOOGLE_SCOPES[name]),
      // Google returns a refresh token only when it asks for consent.
      extra: { access_type: 'offline', prompt: 'consent' },
    };
  }

  async connect(config: GoogleConfig | null, signal: AbortSignal): Promise<void> {
    const wanted = config ?? this.#saved?.config;
    if (!wanted) throw new Error('Enter your Google client first.');
    const tokens = await signIn(this.#client(wanted), this.openBrowser, signal, this.request);
    await this.#save({ config: wanted, tokens, expired: false });
  }

  disconnect(): void {
    this.#saved = null;
    this.secrets.delete('google');
    this.onChange();
  }

  async #save(saved: Saved): Promise<void> {
    this.#saved = saved;
    await this.secrets.set('google', saved);
    this.onChange();
  }

  async #token(signal: AbortSignal): Promise<string> {
    const saved = this.#saved;
    if (!saved?.tokens) throw new Error('Connect Google in Integrations first.');
    if (saved.expired) throw new SignInExpired('Google');
    if (saved.tokens.expiresAt > Date.now() + 60_000) return saved.tokens.access;
    const old = saved.tokens;
    // Two calls at once must not refresh twice.
    this.#refreshing ??= refresh(this.#client(saved.config), old, signal, this.request).finally(
      () => {
        this.#refreshing = null;
      },
    );
    const tokens = await this.#refreshing;
    await this.#save({ ...saved, tokens });
    return tokens.access;
  }

  async call<T = undefined>(
    api: 'calendar' | 'gmail',
    path: string,
    options: Omit<ApiRequest<T>, 'service' | 'url' | 'headers'>,
  ): Promise<T> {
    try {
      const token = await this.#token(options.signal);
      return await callApi<T>(
        {
          ...options,
          service: 'Google',
          url: `${this.urls[api]}${path}`,
          headers: { Authorization: `Bearer ${token}` },
        },
        this.request,
      );
    } catch (error) {
      if (error instanceof SignInExpired && this.#saved && !this.#saved.expired) {
        await this.#save({ ...this.#saved, expired: true });
      }
      throw error;
    }
  }
}
