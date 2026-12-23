import { useState, type ReactNode } from 'react';
import type { GOOGLE_ACCESS } from '../../../shared/assistant';
import type { RequestInput } from '../../../shared/ipc';
import { fieldStyle, Section } from '../settings/fields';
import { Button } from '../ui/button';
import { Empty, Panel, Rows } from '../ui/card';
import { link } from '../ui/link';
import { attempt, useHome } from './store';

type Connect = RequestInput<'service:connect'>;
type Service = Connect['service'];
type State = 'off' | 'connected' | 'expired';

const STATE: Record<State, { label: string; tone: string }> = {
  off: { label: 'Off', tone: 'bg-muted' },
  connected: { label: 'Connected', tone: 'bg-accent' },
  expired: { label: 'Reconnect needed', tone: 'bg-warn' },
};

function Input({
  label,
  value,
  onChange,
  hidden,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hidden?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block text-xs font-semibold">
      {label}
      <input
        type={hidden ? 'password' : 'text'}
        autoComplete="off"
        value={value}
        placeholder={placeholder}
        onChange={(event) => {
          onChange(event.target.value);
        }}
        className={`${fieldStyle} mt-1`}
      />
    </label>
  );
}

function Service({
  name,
  service,
  about,
  state,
  detail,
  build,
  children,
}: {
  name: string;
  service: Service;
  about: string;
  state: State;
  detail?: string;
  /** Null until the form is complete. */
  build: () => Connect | null;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const signsIn = service === 'google' || service === 'spotify';
  const run = async (work: Parameters<typeof attempt>[0]) => {
    setBusy(true);
    const done = await attempt(work);
    setBusy(false);
    if (done) setOpen(false);
  };
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2.5 text-sm font-semibold">
            {name}
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted">
              <span className={`size-2 rounded-full ${STATE[state].tone}`} />
              {STATE[state].label}
            </span>
          </p>
          <p className="mt-0.5 text-sm text-muted">{detail ?? about}</p>
        </div>
        {state === 'expired' && (service === 'google' || service === 'spotify') && (
          <Button
            tone="primary"
            disabled={busy}
            onClick={() => void run(link.request('service:reconnect', service))}
          >
            Reconnect
          </Button>
        )}
        {state !== 'off' && (
          <Button
            tone="danger"
            onClick={() => void attempt(link.request('service:disconnect', service))}
          >
            Disconnect
          </Button>
        )}
        <Button
          onClick={() => {
            setOpen(!open);
          }}
          aria-expanded={open}
        >
          {open ? 'Close' : state === 'off' ? 'Set up' : 'Change'}
        </Button>
      </div>
      {open && (
        <form
          aria-label={`${name} setup`}
          className="mt-3 max-w-md space-y-3 border-t border-line pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            const input = build();
            if (input) void run(link.request('service:connect', input));
          }}
        >
          {children}
          <div className="flex items-center gap-3">
            <Button type="submit" tone="primary" disabled={busy || !build()}>
              Connect
            </Button>
            {busy && (
              <p role="status" className="text-sm text-muted">
                {signsIn ? 'Finish in your browser' : 'Checking'}
              </p>
            )}
          </div>
        </form>
      )}
    </li>
  );
}

type Access = (typeof GOOGLE_ACCESS)[number];
const ACCESS: { value: Access; label: string; hint: string }[] = [
  { value: 'calendar', label: 'Calendar', hint: 'See and change events on calendars you own' },
  { value: 'readMail', label: 'Read email', hint: 'Find and summarise messages' },
  {
    value: 'sendMail',
    label: 'Write email',
    hint: 'Save drafts, and send after you click Approve',
  },
];

function GoogleSetup() {
  const google = useHome((state) => state.view?.connections.google);
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [access, setAccess] = useState<Access[]>(['calendar']);
  if (!google) return null;
  const names = ACCESS.filter((item) => google.access.includes(item.value)).map((item) =>
    item.label.toLowerCase(),
  );
  return (
    <Service
      name="Google"
      service="google"
      about="Calendar and Gmail, with your own Google client."
      state={google.state}
      {...(google.state === 'expired'
        ? { detail: 'Google ended the connection. Sign in again to go on.' }
        : names.length
          ? { detail: `Allowed: ${names.join(', ')}.` }
          : {})}
      build={() =>
        clientId.length >= 8 && clientSecret.length >= 8 && access.length
          ? { service: 'google', clientId, clientSecret, access }
          : null
      }
    >
      <Input label="Client ID" value={clientId} onChange={setClientId} />
      <Input label="Client secret" hidden value={clientSecret} onChange={setClientSecret} />
      <fieldset className="space-y-1.5">
        <legend className="mb-1 text-xs font-semibold">Allow</legend>
        {ACCESS.map((item) => (
          <label key={item.value} className="flex items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={access.includes(item.value)}
              onChange={(event) => {
                setAccess(
                  event.target.checked
                    ? [...access, item.value]
                    : access.filter((value) => value !== item.value),
                );
              }}
              className="mt-0.5 size-4 accent-accent"
            />
            <span>
              {item.label}
              <span className="block text-xs text-muted">{item.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
    </Service>
  );
}

function GitHubSetup({ state }: { state: State }) {
  const [token, setToken] = useState('');
  return (
    <Service
      name="GitHub"
      service="github"
      about="Read issues and pull requests. Link cannot change anything there."
      state={state}
      build={() => ({ service: 'github', token: token || null })}
    >
      <Input
        label="Read-only token (leave empty for public repositories)"
        hidden
        placeholder="github_pat_"
        value={token}
        onChange={setToken}
      />
    </Service>
  );
}

function NotionSetup({ state }: { state: State }) {
  const [token, setToken] = useState('');
  return (
    <Service
      name="Notion"
      service="notion"
      about="Search and read the pages you share with Link, and add pages after you approve."
      state={state}
      build={() => (token.length >= 8 ? { service: 'notion', token } : null)}
    >
      <Input label="Connection token" hidden value={token} onChange={setToken} />
    </Service>
  );
}

function SpotifySetup({ state }: { state: State }) {
  const [clientId, setClientId] = useState('');
  return (
    <Service
      name="Spotify"
      service="spotify"
      about="Play and pause music. Needs Spotify Premium."
      state={state}
      build={() => (clientId.length >= 8 ? { service: 'spotify', clientId } : null)}
    >
      <Input label="Client ID" value={clientId} onChange={setClientId} />
    </Service>
  );
}

function HomeSetup({ state }: { state: State }) {
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  return (
    <Service
      name="Home Assistant"
      service="home"
      about="Lights and other devices. Locks, doors and alarms always need your click."
      state={state}
      build={() =>
        URL.canParse(url) && token.length >= 8 ? { service: 'home', url, token } : null
      }
    >
      <Input
        label="Address"
        placeholder="http://homeassistant.local:8123"
        value={url}
        onChange={setUrl}
      />
      <Input label="Long-lived access token" hidden value={token} onChange={setToken} />
    </Service>
  );
}

function Folders() {
  const files = useHome((state) => state.view?.files);
  if (!files) return null;
  return (
    <Panel
      title="Folders"
      action={
        <div className="flex gap-2">
          {files.lastChange && (
            <Button onClick={() => void attempt(link.request('files:undo'))}>
              Undo last move ({files.lastChange.count})
            </Button>
          )}
          <Button onClick={() => void attempt(link.request('files:add'))}>Add a folder</Button>
        </div>
      }
    >
      {files.folders.length === 0 ? (
        <Empty>
          Link cannot see your files until you add a folder. It then finds, reads and sorts files
          there. It never deletes one.
        </Empty>
      ) : (
        <Rows>
          {files.folders.map((folder) => (
            <li key={folder.id} className="flex items-center gap-3 px-4 py-2">
              <p className="min-w-0 flex-1 text-sm">
                <span className="font-semibold">{folder.name}</span>
                <span className="block truncate text-xs text-muted">{folder.path}</span>
              </p>
              <Button
                tone="quiet"
                onClick={() => void attempt(link.request('files:remove', folder.id))}
              >
                Remove
              </Button>
            </li>
          ))}
        </Rows>
      )}
    </Panel>
  );
}

export function Integrations() {
  const connections = useHome((state) => state.view?.connections);
  if (!connections) return null;
  return (
    <Section
      title="Integrations"
      intro="Everything here is off until you turn it on. Tokens are encrypted on this computer and go only to the service they belong to. What Link reads there is sent to OpenAI when you ask about it."
    >
      <Folders />
      <Panel title="Services">
        <Rows>
          <GoogleSetup />
          <GitHubSetup state={connections.github.state} />
          <NotionSetup state={connections.notion.state} />
          <SpotifySetup state={connections.spotify.state} />
          <HomeSetup state={connections.home.state} />
        </Rows>
      </Panel>
    </Section>
  );
}
