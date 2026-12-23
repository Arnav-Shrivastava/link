import { join } from 'node:path';
import type { ConnectionsView } from '../../shared/assistant';
import { OK, outcomeOf } from '../assistant/feature';
import type { Encryption } from '../core/key-vault';
import type { Tool } from '../tools/tool';
import type { Handlers } from '../ui/ipc';
import { calendarTools } from './calendar';
import { GitHub } from './github';
import { mailReadTools, mailSendTools } from './gmail';
import { Google, GOOGLE_URLS } from './google';
import { Notion } from './notion';
import { Secrets } from './secrets';
import { SmartHome } from './smart-home';
import { Spotify, SPOTIFY_URLS } from './spotify';

export interface HubOptions {
  folder: string;
  encryption: Encryption;
  openBrowser: (url: string) => Promise<void>;
  onChange: () => void;
  /** Development copies only: one address that stands in for every service. */
  testServer: string | null;
}

/** The outside services. Each one is off, and offers no tools, until the user connects it. */
export async function createHub(options: HubOptions) {
  const { openBrowser, onChange, testServer: test } = options;
  const secrets = new Secrets(join(options.folder, 'secrets'), options.encryption);
  const google = new Google(
    secrets,
    test
      ? {
          auth: `${test}/google/auth`,
          token: `${test}/google/token`,
          calendar: `${test}/google/calendar`,
          gmail: `${test}/google/gmail`,
        }
      : GOOGLE_URLS,
    openBrowser,
    onChange,
  );
  const spotify = new Spotify(
    secrets,
    test
      ? {
          auth: `${test}/spotify/auth`,
          token: `${test}/spotify/token`,
          api: `${test}/spotify/api`,
        }
      : SPOTIFY_URLS,
    openBrowser,
    onChange,
  );
  const github = new GitHub(secrets, 'https://api.github.com');
  const notion = new Notion(secrets, test ? `${test}/notion` : 'https://api.notion.com/v1');
  const home = new SmartHome(secrets);
  await Promise.all([google, spotify, github, notion, home].map((service) => service.load()));

  /** Only one sign-in page at a time. */
  let signingIn: AbortController | null = null;
  const signInWith = (work: (signal: AbortSignal) => Promise<void>) => {
    signingIn?.abort(new Error('You started another sign-in.'));
    const current = new AbortController();
    signingIn = current;
    return work(current.signal);
  };

  const tools = (): Tool[] => [
    ...(google.allows('calendar') ? calendarTools(google) : []),
    ...(google.allows('readMail') ? mailReadTools(google) : []),
    ...(google.allows('sendMail') ? mailSendTools(google) : []),
    ...(github.state === 'connected' ? github.tools() : []),
    ...(notion.state === 'connected' ? notion.tools() : []),
    ...(spotify.state === 'off' ? [] : spotify.tools()),
    ...(home.state === 'connected' ? home.tools() : []),
  ];

  const view = (): ConnectionsView => ({
    google: { state: google.state, access: google.access, canReconnect: google.canReconnect },
    github: { state: github.state },
    notion: { state: notion.state },
    spotify: { state: spotify.state },
    home: { state: home.state },
  });

  const handlers = {
    'service:connect': (input) =>
      outcomeOf(async () => {
        switch (input.service) {
          case 'google': {
            const { clientId, clientSecret, access } = input;
            await signInWith((signal) =>
              google.connect({ clientId, clientSecret, access }, signal),
            );
            break;
          }
          case 'spotify':
            await signInWith((signal) => spotify.connect(input.clientId, signal));
            break;
          case 'github':
            await github.connect(input.token);
            break;
          case 'notion':
            await notion.connect(input.token);
            break;
          case 'home':
            await home.connect(input.url, input.token);
            break;
        }
        onChange();
      }),
    'service:reconnect': (service) =>
      outcomeOf(() =>
        signInWith((signal) =>
          service === 'google' ? google.connect(null, signal) : spotify.connect(null, signal),
        ),
      ),
    'service:disconnect': (service) => {
      const all = { google, spotify, github, notion, home };
      all[service].disconnect();
      onChange();
      return OK;
    },
  } satisfies Partial<Handlers>;

  return { google, secrets, tools, view, handlers };
}
