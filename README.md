# VYRO Studio

A free video editor that runs in the browser. Files stay on your device.

**Status: released.** You can import videos, images and music, edit them on a multi-track timeline, add text, captions, stickers, transitions, filters and effects, and export an MP4 at 720p or 1080p. Projects save themselves, and can be backed up to a file. What remains is testing on real phones. Templates and AI tools are planned for later. See [the architecture and plan](docs/ARCHITECTURE.md).

## Run it

Needs Node.js 22.18 or newer.

```sh
npm install
npm run dev
```

| Command | Does |
| --- | --- |
| `npm run dev` | Starts the app with live reload |
| `npm test` | Tests the editing rules |
| `npm run e2e` | Tests the built app in real browsers. Run `npm run build` and `npx playwright install` first |
| `npm run build` | Checks types and builds to `dist/` |

## Put it online

1. In the repository, open **Settings**, then **Pages**, and set **Source** to **GitHub Actions**.
2. Open **Actions**, choose **Build and deploy**, and press **Run workflow**.

After that, every push to `main` updates the site.

The version shown in Settings is kept in `src/version.ts` and `package.json`. Change both together.

## Accounts

Accounts use [Supabase](https://supabase.com). Until `public/account.json` is filled in, the app is open to everyone:

```json
{
  "supabaseUrl": "https://your-project.supabase.co",
  "supabaseKey": "your publishable (or anon) key",
  "requireLogin": true
}
```

With `requireLogin` on, only the login screen is shown until someone logs in. Set it to `false` to make logging in optional. The app asks Supabase which ways of logging in are on, shows the Google button when Google is, and only demands a login while Google or instant email accounts are on, so that nobody is locked out by an unfinished setup. If Supabase does not answer, the login screen is still shown. People who are already logged in can keep working if Supabase cannot be reached. The check runs in the browser, so it decides what is shown and is not a lock on the code itself.

Add `"googleClientId"` to let the app speak to Google itself. Google then names this site when someone logs in, instead of the Supabase project. The app's own address, such as `https://name.github.io/VYRO-Studio/`, must first be listed in Google under the client's **Authorized redirect URIs**, or Google refuses everyone. A client ID is public. The client secret is not, and is never needed here.

The first two values are safe to publish. Never put a `sb_secret_` or `service_role` key there. In Supabase, under Authentication, URL Configuration, set the Site URL to the address of the app, so that links in emails lead back to it. Supabase's built-in email only reaches members of your own team, so either turn off "Confirm email" or connect an email service (custom SMTP).

Projects and videos are not uploaded. An account holds only a name, an email and a password, and Supabase keeps the password.
