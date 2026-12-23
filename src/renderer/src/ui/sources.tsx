import type { Source } from '../../../shared/task';
import { link } from './link';

function host(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** The pages that an answer cites. The main process opens only addresses it has listed itself. */
export function Sources({ sources }: { sources: Source[] }) {
  if (sources.length === 0) return null;
  return (
    <ul aria-label="Sources" className="flex flex-wrap gap-2">
      {sources.map((source) => (
        <li key={source.url}>
          <button
            type="button"
            title={source.url}
            onClick={() => void link.request('source:open', source.url)}
            className="max-w-72 truncate rounded-lg border border-line px-2.5 py-1 text-xs text-muted transition duration-150 hover:border-accent hover:text-text"
          >
            <span className="font-semibold text-text">{host(source.url)}</span> {source.title}
          </button>
        </li>
      ))}
    </ul>
  );
}
