import { z } from 'zod';
import { tool, type Tool } from '../tools/tool';
import type { ConnectionState } from './google';
import { callApi, SignInExpired, type ApiRequest } from './http';
import { refresh, signIn, tokensSchema, type OAuthClient } from './oauth';
import type { Secrets } from './secrets';

const savedSchema = z.object({
  clientId: z.string(),
  tokens: tokensSchema,
  expired: z.boolean(),
});
type Saved = z.infer<typeof savedSchema>;

const found = z.object({ uri: z.string(), name: z.string() });
const list = z.object({ items: z.array(found.nullable()) }).optional();
const searchSchema = z.object({ tracks: list, playlists: list, albums: list, artists: list });

export interface SpotifyUrls {
  auth: string;
  token: string;
  api: string;
}
export const SPOTIFY_URLS: SpotifyUrls = {
  auth: 'https://accounts.spotify.com/authorize',
  token: 'https://accounts.spotify.com/api/token',
  api: 'https://api.spotify.com/v1',
};

/** Plays and pauses music in the user's own Spotify app. Needs Spotify Premium. */
export class Spotify {
  #saved: Saved | null = null;

  constructor(
    private readonly secrets: Secrets,
    private readonly urls: SpotifyUrls,
    private readonly openBrowser: (url: string) => Promise<void>,
    private readonly onChange: () => void,
    private readonly request: typeof fetch = fetch,
  ) {}

  async load(): Promise<void> {
    this.#saved = await this.secrets.get('spotify', savedSchema);
  }

  get state(): ConnectionState {
    return !this.#saved ? 'off' : this.#saved.expired ? 'expired' : 'connected';
  }

  #client(clientId: string): OAuthClient {
    return {
      service: 'Spotify',
      authUrl: this.urls.auth,
      tokenUrl: this.urls.token,
      clientId,
      clientSecret: null,
      scopes: ['user-modify-playback-state'],
    };
  }

  async connect(clientId: string | null, signal: AbortSignal): Promise<void> {
    const id = clientId ?? this.#saved?.clientId;
    if (!id) throw new Error('Enter your Spotify client ID first.');
    const tokens = await signIn(this.#client(id), this.openBrowser, signal, this.request);
    await this.#save({ clientId: id, tokens, expired: false });
  }

  disconnect(): void {
    this.#saved = null;
    this.secrets.delete('spotify');
    this.onChange();
  }

  async #save(saved: Saved): Promise<void> {
    this.#saved = saved;
    await this.secrets.set('spotify', saved);
    this.onChange();
  }

  async #call<T = undefined>(
    path: string,
    options: Omit<ApiRequest<T>, 'service' | 'url' | 'headers'>,
  ): Promise<T> {
    if (!this.#saved) throw new Error('Connect Spotify in Integrations first.');
    if (this.#saved.expired) throw new SignInExpired('Spotify');
    try {
      if (this.#saved.tokens.expiresAt < Date.now() + 60_000) {
        const { clientId, tokens } = this.#saved;
        const next = await refresh(this.#client(clientId), tokens, options.signal, this.request);
        await this.#save({ ...this.#saved, tokens: next });
      }
      return await callApi<T>(
        {
          ...options,
          service: 'Spotify',
          url: `${this.urls.api}${path}`,
          headers: { Authorization: `Bearer ${this.#saved.tokens.access}` },
          explain: {
            403: 'Spotify did not allow that. Playing music needs Spotify Premium.',
            404: 'No Spotify player is active. Open Spotify, play anything once, and try again.',
          },
        },
        this.request,
      );
    } catch (error) {
      if (error instanceof SignInExpired) await this.#save({ ...this.#saved, expired: true });
      throw error;
    }
  }

  tools(): Tool[] {
    return [
      tool({
        name: 'spotify_play',
        description: 'Play music in Spotify. An empty query resumes what was playing.',
        input: z.strictObject({
          query: z.string().max(200),
          kind: z.enum(['track', 'playlist', 'album', 'artist']),
        }),
        risk: 'write',
        routine: true,
        card: ({ query, kind }) => ({
          title: query ? `Play the ${kind} "${query}"` : 'Resume the music',
          app: 'Spotify',
        }),
        run: async ({ query, kind }, signal) => {
          if (!query) {
            await this.#call('/me/player/play', { method: 'PUT', signal });
            return 'Done. The music is playing.';
          }
          const search = new URLSearchParams({ q: query, type: kind, limit: '5' });
          const reply = await this.#call(`/search?${search.toString()}`, {
            schema: searchSchema,
            signal,
          });
          const item = reply[`${kind}s`]?.items.find((entry) => entry !== null);
          if (!item) throw new Error(`Spotify has no ${kind} for "${query}".`);
          await this.#call('/me/player/play', {
            method: 'PUT',
            json: kind === 'track' ? { uris: [item.uri] } : { context_uri: item.uri },
            signal,
          });
          return 'Done. The music is playing.';
        },
      }),
      tool({
        name: 'spotify_control',
        description: 'Pause the music, or go to the next or previous track.',
        input: z.strictObject({ action: z.enum(['pause', 'next', 'previous']) }),
        risk: 'write',
        routine: true,
        card: ({ action }) => ({
          title: action === 'pause' ? 'Pause the music' : `Go to the ${action} track`,
          app: 'Spotify',
        }),
        run: async ({ action }, signal) => {
          await this.#call(`/me/player/${action}`, {
            method: action === 'pause' ? 'PUT' : 'POST',
            signal,
          });
          return 'Done.';
        },
      }),
    ];
  }
}
