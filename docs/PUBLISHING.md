# Making and publishing the npm package

For you, the owner of the package. People who only use it need the [README](../README.md).

## 1. What makes a folder an npm package

A folder is a package when it has a `package.json`. These parts matter here:

| Part | Value here | Meaning |
|---|---|---|
| `name` | `sait-rtc` | What people install. It must be free on npm |
| `version` | `0.1.0` | Each release needs a new number |
| `exports` | `.`, `./server`, `./browser` | What people can import, and which file they get |
| `files` | `dist`, `src/*.js` | What is uploaded. `README.md`, `LICENSE` and `package.json` are always added |
| `dependencies` | `socket.io`, `socket.io-client` | Installed automatically for the user |
| `devDependencies` | `esbuild` | Only for you, to build |
| `scripts.prepare` | `npm run build` | Builds `dist` before packing or publishing |

People then get:

| They write | They get |
|---|---|
| `import ... from 'sait-rtc'` | `dist/index.mjs`, for React, Vue, Vite |
| `require('sait-rtc/server')` | `src/server.js`, for Node.js |
| `require.resolve('sait-rtc/browser')` | `dist/realtime.js`, for a `<script>` tag |

## 2. The folders

The package is the main folder of the repository. Run all commands there.

| File | Job |
|---|---|
| `src/server.js` | `RealtimeServer`: login, features, online users |
| `src/calls.js`, `src/chat.js` | Calls and meetings, messages and files |
| `src/contacts.js`, `src/ice.js` | Who may contact whom, TURN settings from `.env` |
| `src/limits.js` | Limits how often one user can send |
| `test/` | Security tests. `npm publish` runs them first and stops if one fails |
| `src/signal.js` | Checks the call data that browsers send to each other |
| `src/origin.js` | Refuses connections from other websites |
| `src/listen.js` | Stops broken data from a user from crashing the server |
| `src/client/` | Everything for the browser |
| `build.js` | Makes `dist/` from `src/client/` |
| `demo/` | A small website to try the package. Not uploaded to npm |
| `dist/` | Made by the build. Do not edit it, and do not commit it |

After changing something in `src/client/`, run `npm run build`.

## 3. Test it before publishing

Make the same file that npm would upload, and install it in another project:

    npm install
    npm pack

    cd /path/to/another-project
    npm install /path/to/sait-rtc/sait-rtc-0.1.0.tgz

Then follow the "Quick start" in the README. If it works from this file, it also works from npm.

## 4. Publish the first time

1. Create an account on https://www.npmjs.com and confirm your email address.
2. Turn on two-factor authentication in your npm account settings. npm requires it for publishing.
3. Check the name. A 404 error means it is still free. It was free on 24 December 2026.

       npm view sait-rtc

   If it is taken, use your own scope: set `name` to `@your-npm-name/sait-rtc` and publish with
   `npm publish --access public`. Change the name in the README too.
4. Log in, look at the file list, then publish:

       npm login
       npm publish --dry-run
       npm publish

   `--dry-run` uploads nothing. Check that `.env` and other private files are not in the list.
5. Open https://www.npmjs.com/package/sait-rtc and try `npm install sait-rtc` in an empty folder.

**Publishing is public and almost permanent.** Anyone can download and read the code.

## 5. Publish a new version

| Change | Command | Example |
|---|---|---|
| A fix | `npm version patch` | 0.1.0 to 0.1.1 |
| Something new, old code still works | `npm version minor` | 0.1.1 to 0.2.0 |
| Old code must be changed | `npm version major` | 0.2.0 to 1.0.0 |

While the version starts with `0.`, `npm install` treats a new middle number as a breaking change. So below 1.0.0,
use `minor` when old code must be changed, and `patch` for everything else.

First commit all your changes: `npm version` stops if something is not committed. It changes the number, and makes the
commit and the tag for you.

    npm version patch
    npm publish
    git push --follow-tags

People get the new version with `npm install sait-rtc@latest`.

## 6. If something goes wrong

| Problem | What to do |
|---|---|
| A version has a bug | Publish a fixed version. Then warn people: `npm deprecate sait-rtc@0.1.1 "Use 0.1.2"` |
| You must remove a version | `npm unpublish sait-rtc@0.1.1`, within 72 hours and only if no other package uses it |
| `403 Forbidden` | The name or version is taken, you are not logged in as the owner, or two-factor authentication is missing |
| `ENEEDAUTH` | Run `npm login` |
| A password or key was published | Change it at once. Removing the version is not enough |

After 72 hours npm allows removal only in a few cases. A version number can never be used again, even after removal.

## 7. Checklist for each release

- [ ] `npm pack` and the quick start work in another project
- [ ] README describes the changes
- [ ] `npm publish --dry-run` shows no private files
- [ ] The version number is new
- [ ] The code is committed and pushed
