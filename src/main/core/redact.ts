/** Removes anything that looks like an API key or bearer token. */
export function redact(text: string): string {
  return text
    .replace(/\bsk-[A-Za-z0-9_*-]{6,}/g, '[key hidden]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [key hidden]');
}

export function errorText(error: unknown): string {
  return redact(error instanceof Error ? error.message : 'Something went wrong.');
}
