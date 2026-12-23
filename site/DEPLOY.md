# Deploy the site to Cloudflare Pages

Checked against Cloudflare's documentation on 23 December 2026. Cloudflare now recommends Workers for new projects, but Pages is still supported and is all this site needs.

1. Open the [Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages) and go to **Workers & Pages**.
2. Select **Create application**. At the bottom of the page, choose the link that continues to Pages (**Get started** or **Continue to Pages**).
3. Select **Import an existing Git repository**, then **GitHub**. Sign in and give Cloudflare access to the `link` repository only.
4. Select `link`, then **Begin setup**, and enter:

   | Setting                             | Value                                        |
   | ----------------------------------- | -------------------------------------------- |
   | Project name                        | Any free name. It becomes `<name>.pages.dev` |
   | Production branch                   | `main`                                       |
   | Framework preset                    | None                                         |
   | Build command                       | `npm run build`                              |
   | Build output directory              | `dist`                                       |
   | Root directory (advanced) > Path    | `site`                                       |
   | Environment variable `NODE_VERSION` | `22`                                         |

5. Select **Save and Deploy**.

Every push to `main` now updates the site. `site/public/_headers` sets the security headers.

## Check it

- The page loads at the `pages.dev` address and the illustration plays.
- **Download for Windows** opens the latest GitHub release.
- In the browser's developer tools, the page response has a `content-security-policy` header.

## Use your own domain

In the project, open **Custom domains** and select **Set up a custom domain**.

## Try it on your computer

```sh
cd site
npm ci
npm run dev
```

To serve the built site with the same headers as Cloudflare, run `npm run build` in `site`, then `node scripts/serve-site.mjs` in the main folder and open <http://127.0.0.1:4180>.
