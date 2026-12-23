The first release of Link, a desktop agent that shows each step and asks before it acts.

**Windows 11, x64:** `Link-Setup-x64.exe`. The installer is not signed, so SmartScreen may warn you. If you trust it, choose **More info**, then **Run anyway**. Antivirus software may also block it. On the development PC, which runs Norton 360, the installed app does not start, and Norton is the likely cause. If you trust Link, you can allow `%LOCALAPPDATA%\Programs\link-desktop` in your antivirus.

**macOS 14 or later, experimental:** `Link-universal.dmg`. It compiles and passes automated checks, but nobody has tried it on a real Mac yet. It is not notarized. After the first blocked launch, open **System Settings > Privacy & Security** and choose **Open Anyway**.

Compare your download with its `.sha256` file:

- Windows PowerShell: `Get-FileHash Link-Setup-x64.exe`
- macOS: `shasum -a 256 Link-universal.dmg`

Requests that need AI were tested with prepared answers in place of OpenAI's model, not yet with the real service. Please read each approval card before you accept it.
