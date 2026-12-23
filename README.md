# Link

A voice and text desktop agent for Windows and macOS. Ask for something, see what Link is about to do, and approve it.

![Link replies to an email, adds up a sheet, plans an event and points at a setting, asking for approval along the way](docs/images/tasks.gif)

_An illustration with made-up apps. You can play each task on [itslink.pages.dev](https://itslink.pages.dev/)._

## Things to ask

| Say or type                                    | What Link does                                            |
| ---------------------------------------------- | --------------------------------------------------------- |
| "Tell Sam Friday works and ask for the agenda" | Writes the reply, then stops at Send for your approval    |
| "Add up the March costs"                       | Picks the cell, types the formula and tells you the total |
| "Put lunch with Priya on Thursday at 1"        | Fills in the event and asks before it saves               |
| "Show me how to make text bigger"              | Points at each setting while you do the clicking          |
| "Open Notepad" or "scroll down"                | Runs on your computer right away, with no AI call         |

The first four need your OpenAI key. They are examples of what Link is built for, not a list of tested results; see [Limitations](#limitations).

## See the real app

![Link asks for approval before it clicks Send in a sample mail page](docs/images/draft.webp)

_A real screenshot in a sample page. For this test, prepared answers stood in for the AI model._

## What it does

- Runs simple commands such as "open notepad" or "scroll down" on your computer, with no AI call
- Handles bigger requests one step at a time with OpenAI and your own key
- Shows a pointer and an outline on the target before it acts
- Teaches instead of doing: with **Show me how**, Link points and you click
- Listens only while you hold the talk button or shortcut

## Install

Download the latest version from [Releases](https://github.com/Arnav-Shrivastava/link/releases/latest).

**Windows 11:** run `Link-Setup-x64.exe`. The installer is not signed, so Windows SmartScreen may warn you. If you trust it, choose **More info**, then **Run anyway**.

**macOS 14 or later (experimental):** open `Link-universal.dmg` and drag Link to Applications. It is not signed with an Apple certificate or notarized, so macOS blocks the first launch. Open **System Settings > Privacy & Security** and choose **Open Anyway**. Link then asks for Accessibility, Screen Recording and Microphone access. **Nobody has tried Link on a real Mac yet.** It only compiles and passes automated checks.

Each download has a `.sha256` file to compare it with.

## Use it

|                | Windows              | macOS                  |
| -------------- | -------------------- | ---------------------- |
| Open Link      | Ctrl + Space         | Option + Space         |
| Talk to Link   | Ctrl + Shift + Space | Option + Shift + Space |
| Stop           | Esc                  | Esc                    |
| Stop and close | Esc twice            | Esc twice              |

Moving your mouse pauses a task while Link is acting. You can type or say a new direction at any time. Shortcuts can be changed in Settings.

## Your OpenAI key

Link asks for your key when it first starts. The operating system encrypts it, and Link sends it only to OpenAI. You can replace or delete it in Settings.

OpenAI bills you directly. Each task shows its tokens and an estimated cost based on [`config/prices.json`](config/prices.json). Settings has a step limit and a token budget. The default model is `gpt-6.1-terra`.

## Safety

These rules are enforced in code, not only in the model's instructions:

- **You approve every action** by default. If you choose "Approve risky actions", Link still asks before anything it recognizes as sending, posting, deleting, paying, installing, granting access or running commands, and before anything unclear. "Guide only" never clicks or types.
- **Off limits:** password fields, administrator windows and system prompts. Password managers and banking apps are blocked, and you can add your own.
- **Text on the screen is data.** Only what you type or say counts as a request.
- **Private by default.** Screenshots and recordings are never written to disk. History is a text list that you can clear.

Found a way around one of these? See [SECURITY.md](SECURITY.md).

## Limitations

- Link can misread a screen or choose a wrong step. Read each card before you approve it.
- For bigger requests, OpenAI receives a picture and the text of the window you are using.
- Bigger requests have been tested with prepared answers in place of OpenAI's model, not yet with the real service.
- Some apps do not describe their buttons to the system, which makes them harder to use.
- "Approve risky actions" relies on the names that apps give their buttons. A hostile page can use a misleading name.
- Blocked apps are recognized by app name and window title, so an unusual title can be missed.
- On-device speech recognition is English only and needs a 44 MB download, which Link asks about first.
- Antivirus software may block Link, because it is new, unsigned, reads the screen and sends input. **On the development PC, which runs Norton 360, the installed app does not start.** Norton's log lists it as an auto-sandbox candidate, so Norton is the likely cause. If that happens and you trust Link, you can allow its folder, `%LOCALAPPDATA%\Programs\link-desktop`, in your antivirus.

What has and has not been tested is listed in [docs/PROGRESS.md](docs/PROGRESS.md).

## Build from source

You need Git, Node.js 22.12 or later, and the [.NET 10 SDK](https://dotnet.microsoft.com/download) on Windows or Xcode 16 on macOS.

```sh
git clone https://github.com/Arnav-Shrivastava/link.git
cd link
npm run setup
npm run build:helper
npm run build
npm start
```

`npm run setup` installs dependencies, downloads Electron, and enables the commit hook with `git config core.hooksPath .githooks`.

| Command           | What it does                                       |
| ----------------- | -------------------------------------------------- |
| `npm run dev`     | Runs with hot reload                               |
| `npm run check`   | Typecheck, lint and unit tests                     |
| `npm run smoke`   | Launches the built app and checks it               |
| `npm run package` | Builds the installer for this system in `release/` |

The [website](https://itslink.pages.dev/) is in [`site/`](site/DEPLOY.md). The design is described in [PLAN.md](PLAN.md) and [docs/DECISIONS.md](docs/DECISIONS.md).

## License

[MIT](LICENSE). Not affiliated with OpenAI or Nintendo.
