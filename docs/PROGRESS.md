# Progress

## Done

- Milestone 0, scaffold: sandboxed Electron window, shared action and helper schemas, `PlatformAdapter` interface, unit tests, smoke test, CI for Windows and macOS, commit hook.

## Next

1. Milestone 1, shell: pill, global hotkey, tray, settings, onboarding, encrypted key.
2. Install the .NET 10 SDK before milestone 2; the Windows helper needs it.

## Not verified

- Anything on macOS. There is no Mac to test on.
- Tray menu clicks and rebinding a hotkey by hand.
- `npm run dev` hot reload.

## Known facts about the development PC

- Windows 11 build 26300, two monitors with different scaling.
- Git for Windows' OpenSSL backend rejects GitHub's certificate here. This clone uses `git config http.sslBackend schannel`, which checks against the Windows certificate store.
