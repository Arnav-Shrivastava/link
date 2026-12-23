# Progress

## Done

- Milestone 0, scaffold: sandboxed Electron window, shared action and helper schemas, `PlatformAdapter` interface, unit tests, smoke test, CI for Windows and macOS, commit hook.
- Milestone 1, shell: command pill, tray, hotkeys, settings, onboarding, encrypted key. A real Ctrl+Space press was tested.
- Milestone 2, fast path: Windows helper, safety judge and actor, Esc and mouse interruption, local typed commands, push-to-talk with a checksum-verified local model, optional OpenAI transcription. Run on this PC: 11 helper tests, and an end-to-end run that typed, scrolled by a synthetic voice, and stopped with a real Esc.
- Milestone 3, smart path: agent loop on the Responses API with one strict action per step, change checks, limits, usage and cost. Run on this PC with a stand-in for OpenAI: typed and clicked in a real window, skipped a send, and stopped with a real Esc.
- macOS helper in Swift. CI compiles it and checks its protocol and refusals only.
- Milestone 4, overlay and guide mode: click-through marks and pointer on each display, guide mode with Next step and change detection. Run on this PC: marks reach the screen, stay out of screenshots, and guide mode never touches the window.
- Milestone 5, safety: 54 attack tests, of which 48 got through at first. Closed: disguised and inflected button names, programs started from lists, Tab and control characters in typed text, Enter and Space on a focused button, unusual spellings of shortcuts, clicks inside unidentified areas, pages that become blocked during a screenshot, and typed text in the history.
- Milestone 6, polish: every screen and state captured in light and dark with `node tests/e2e/gallery.mjs`, reviewed and improved twice.
- Demos in real apps on this PC: opened Notepad and typed a sentence; scrolled a page in Edge by (synthetic) voice; followed guide mode in Windows Settings; drafted an email in a sample page and stopped at Send. The last two used prepared answers in place of the model.
- Milestone 7, landing page: Lighthouse 13.9.1 on a local copy with Cloudflare's headers gave 100 for performance, accessibility, best practices and SEO, on mobile and desktop.
- Milestone 8, release: Windows x64 installer and macOS universal DMG, built and started by the release workflow, with SHA-256 files. A fresh clone builds with the README's commands. On this PC the packaged app runs from the project folder, including speech recognition, and the installer needs no administrator rights.

### Personal assistant (version 0.2.0)

The plan is in [ASSISTANT_PLAN.md](ASSISTANT_PLAN.md). "Stand-in" means a local copy of the service that checks what the real one would.

- Foundation: request router, typed tools with risk levels, one permission gate, encrypted SQLite storage, activity log, spending caps.
- Memory and planning: tasks, notes, reminders, timers, briefs. Run in the app on this PC, with no stand-in needed.
- Calendar and email: the full sign-in on this computer, token refresh, reconnect, and every calendar and email action, run against a stand-in for Google.
- Files: run on real files on this PC, with preview, apply and undo.
- Knowledge: web search and "look at my screen", run with a stand-in for OpenAI.
- Study: cards and quizzes from a real PDF in its own process, with prepared cards. Quotes and page numbers are checked, and reviews are spaced by FSRS.
- Developer: GitHub reading was run against the real GitHub (`npm run test:live`). Project checks ran a real npm script.
- Routines: created and started in the app.
- Voice: answers spoken by a real Windows voice, silenced by Esc in under 0.1 seconds. A synthetic voice command was heard by the real speech model.
- Extensions: a real MCP server over standard input and output. Spotify, Notion and Home Assistant only against stand-ins.
- Prompt injection: 44 tests in which the model obeys the attacker. The content comes from email, invitations, web pages, PDFs, files and tool output. They run in `npm run check`, which the release workflow needs to pass.
- Desktop tests on this PC after these changes: hotkey, fast path with voice, smart path, guide mode, and the scroll, settings and draft demos. The fast path test timed out once, on the first start of the helper, and then passed five times. The Notepad demo skipped itself because Notepad was open.

## Known problems

- **The installed app does not open on this PC.** `Link.exe` starts, but its child processes hang. Norton 360 is the likely cause, not a proven one: its log lists each start as an auto-sandbox candidate, identical copies hang in three other folders but run from the project folder, and the same source passed on GitHub's Windows machine. Allowing the install folder in Norton may fix it, but that has not been tried. A code-signing certificate is the lasting fix.
- Uninstalling was seen to finish only after a stuck Link process was ended.

## Next

1. Follow [MY_SETUP.md](MY_SETUP.md): Norton, then an OpenAI key, then the services you want.
2. Try each connected service once and move it out of "Not verified".
3. Try the DMG on a real Mac.
4. Consider a code-signing certificate for Windows and an Apple Developer account.

## Not verified

- A human voice through a real microphone; the test plays a synthetic voice into the real speech path.
- OpenAI transcription against the real API.
- Anything against the real OpenAI API: answers, tool choice, web search, card quality and the screen agent.
- Google, Notion, Spotify and Home Assistant with real accounts.
- MCP servers over the web, and any server other than the test one.
- How a reminder looks as a Windows notification. The app sends it, but nobody has looked at one.
- Start at sign-in, which works only in the installed app.
- macOS beyond compiling, the protocol and refusals: no click, typing, screenshot or screen reading has been run on a Mac. There is no Mac to test on.
- The installed app with Norton set to allow it.
- Windows 10, and Windows on ARM.
- Tray menu clicks and rebinding a hotkey by hand.
- `npm run dev` hot reload.

## Known facts about the development PC

- Norton 360 scans each newly built helper, which can hold its first start for about 25 seconds. Exclude only the `native` folder, and only on a development PC.
- NuGet had no package source, so `native/windows/nuget.config` sets one.
- Windows 11 build 26300, two monitors with different scaling.
- Git for Windows' OpenSSL backend rejects GitHub's certificate here. This clone uses `git config http.sslBackend schannel`, which checks against the Windows certificate store.
