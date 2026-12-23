# Link: build plan

Link takes a typed or spoken request, then operates the computer while showing what it is about to do. Windows is built and verified first. macOS shares everything except one native helper.

## Architecture

```
 renderers (sandboxed)          main process                       native helper (one per OS)
 ┌───────────────┐  typed IPC  ┌──────────────────────────┐  JSON  ┌─────────────────────────┐
 │ pill          │◄───────────►│ task controller          │ lines  │ screenshots             │
 │ settings      │  zod-checked│  ├ fast path (no AI)     │◄──────►│ UI tree                 │
 │ onboarding    │             │  ├ agent loop ──► OpenAI │ stdio  │ mouse, keyboard, scroll │
 │ overlay       │             │  └ safety gate           │        │ windows, app launch     │
 └───────────────┘             │ key vault, history, cost │        │ user-input watcher      │
                               └──────────────────────────┘        └─────────────────────────┘
```

- **Every action has one route.** The fast path and the agent loop both hand actions to the safety gate, and only the gate can call `PlatformAdapter` input methods.
- **The helper has its own checks.** It refuses password fields, elevated windows and secure input even if the main process asks. A bug in one layer is not enough to cause harm.
- **Renderers hold no secrets.** They see only "key present" and task state. The key is read in the main process.
- **`PlatformAdapter`** is the only OS-aware surface. Shared code receives an adapter and never reads `process.platform`; lint enforces this.

### Agent loop

1. Capture the active window and read its UI tree, numbering the elements.
2. Send the goal, recent steps, tree and screenshot to the Responses API.
3. Receive exactly one action and validate it with zod.
4. Pass it through the safety gate; ask for approval if needed.
5. Re-read the target immediately before acting. If it moved or changed, observe again.
6. Act, observe, and compare. Stop if the same action fails twice, or at the step or token limit.

### OpenAI usage (checked against the official docs on 2026-12-23)

- Default model `gpt-6.1-terra`, configurable. It accepts images and supports function calling through the Responses API. Listed price per million tokens: $1.00 input, $0.05 cached input, $5.00 output; higher above 272K input tokens.
- Link uses a strict function tool rather than the built-in `computer` tool. The built-in tool works in coordinates and can batch actions; Link needs element IDs, `point`, `annotate`, `ask`, and one action per step.
- `tool_choice` forces that tool, `parallel_tool_calls` is `false`, and `store` is `false`.
- Strict schemas cannot have `anyOf` at the root, so the action sits in a wrapper object.
- Optional transcription uses `gpt-transcribe` at a listed $0.0045 per minute. The older `whisper-1` and `gpt-4o-*transcribe` models shut down on 2027-02-26.
- Image token cost for `gpt-6.1-terra` is not documented. Link reports the usage each response returns instead of predicting it.

## Folder layout

```
src/main/        app lifecycle, task controller, safety gate, OpenAI client, key vault
src/main/platform/  PlatformAdapter implementations (Windows, macOS)
src/preload/     narrow bridge exposed to renderers
src/renderer/    React UI: pill, settings, onboarding, overlay
src/shared/      zod schemas and types used by every process
native/windows/  C#/.NET helper
native/macos/    Swift helper
tests/           unit tests and the app smoke test
site/            landing page
docs/            progress and decisions
```

## Milestones

| #   | Milestone              | Finished when                                                                   |
| --- | ---------------------- | ------------------------------------------------------------------------------- |
| 0   | Scaffold               | App opens a sandboxed window; checks and CI are in place                        |
| 1   | Shell                  | Pill, global hotkey, tray, settings, onboarding, encrypted key                  |
| 2   | Fast path              | Local typed and spoken commands work through the Windows helper                 |
| 3   | Smart path             | Agent loop passes against a mocked API, then against the real one with your key |
| 4   | Overlay and guide mode | Pointer, highlights and "Show me how", with no clicks in guide mode             |
| 5   | Safety                 | All rules enforced in code and covered by adversarial tests                     |
| 6   | GUI polish             | Every screen captured, reviewed and refined at least twice                      |
| 7   | Landing page           | Builds, uses real screenshots, Lighthouse scores measured                       |
| 8   | Release                | Installers and SHA-256 checksums attached to a tagged release                   |

The app can first act in milestone 2, so the core of milestone 5 ships there: the gate, approval by default, Esc to stop, pause on mouse movement, the password and elevation refusals, and the app blocklist. Milestone 5 completes and attacks it.

## Risks

| Risk                                                 | Response                                                                                                                              |
| ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Text on screen tries to instruct the model           | Screen content is labelled as data, and the gate judges the action and its real target, never the model's explanation                 |
| A harmless-looking click sends or deletes something  | The risk check reads the live element name and role. Unknown means risky                                                              |
| Wrong click with mixed DPI or several monitors       | The helper works in physical pixels only; conversions are pure functions with tests. This PC has two monitors, with different scaling |
| Apps with a poor UI tree, such as games and canvases | Fall back to coordinates, which always count as ambiguous and need approval                                                           |
| Windows blocks input to elevated apps                | By design. Link never runs elevated, and it says why it stopped                                                                       |
| Ctrl+Space conflicts with editors and input methods  | Detect failed registration and offer rebinding                                                                                        |
| Esc must not be swallowed system-wide                | Watch Esc only while a task runs and still pass it to the app                                                                         |
| Speech model is a large download                     | Ask first, show the size, verify SHA-256, keep typed commands working without it                                                      |
| Unsigned installers trigger warnings                 | Say so in the README and on the site; publish checksums                                                                               |
| No Mac available                                     | Mac runtime behaviour is listed as not verified and the download is labelled experimental                                             |
