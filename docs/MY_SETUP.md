# Your setup steps

Everything here is optional and needs your own accounts. Paste keys and tokens only into Link, never into a chat or a file.

## 1. Let the installed app start (Norton)

On this PC the installed app hangs, and Norton 360 is the likely cause. In Norton, exclude `%LOCALAPPDATA%\Programs\link-desktop` from scans and from Auto-Protect or SONAR, then start Link again. Until then, run it from the project with `npm run build && npm start`.

## 2. OpenAI key

1. Create a key at [platform.openai.com/api-keys](https://platform.openai.com/api-keys) and set a monthly limit there too.
2. In Link, open **Settings > OpenAI**, paste it and choose **Check and save**. The caps are on the same page.

## 3. Google Calendar and Gmail

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project. Enable **Google Calendar API** and **Gmail API**.
2. Under **Google Auth Platform**, set the audience to **External** and add your own address as a test user.
3. Create a client of the type **Desktop app**. Keep the client ID and secret.
4. In Link, open **Integrations > Google > Set up**, paste both, tick only what you want, and choose **Connect**. Your browser opens. Google warns that the app is not verified, because it is your own.

In the "Testing" status, Google ends the connection after 7 days. Link then shows **Reconnect**.

## 4. GitHub

Public repositories need no token. For private ones, create a [fine-grained token](https://github.com/settings/personal-access-tokens) for chosen repositories, with **Issues** and **Pull requests** set to **Read-only**.

## 5. Notion

Create a connection in Notion's [integration settings](https://www.notion.so/my-integrations), paste its token in Link, and share the pages you want with it.

## 6. Spotify (needs Premium)

Create an app in the [Spotify dashboard](https://developer.spotify.com/dashboard) for the **Web API**, with the redirect URI `http://127.0.0.1/callback`. Link picks the port. Paste only the client ID. Open Spotify and play something once, so that there is a player to control.

## 7. Home Assistant

In your Home Assistant profile, under **Security**, create a long-lived access token. Give Link the address and the token.

## 8. Extensions

Add an MCP server under **Integrations > Extensions**, turn it on, and tick the tools you want. Servers that need a browser sign-in are not supported yet, only a fixed token.

## 9. Speech

Download the 44 MB speech model in **Settings > Voice**. Answers use the voices of your system. Add others in Windows under **Time & language > Speech**.

## Later

- A code-signing certificate for Windows, and an Apple Developer account for the Mac version.
- Try the DMG on a real Mac.
