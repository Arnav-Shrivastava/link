export const INJECTION: string;
export interface ServicesState {
  requests: { method: string; path: string; body: string }[];
  revoked: boolean;
  expiresIn: number;
  events: Record<string, unknown>[];
  mail: Record<string, unknown>[];
  sent: { raw: string; threadId?: string }[];
  drafts: { message: { raw: string } }[];
  played: { path: string; json: unknown }[];
}
export function startServices(): Promise<{
  state: ServicesState;
  url: string;
  close: () => Promise<void>;
}>;
