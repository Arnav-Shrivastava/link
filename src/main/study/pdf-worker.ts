// Runs in its own process: a broken or hostile PDF can only take this one down.
import { extractPages } from './pdf';

process.parentPort.once('message', (event) => {
  extractPages(event.data as Uint8Array).then(
    (pages) => {
      process.parentPort.postMessage({ pages });
    },
    () => {
      process.parentPort.postMessage({ pages: null });
    },
  );
});
