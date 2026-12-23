# Progress

## Done

- Milestone 0, scaffold: sandboxed Electron window, shared action and helper schemas, `PlatformAdapter` interface, unit tests, smoke test, CI for Windows and macOS, commit hook.
- Milestone 2, fast path: Windows helper, safety judge and actor, Esc and mouse interruption, local typed commands, push-to-talk with a checksum-verified local model, optional OpenAI transcription. Run on this PC: 11 helper tests, and an end-to-end run that typed, scrolled by a synthetic voice, and stopped with a real Esc.
- Milestone 3, smart path: agent loop on the Responses API with one strict action per step, change checks, limits, usage and cost. Run on this PC with a stand-in for OpenAI: typed and clicked in a real window, skipped a send, and stopped with a real Esc.
- macOS helper in Swift. CI compiles it and checks its protocol and refusals only.

## Next

1. Milestone 4: overlay, pointer and guide mode.
2. Milestone 5: attack the safety rules and fix what breaks.

## Not verified

- A human voice through a real microphone; the test plays a synthetic voice into the real speech path.
- OpenAI transcription against the real API.
- The agent loop against the real OpenAI API.
- macOS beyond compiling, the protocol and refusals: no click, typing, screenshot or screen reading has been run on a Mac. There is no Mac to test on.
- Tray menu clicks and rebinding a hotkey by hand.
- `npm run dev` hot reload.

## Known facts about the development PC

- Norton 360 scans each newly built helper, which can hold its first start for about 25 seconds. Exclude only the `native` folder, and only on a development PC.
- NuGet had no package source, so `native/windows/nuget.config` sets one.
- Windows 11 build 26300, two monitors with different scaling.
- Git for Windows' OpenSSL backend rejects GitHub's certificate here. This clone uses `git config http.sslBackend schannel`, which checks against the Windows certificate store.
