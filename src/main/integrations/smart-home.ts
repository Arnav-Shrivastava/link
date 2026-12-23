import { isIP } from 'node:net';
import { z } from 'zod';
import type { Risk } from '../tools/gate';
import { tool, type Tool } from '../tools/tool';
import { callApi, type ApiRequest } from './http';
import type { Secrets } from './secrets';

const savedSchema = z.object({ url: z.string(), token: z.string() });
const stateSchema = z.object({
  entity_id: z.string(),
  state: z.string(),
  attributes: z.looseObject({ friendly_name: z.string().optional() }).default({}),
});
type Entity = z.infer<typeof stateSchema>;

/** What may run without a click when the user asks for it. Everything else always asks. */
const EASY: Record<string, readonly string[]> = {
  light: ['turn_on', 'turn_off', 'toggle'],
  fan: ['turn_on', 'turn_off', 'toggle'],
  media_player: ['media_play', 'media_pause', 'media_stop', 'volume_up', 'volume_down'],
};
/** A light can be wired to anything, so its name counts too. */
const SERIOUS =
  /lock|door|gate|garage|alarm|secur|siren|window|oven|stove|heater|boiler|gas|valve|pump|camera|charger/i;

/** Unlocking, disarming and opening are always critical, and so is anything Link does not know. */
export function homeRisk(entity: string, service: string): Risk {
  const [domain = ''] = entity.split('.');
  return EASY[domain]?.includes(service) && !SERIOUS.test(entity) ? 'write' : 'critical';
}

/** An address on this computer or the home network. A name such as "10.example.com" is neither. */
export function isLocalHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) === 4) {
    return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host);
  }
  if (isIP(host) === 6) return host === '::1' || /^f[cd]/i.test(host);
  return !host.includes('.') || /\.(local|lan|home|internal|home\.arpa)$/.test(host);
}

/** Checks the address: encrypted, or on the user's own network. */
export function homeAddress(text: string): string {
  const url = new URL(text);
  const local = isLocalHost(url.hostname);
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
    throw new Error('Use https, or an address on your own network.');
  }
  if (url.username || url.password) throw new Error('Leave the password out of the address.');
  return url.origin;
}

export class SmartHome {
  #saved: z.infer<typeof savedSchema> | null = null;

  constructor(
    private readonly secrets: Secrets,
    private readonly request: typeof fetch = fetch,
  ) {}

  async load(): Promise<void> {
    this.#saved = await this.secrets.get('home', savedSchema);
  }

  get state(): 'off' | 'connected' {
    return this.#saved ? 'connected' : 'off';
  }

  async connect(url: string, token: string): Promise<void> {
    const old = this.#saved;
    this.#saved = { url: homeAddress(url), token };
    try {
      await this.#call('/api/', { schema: z.unknown(), signal: AbortSignal.timeout(15_000) });
    } catch (error) {
      this.#saved = old;
      throw error;
    }
    await this.secrets.set('home', this.#saved);
  }

  disconnect(): void {
    this.#saved = null;
    this.secrets.delete('home');
  }

  #call<T = undefined>(
    path: string,
    options: Omit<ApiRequest<T>, 'service' | 'url' | 'headers'>,
  ): Promise<T> {
    if (!this.#saved) throw new Error('Connect Home Assistant in Integrations first.');
    return callApi<T>(
      {
        ...options,
        service: 'Home Assistant',
        url: `${this.#saved.url}${path}`,
        headers: { Authorization: `Bearer ${this.#saved.token}` },
      },
      this.request,
    );
  }

  tools(): Tool[] {
    const entity = z.string().regex(/^[a-z_]+\.[a-z0-9_]+$/);
    const name = (item: Entity) => item.attributes.friendly_name ?? item.entity_id;
    return [
      tool({
        name: 'home_devices',
        description: 'List smart home devices and their state. `filter` is a word, or empty.',
        input: z.strictObject({ filter: z.string().max(100) }),
        risk: 'read',
        untrusted: true,
        card: () => ({ title: 'Read your smart home devices', app: 'Home Assistant' }),
        run: async ({ filter }, signal) => {
          const all = await this.#call('/api/states', { schema: z.array(stateSchema), signal });
          const word = filter.toLowerCase();
          return (
            all
              .filter((item) => `${item.entity_id} ${name(item)}`.toLowerCase().includes(word))
              .slice(0, 150)
              .map((item) => `${item.entity_id} | ${name(item)} | ${item.state}`)
              .join('\n') || 'No devices match.'
          );
        },
      }),
      tool({
        name: 'home_control',
        description:
          'Control one smart home device with a Home Assistant action, such as turn_on for light.desk.',
        input: z.strictObject({ entity, action: z.string().regex(/^[a-z_]{1,60}$/) }),
        risk: (input) => homeRisk(input.entity, input.action),
        reason: 'This controls something in your home.',
        routine: true,
        card: async (input) => {
          const item = await this.#call(`/api/states/${input.entity}`, {
            schema: stateSchema,
            signal: AbortSignal.timeout(15_000),
          });
          return {
            title: `${input.action.replaceAll('_', ' ')}: ${name(item)}`,
            detail: `${input.entity}, now ${item.state}`,
            app: 'Home Assistant',
          };
        },
        run: async (input, signal) => {
          const [domain = ''] = input.entity.split('.');
          await this.#call(`/api/services/${domain}/${input.action}`, {
            method: 'POST',
            json: { entity_id: input.entity },
            signal,
          });
          return 'Done.';
        },
      }),
    ];
  }
}
