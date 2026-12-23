# Link

A voice and text desktop agent for Windows and macOS. Ask for something, see what Link is about to do, and approve it.

> **Early development.** This is only the scaffold: Link cannot control your computer yet. See [progress](docs/PROGRESS.md) and the [plan](PLAN.md).

## Build from source

You need Node.js 22.12 or later and Git.

```sh
git clone https://github.com/Arnav-Shrivastava/link.git
cd link
npm run setup
npm run build
npm start
```

`npm run setup` installs dependencies, downloads Electron, and enables the commit hook with `git config core.hooksPath .githooks`.

Run `npm run check` for typecheck, lint and tests, and `npm run smoke` after a build to launch and check the app.

## Planned

- Your own OpenAI key, encrypted by the operating system and kept out of the interface
- Approval before every action by default
- Local speech recognition for simple commands
- Windows first. macOS will be labelled experimental until it is tested on a real Mac

## License

[MIT](LICENSE). Not affiliated with OpenAI or Nintendo.
