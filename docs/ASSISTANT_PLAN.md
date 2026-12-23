# Assistant plan

```
 request ─► local command? ─► yes ─► tool or screen action, no AI call
                │ no
                ▼
          router (model with tools)
     answer │ ask me │ call a tool │ use the screen
                          │              │
                    permission gate    Actor and judge (unchanged)
                          │
                       tool runs ─► activity log
```

## Foundation

- **Router:** `src/main/assistant/loop.ts`. The model answers, asks, calls a tool, or hands the user's own words to the existing screen agent.
- **Tools:** each has a zod input, a risk (`read`, `write`, `critical`), and flags for untrusted output and for sending data out.
- **Gate:** `src/main/tools/gate.ts` decides; `src/main/tools/runner.ts` is the only code that runs a tool.
- **Store:** SQLite with each record encrypted by AES-256-GCM. The key is wrapped by `safeStorage`. Versioned migrations.
- **Spending:** every model call goes through one client that checks the daily and monthly caps first.

## Gate rules, in order

1. Paused: refuse everything.
2. Background work: reading only.
3. Guide mode: reading only.
4. Saving a memory after reading untrusted content: refuse.
5. Critical: always ask.
6. After reading untrusted content: ask before any change and before anything that sends data out.
7. Otherwise, changes ask in "Approve every action", unless the user gave that exact command.

## Milestones

`assistant-0` foundation, then `assistant-1` to `assistant-11` in the order of the request: memory, planning, calendar and email, files, knowledge, study, developer, routines, voice, extensions, interface and release.

Each integration is off until the user connects it. Each milestone needs typecheck, lint, tests, build and smoke test before it is pushed.
