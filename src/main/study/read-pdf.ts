import { utilityProcess } from 'electron';
import workerPath from './pdf-worker?modulePath';

const TIMEOUT_MS = 60_000;

export async function readPdf(data: Uint8Array): Promise<string[]> {
  const worker = utilityProcess.fork(workerPath, [], { stdio: 'ignore' });
  try {
    const pages = await new Promise<string[] | null>((resolve) => {
      const timer = setTimeout(() => {
        resolve(null);
      }, TIMEOUT_MS);
      timer.unref();
      worker.on('message', (message: { pages: string[] | null }) => {
        resolve(message.pages);
      });
      worker.on('exit', () => {
        resolve(null);
      });
      worker.postMessage(data);
    });
    if (!pages) {
      throw new Error('Link could not read this PDF. It may be damaged, locked or too long.');
    }
    return pages;
  } finally {
    worker.kill();
  }
}
