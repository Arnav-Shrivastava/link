/** Keeps text from closing the block that marks it as data. */
const quote = (text: string) => JSON.stringify(text).replaceAll('<', '\\u003c');

const LIMIT = 40_000;

/** Wraps text that other people may have written, so that the model sees it as data. */
export function asData(source: string, text: string): string {
  const cut = text.length > LIMIT ? `${text.slice(0, LIMIT)} [cut short]` : text;
  return `<untrusted_data source=${quote(source)}>\n${quote(cut)}\n</untrusted_data>`;
}
