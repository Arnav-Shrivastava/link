import type { SpeechView } from '../../../shared/ipc';
import { Button } from '../ui/button';
import { link } from '../ui/link';

export function SpeechModel({ speech }: { speech: SpeechView }) {
  return (
    <div className="max-w-xl rounded-xl border border-line bg-raised p-4">
      <div className="flex items-center gap-4">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">On-device speech recognition</p>
          <p className="text-sm text-muted">
            {speech.state === 'ready'
              ? 'Ready. Your voice stays on this computer.'
              : `English, ${speech.sizeMb} MB download from Hugging Face. Your voice stays on this computer.`}
          </p>
        </div>
        {speech.state === 'ready' ? (
          <Button onClick={() => void link.request('speech:remove')}>Remove</Button>
        ) : (
          <Button
            tone="primary"
            disabled={speech.state === 'downloading'}
            onClick={() => void link.request('speech:install')}
          >
            {speech.state === 'downloading' ? `${Math.round(speech.progress * 100)}%` : 'Download'}
          </Button>
        )}
      </div>
      {speech.state === 'downloading' && (
        <progress
          aria-label="Download progress"
          value={speech.progress}
          className="mt-3 h-1.5 w-full accent-accent"
        />
      )}
      {speech.message && (
        <p role="status" className="mt-2 text-sm text-danger">
          {speech.message}
        </p>
      )}
    </div>
  );
}
