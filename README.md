# Link

A personal assistant for Windows and macOS that asks before it acts. It plans your day, reads your calendar and email, sorts files, helps you study, and works in the apps on your screen.

![Link's home page with tasks, notes, a brief for the day, a reminder and a focus timer](docs/images/home.webp)

_Pictures of the app are real screenshots with sample data. Prepared answers stood in for the AI model, and a local stand-in for Google._

## What it does

| Area        | Examples                                                                                      | Needs           |
| ----------- | --------------------------------------------------------------------------------------------- | --------------- |
| Planning    | "Remind me to call Sam at 5", "timer 10 minutes", tasks, notes, a morning brief and a recap   | Nothing         |
| Routines    | "Start study mode" opens apps, starts a timer and plays music                                 | Nothing         |
| Your screen | "Open Notepad", "scroll down", "draft a reply here", or **Show me how** to learn it yourself  | Key for AI      |
| Questions   | Web search with sources, "explain what is on my screen"                                       | OpenAI key      |
| Files       | Find, summarize, rename and sort in folders you pick, with a preview and undo                 | OpenAI key      |
| Study       | Flashcards and quizzes from your PDFs with page references, spaced repetition, revision plans | OpenAI key      |
| Memory      | "Remember that I like short answers". You can view, edit, export and delete it                | Nothing         |
| Calendar    | Read events, find free time, create or change events                                          | Google client   |
| Email       | Summarize, draft and send                                                                     | Google client   |
| Developer   | Summarize GitHub issues and pull requests, run checks you approved, explain errors            | OpenAI key      |
| Extensions  | Notion, Spotify, Home Assistant and any MCP server                                            | Your own access |

Everything that connects to another service is off until you turn it on. Setup steps are in [docs/MY_SETUP.md](docs/MY_SETUP.md).

![Link working in other apps, as an illustration](docs/images/tasks.gif)

_This one is an illustration with made-up apps, not a recording._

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

OpenAI bills you directly. Link stops at $1 a day and $10 a month unless you change the caps. Each task shows its tokens and an estimated cost based on [`config/prices.json`](config/prices.json). Settings has a step limit and a token budget. The default model is `gpt-6.1-terra`.

## Safety

These rules are enforced in code, not only in the model's instructions:

- **You approve every action** by default. If you choose "Approve risky actions", Link still asks before anything it recognizes as sending, posting, deleting, paying, installing, granting access or running commands, and before anything unclear. "Guide only" never clicks or types.
- **Off limits:** password fields, administrator windows and system prompts. Password managers and banking apps are blocked, and you can add your own.
- **Other people's text is data.** Screens, emails, web pages, PDFs, files and extension output cannot give orders. After a task has read any, Link asks before it sends anything out, and it will not save memories.
- **No silent sending.** Email, calendar changes, file moves, commands, extensions, locks and alarms need a click every time. Work in the background can only read and notify.
- **Private by default.** Screenshots and recordings are never written to disk. Saved data and tokens are encrypted, and you can clear them.

![Link stops an email to an attacker and asks](docs/images/stopped.webp)

_A real test: an email told the assistant to write to an attacker, and it tried. Link stopped it and asked._

Found a way around one of these? See [SECURITY.md](SECURITY.md).

## Limitations

- Link can misread a screen or choose a wrong step. Read each card before you approve it.
- For bigger requests, OpenAI receives a picture and the text of the window you are using.
- AI requests were tested with prepared answers in place of OpenAI's model. Google, Notion, Spotify and Home Assistant were tested with local stand-ins, and only GitHub with the real service.
- Reminders, timers and briefs need Link to be running. Missed ones appear when it next starts.
- Link cannot tell if a fact on the web is true. Check the sources. Page references in study cards are checked, but the answers can still be wrong.
- A local extension is a program with your rights, outside Link's checks.
- While Google calls your project "Testing", it ends the connection every 7 days, and you reconnect in Integrations.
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
| `npm run smoke`   | Launches the built app and uses every page         |
| `npm run package` | Builds the installer for this system in `release/` |

The [website](https://itslink.pages.dev/) is in [`site/`](site/DEPLOY.md). The design is described in [PLAN.md](PLAN.md) and [docs/DECISIONS.md](docs/DECISIONS.md).

## License

[MIT](LICENSE). Not affiliated with OpenAI or Nintendo.
