# Research notes

Checked on 2026-12-23. No code was copied from any of these sources.

## OpenAI

- [Function calling](https://developers.openai.com/api/docs/guides/function-calling): a tool result goes back as `function_call_output`, as text or as a list with images.
- [Reasoning](https://developers.openai.com/api/docs/guides/reasoning): with `store: false`, output items carry encrypted reasoning by default. Every item must be sent back unchanged.
- [Web search](https://developers.openai.com/api/docs/guides/tools-web-search): the `web_search` tool returns `url_citation` annotations. Citations must be visible and clickable. [Listed price](https://developers.openai.com/api/docs/pricing): $10 per 1,000 calls plus tokens.
- [Deprecations](https://developers.openai.com/api/docs/deprecations): `tts-1`, `tts-1-hd` and `gpt-4o-mini-tts` shut down on 2027-01-06. Link therefore speaks with the system's own voices.

## Google

- [OAuth for desktop apps](https://developers.google.com/identity/protocols/oauth2/native-app): system browser, loopback address and PKCE. Incremental consent is not available to desktop apps, so a changed choice means connecting again.
- [Token expiry](https://developers.google.com/identity/protocols/oauth2): refresh tokens last 7 days while the project's status is "Testing". Link needs a clear reconnect screen.
- [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes): `gmail.readonly` to read, `gmail.compose` for drafts and sending. Both are restricted. No scope allows drafts without sending, so Link's own gate has to provide that.
- [Calendar scopes](https://developers.google.com/workspace/calendar/api/auth): `calendar.events.owned` covers events on calendars the user owns, and nothing else.

## Other services

- [GitHub API versions](https://docs.github.com/en/rest/about-the-rest-api/api-versions): 2026-03-10 is current. Fine-grained tokens can be read-only.
- [Notion upgrade guide](https://developers.notion.com/guides/get-started/upgrade-guide-2026-12-01): version 2026-12-01; pages can be read and created as Markdown.
- [Spotify playback](https://developer.spotify.com/documentation/web-api/reference/start-a-users-playback) needs Premium. [Redirects](https://developer.spotify.com/documentation/web-api/concepts/redirect_uri) must use `127.0.0.1`, not `localhost`.
- [Home Assistant REST API](https://developers.home-assistant.io/docs/api/rest/): `POST /api/services/<domain>/<service>` with a long-lived token.
- [MCP TypeScript client v2](https://ts.sdk.modelcontextprotocol.io/v2/clients/connect): stdio and streamable HTTP. A failed tool call is a result with `isError`.
- [Electron notifications](https://www.electronjs.org/docs/latest/tutorial/notifications): Windows needs an app user model ID and a Start menu shortcut, which the installer creates.

## Permissions and injected instructions

- [The lethal trifecta](https://simonwillison.net/2025/Jun/16/the-lethal-trifecta/): private data, untrusted content and a way to send data out are dangerous together. Link tracks when a task has read untrusted content, and from then on asks before anything leaves the computer.
- [Rule of two, and why detection fails](https://www.sophos.com/en-us/blog/inside-the-lethal-trifecta-blast-radius-reduction-in-ai-agent-deployments): adaptive attacks get past filters. The rules are therefore in code, and the tests assume a model that obeys the attacker.
- [Memory as a target](https://www.csoonline.com/article/4184681): a poisoned memory can act long after the attack. Link refuses to save memories in a task that has read untrusted content, and shows every memory to the user.

## Libraries added

| Library                        | Licence    | Why                                           |
| ------------------------------ | ---------- | --------------------------------------------- |
| `unpdf`                        | MIT        | Reads PDF text by page, in a separate process |
| `ts-fsrs`                      | MIT        | Spaced repetition scheduling                  |
| `@modelcontextprotocol/client` | Apache-2.0 | Official MCP client                           |

SQLite comes with Electron's Node.js, so it adds no native module.
