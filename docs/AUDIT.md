# Audit

2026-12-23, before the assistant work. Run on the Windows development PC.

## What was run

| Check                            | Result                                                                  |
| -------------------------------- | ----------------------------------------------------------------------- |
| Typecheck, unit tests (212)      | Passed                                                                  |
| Lint                             | Failed only on an unformatted, untracked prompt file, now ignored       |
| Build and smoke test in Electron | Passed                                                                  |
| `npm audit`                      | No known problems in what ships. Development tools have some advisories |

## Found, and what was done

| Finding                                                                                  | Severity | Action                                                                 |
| ---------------------------------------------------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| History keeps the user's requests as plain text in `history.json`                        | Medium   | Moved into the encrypted store; the old file is imported, then deleted |
| Nothing limits spending across tasks. The token budget covers one task only              | Medium   | Daily and monthly caps, checked before every model call                |
| Adding any setting would reset every existing setting, including the user's blocked apps | Medium   | Missing settings take their defaults; invalid files still fall back    |
| Every request that is not a simple command operates the screen, even a question          | Low      | A router answers, calls a tool, asks, or uses the screen               |
| The installed app does not open on this PC, probably because of Norton 360               | High     | Not fixable in code. Steps are in `MY_SETUP.md`                        |

The existing safety gate for screen actions was read in full and is unchanged. It remains the only route to the mouse and keyboard.
