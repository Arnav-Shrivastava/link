# Link

A voice and text desktop agent for Windows and macOS. Ask for something, see what Link is about to do, and approve it.

> **Early development.** Simple typed and spoken commands work on Windows. Requests that need AI are built and tested against a stand-in for OpenAI, not yet against the real service. See [progress](docs/PROGRESS.md) and the [plan](PLAN.md).

## Build from source

You need Node.js 22.12 or later, Git, and the [.NET 10 SDK](https://dotnet.microsoft.com/download) on Windows.

```sh
git clone https://github.com/Arnav-Shrivastava/link.git
cd link
npm run setup
npm run build:helper
npm run build
npm start
```

`npm run setup` installs dependencies, downloads Electron, and enables the commit hook with `git config core.hooksPath .githooks`.

Run `npm run check` for typecheck, lint and tests, and `npm run smoke` after a build to launch and check the app.

The helper is new and unsigned, and it reads the screen and sends input, so antivirus software may scan or flag it.

## Planned

- Your own OpenAI key, encrypted by the operating system and kept out of the interface
- Approval before every action by default
- Local speech recognition for simple commands
- Windows first. macOS will be labelled experimental until it is tested on a real Mac

## License

[MIT](LICENSE). Not affiliated with OpenAI or Nintendo.
