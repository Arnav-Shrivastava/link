Link is now a personal assistant as well as a desktop agent. It still asks before it acts.

**New**

- Tasks, notes, reminders, timers, focus sessions, a morning brief and an end-of-day recap
- Memory that you can view, edit, export and delete
- Google Calendar and Gmail with your own Google client
- Files: find, read, rename and sort in folders you pick, with preview and undo
- Web search with sources, and "explain what is on my screen"
- Flashcards and quizzes from your PDFs, with checked page references
- GitHub issues and pull requests, and project checks that you approved
- Routines, answers read aloud, and extensions: Notion, Spotify, Home Assistant and MCP servers
- Daily and monthly spending caps, an activity log and "Pause everything"

Everything that connects to a service is off until you turn it on. Setup steps are in [MY_SETUP.md](https://github.com/Arnav-Shrivastava/link/blob/main/docs/MY_SETUP.md).

**Not tested with live services yet:** OpenAI, Google, Notion, Spotify and Home Assistant were tested with local stand-ins. Please read each approval card before you accept it.

**Windows 11, x64:** `Link-Setup-x64.exe`. The installer is not signed, so SmartScreen may warn you. If you trust it, choose **More info**, then **Run anyway**. Antivirus software may also block it. On the development PC, which runs Norton 360, the installed app did not start, and Norton is the likely cause.

**macOS 14 or later, experimental:** `Link-universal.dmg`. It compiles and passes automated checks, but nobody has tried it on a real Mac yet. It is not notarized. After the first blocked launch, open **System Settings > Privacy & Security** and choose **Open Anyway**.

Compare your download with its `.sha256` file:

- Windows PowerShell: `Get-FileHash Link-Setup-x64.exe`
- macOS: `shasum -a 256 Link-universal.dmg`
