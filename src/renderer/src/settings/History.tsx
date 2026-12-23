import { useEffect, useState } from 'react';
import type { HistoryEntry } from '../../../shared/ipc';
import { Button } from '../ui/button';
import { link } from '../ui/link';
import { Section } from './fields';

export function HistorySection() {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  useEffect(() => {
    void link.request('history:get').then(setEntries);
  }, []);

  return (
    <Section
      title="History"
      intro="What Link did, as text on this computer. Screenshots, audio and the text Link typed are never saved."
    >
      {entries?.length === 0 && (
        <p className="text-sm text-muted">Nothing yet. Tasks appear here after they finish.</p>
      )}
      {!!entries?.length && (
        <>
          <Button
            tone="danger"
            onClick={() => {
              void link.request('history:clear').then(() => {
                setEntries([]);
              });
            }}
          >
            Clear history
          </Button>
          <ul className="max-w-xl divide-y divide-line rounded-xl border border-line bg-raised">
            {entries.map((entry) => (
              <li key={entry.at}>
                <details className="px-4 py-3">
                  <summary className="cursor-pointer text-sm font-medium break-words">
                    {entry.goal}
                    <span className="ml-2 font-normal text-muted">
                      {new Date(entry.at).toLocaleString()}
                    </span>
                  </summary>
                  <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted">
                    {entry.actions.map((action, index) => (
                      <li key={index}>{action}</li>
                    ))}
                  </ol>
                  <p className="mt-2 text-sm">{entry.outcome}</p>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}
