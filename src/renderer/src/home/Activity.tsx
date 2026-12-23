import { useEffect, useState } from 'react';
import type { ActivityEntry } from '../../../shared/assistant';
import { Section } from '../settings/fields';
import { DeleteButton } from '../ui/card';
import { momentInline } from '../ui/dates';
import { link } from '../ui/link';

const KIND = { task: 'Request', tool: 'Tool', background: 'Background' };

export function Activity() {
  const [entries, setEntries] = useState<ActivityEntry[] | null>(null);
  useEffect(() => {
    void link.request('activity:get').then(setEntries);
  }, []);

  return (
    <Section
      title="Activity"
      intro="Everything Link did, encrypted on this computer. Screenshots, audio, message bodies and the text Link typed are never saved."
    >
      {entries?.length === 0 && (
        <p className="text-sm text-muted">Nothing yet. Requests appear here after they finish.</p>
      )}
      {!!entries?.length && (
        <>
          <DeleteButton
            label="Clear all activity"
            text="Clear activity"
            onDelete={() => {
              void link.request('activity:clear').then(() => {
                setEntries([]);
              });
            }}
          />
          <ul className="divide-y divide-line rounded-xl border border-line bg-raised">
            {entries.map((entry) => (
              <li key={entry.id}>
                <details className="px-4 py-3">
                  <summary className="cursor-pointer text-sm font-medium break-words">
                    {entry.title}
                    <span className="ml-2 font-normal text-muted">
                      {KIND[entry.kind]}, {momentInline(entry.at)}
                    </span>
                  </summary>
                  {entry.details.length > 0 && (
                    <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
                      {entry.details.map((line, index) => (
                        <li key={index}>{line}</li>
                      ))}
                    </ol>
                  )}
                  <p className="mt-2 text-sm break-words whitespace-pre-wrap">{entry.outcome}</p>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
