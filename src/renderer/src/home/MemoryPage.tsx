import { useState } from 'react';
import { MEMORY_KINDS, type Memory } from '../../../shared/assistant';
import { fieldStyle, Section } from '../settings/fields';
import { Button } from '../ui/button';
import { DeleteButton, Empty, Panel, Rows } from '../ui/card';
import { link } from '../ui/link';
import { attempt, useHome } from './store';

const LABEL = {
  preference: 'Preferences',
  person: 'People',
  project: 'Projects',
  routine: 'Routines',
};
const ONE = { preference: 'Preference', person: 'Person', project: 'Project', routine: 'Routine' };

function Editor({ item, onDone }: { item: Memory | null; onDone?: () => void }) {
  const [text, setText] = useState(item?.text ?? '');
  const [kind, setKind] = useState<Memory['kind']>(item?.kind ?? 'preference');
  return (
    <form
      className="flex flex-1 flex-wrap gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!text.trim()) return;
        void attempt(link.request('memory:save', { id: item?.id ?? null, kind, text })).then(
          (saved) => {
            if (!saved) return;
            if (!item) setText('');
            onDone?.();
          },
        );
      }}
    >
      <select
        aria-label="Kind"
        value={kind}
        onChange={(event) => {
          setKind(event.target.value as Memory['kind']);
        }}
        className={`${fieldStyle} w-32!`}
      >
        {MEMORY_KINDS.map((value) => (
          <option key={value} value={value}>
            {ONE[value]}
          </option>
        ))}
      </select>
      <input
        aria-label={item ? 'Edit memory' : 'New memory'}
        placeholder="For example: I like short replies"
        value={text}
        maxLength={500}
        onChange={(event) => {
          setText(event.target.value);
        }}
        className={`${fieldStyle} w-auto! min-w-48 flex-1`}
      />
      <Button type="submit" className="h-10">
        {item ? 'Save' : 'Remember'}
      </Button>
    </form>
  );
}

export function MemoryPage() {
  const memories = useHome((state) => state.view?.memories) ?? [];
  const [editing, setEditing] = useState<string | null>(null);

  return (
    <Section
      title="Memory"
      intro="What Link knows about you, only because you asked it to. It is encrypted on this computer and sent to OpenAI with your requests. Link refuses passwords, keys, identity, financial and health details."
    >
      <Editor item={null} />
      {memories.length === 0 && (
        <Empty>
          Nothing yet. Add something above, or say “remember that I like short replies”.
        </Empty>
      )}
      {MEMORY_KINDS.filter((kind) => memories.some((item) => item.kind === kind)).map((kind) => (
        <Panel key={kind} title={LABEL[kind]}>
          <Rows>
            {memories
              .filter((item) => item.kind === kind)
              .map((item) => (
                <li key={item.id} className="flex items-center gap-2 px-4 py-2">
                  {editing === item.id ? (
                    <Editor
                      item={item}
                      onDone={() => {
                        setEditing(null);
                      }}
                    />
                  ) : (
                    <>
                      <p className="min-w-0 flex-1 text-sm break-words select-text">{item.text}</p>
                      <Button
                        tone="quiet"
                        onClick={() => {
                          setEditing(item.id);
                        }}
                      >
                        Edit
                      </Button>
                    </>
                  )}
                  <DeleteButton
                    label={`Delete ${item.text}`}
                    onDelete={() => void attempt(link.request('memory:delete', item.id))}
                  />
                </li>
              ))}
          </Rows>
        </Panel>
      ))}
      {memories.length > 0 && (
        <div className="flex items-center gap-2">
          <Button onClick={() => void attempt(link.request('memory:export'))}>Export</Button>
          <span className="ml-auto text-sm text-muted">Delete everything</span>
          <DeleteButton
            label="Delete all memories"
            onDelete={() => void attempt(link.request('memory:clear'))}
          />
        </div>
      )}
    </Section>
  );
}
