import { useState } from 'react';
import type { ExtensionView } from '../../../shared/assistant';
import { Button } from '../ui/button';
import { DeleteButton, Empty, Panel, Rows } from '../ui/card';
import { link } from '../ui/link';
import { Input } from './Input';
import { attempt, useHome } from './store';

export function Extensions() {
  const extensions = useHome((state) => state.view?.extensions);
  const [adding, setAdding] = useState(false);
  if (!extensions) return null;
  return (
    <Panel
      title="Extensions"
      action={
        <Button
          aria-expanded={adding}
          onClick={() => {
            setAdding(!adding);
          }}
        >
          {adding ? 'Close' : 'Add an extension'}
        </Button>
      }
    >
      {adding && (
        <AddForm
          onDone={() => {
            setAdding(false);
          }}
        />
      )}
      {extensions.length === 0 ? (
        <Empty>
          Connect tools from any MCP server. An extension starts switched off, you allow its tools
          one by one, and Link asks before every use.
        </Empty>
      ) : (
        <Rows>
          {extensions.map((extension) => (
            <Extension key={extension.id} extension={extension} />
          ))}
        </Rows>
      )}
    </Panel>
  );
}

const STATE = { allowed: 'Allowed', off: 'Off', changed: 'Changed since you allowed it' };

function Extension({ extension }: { extension: ExtensionView }) {
  const { id, name, on, tools } = extension;
  return (
    <li className="px-4 py-3">
      <div className="flex items-center gap-2">
        <p className="min-w-0 flex-1 text-sm">
          <span className="font-semibold">{name}</span>
          <span className="block truncate text-xs text-muted">{extension.from}</span>
        </p>
        <Button onClick={() => void attempt(link.request('extension:turn', { id, on: !on }))}>
          {on ? 'Turn off' : 'Turn on'}
        </Button>
        <DeleteButton
          label={`Remove ${name}`}
          onDelete={() => void attempt(link.request('extension:remove', id))}
        />
      </div>
      {extension.connecting && (
        <p role="status" className="mt-2 text-sm text-muted">
          Connecting
        </p>
      )}
      {extension.problem && <p className="mt-2 text-sm text-danger">{extension.problem}</p>}
      {tools.length > 0 && (
        <ul className="mt-3 space-y-2.5 border-t border-line pt-3">
          {tools.map((tool) => (
            <li key={tool.name}>
              <label className="flex items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={tool.state === 'allowed'}
                  onChange={(event) =>
                    void attempt(
                      link.request('extension:allow', {
                        id,
                        tool: tool.name,
                        allowed: event.target.checked,
                      }),
                    )
                  }
                  className="mt-0.5 size-4 accent-accent"
                />
                <span className="min-w-0">
                  <span className="font-medium">{tool.name}</span>{' '}
                  <span className={tool.state === 'changed' ? 'text-warn' : 'text-muted'}>
                    {STATE[tool.state]}
                  </span>
                  <span className="mt-0.5 line-clamp-3 block text-xs break-words text-muted">
                    {tool.description}
                  </span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function AddForm({ onDone }: { onDone: () => void }) {
  const [kind, setKind] = useState<'web' | 'program'>('web');
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [token, setToken] = useState('');
  const [command, setCommand] = useState('');
  const ready = name.trim() && (kind === 'web' ? URL.canParse(address) : command.trim());
  return (
    <form
      aria-label="New extension"
      className="mb-3 space-y-3 rounded-xl border border-line bg-raised p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const [program = '', ...args] = command.trim().split(/\s+/);
        const from =
          kind === 'web'
            ? { kind, url: address, token: token.length >= 8 ? token : null }
            : { kind, command: program, args };
        void attempt(link.request('extension:add', { name, from })).then((saved) => {
          if (saved) onDone();
        });
      }}
    >
      <div role="group" aria-label="Kind of extension" className="flex gap-2">
        {(['web', 'program'] as const).map((value) => (
          <Button
            key={value}
            tone={kind === value ? 'primary' : 'plain'}
            aria-pressed={kind === value}
            onClick={() => {
              setKind(value);
            }}
          >
            {value === 'web' ? 'Web address' : 'Program on this computer'}
          </Button>
        ))}
      </div>
      <div className="max-w-md space-y-3">
        <Input label="Name" value={name} onChange={setName} />
        {kind === 'web' ? (
          <>
            <Input
              label="Address"
              placeholder="https://example.com/mcp"
              value={address}
              onChange={setAddress}
            />
            <Input label="Token, if it needs one" hidden value={token} onChange={setToken} />
          </>
        ) : (
          <>
            <Input
              label="Command"
              placeholder="npx -y some-mcp-server"
              value={command}
              onChange={setCommand}
            />
            <p className="text-sm text-warn">
              This program runs with your rights and outside Link’s checks. Add only programs you
              trust.
            </p>
          </>
        )}
      </div>
      <Button type="submit" tone="primary" disabled={!ready}>
        Add
      </Button>
    </form>
  );
}
