# Urdr on every device: plan

Written Dec 24, 2026. One React app, wrapped differently for each platform. The web build is
live, and the desktop app runs from the source folder. Installers come later.

| Platform | Wrapper | Made with | Must be built on | State |
| --- | --- | --- | --- | --- |
| Web | none | Vite, Cloudflare Worker | anything | live; installable and works offline (`pwa/`) |
| Windows | Electron | electron-builder, NSIS `.exe` | Windows | runs from source |
| macOS | Electron | electron-builder, `.dmg` for Apple and Intel chips | a Mac | not tried |
| Android | Capacitor | Android Studio, `.apk` or `.aab` | anything | not started |
| iOS | Capacitor | Xcode, App Store or TestFlight | a Mac | not started |

Verdandi uses Electron and Capacitor too, so what's learned for one serves both.

## Running the desktop app now

- `npm run desktop` builds the app and opens it. This is the one with your real library.
- `npm run desktop:dev` opens it with live editing, on a separate trial library.

The library is ordinary files in `Documents/Urdr`: one small JSON file for each book, person,
category group, goal, article to write and essay or talk kept by topic. Every edit is written there at once. `desktop/library.ts` serves the
folder to the page. The trial library and the web app still use the browser's private storage.

`desktop/main.ts` makes the window and serves the built app at `urdr://app`. **That address must
never change**, because settings, feeds and your own EPUBs are stored under it. The profile is the `Urdr` folder in the
system's app data, and an installer has to keep using it, so that whoever used the app from source
finds their library in the installed one.

## Each device has its own library

The web app, the desktop app and a phone each keep their own library until Git sync connects them.
Before installers, sync has to be tried against a real repository, with two devices. Then:

- move the sync token out of the page's storage: `safeStorage` in Electron, the Keychain and
  Keystore on phones;
- offer a backup without Git: export and restore the whole library as one file.

## Step 1: Windows installer

1. Add electron-builder, with app ID `app.skuldr.urdr` (Verdandi's is `app.skuldr.verdandi`).
   Settle it before the first release: changing it later makes a second app.
2. Give the app a real version number, and icons made from `desktop/icon.svg`.
3. Pack only `dist/`, `dist-desktop/` and the icon. The web app alone is about 117 MB, of which
   the hosted books are 68 MB. Drop the second copy of the speech runtime (about 22 MB) if both
   aren't used.
4. Add a content security policy to `urdr://app`, and check speech and PDFs still work under it.
5. Test: install, update over an older version, uninstall, and that the library outlives all three.

An unsigned installer works, but Windows warns people about an unknown publisher. That's fine for
your own computers. Signing is only needed before giving it to others. Options to compare then:
Microsoft's Artifact Signing, a certificate from another vendor, or the Microsoft Store.

## Step 2: Android

1. `npx cap add android`, with the same app ID.
2. Feeds: the app can't use `/proxy/feed`, so fetch them natively (CapacitorHttp) and parse them
   with the same code. `desktop/relay.ts` is the pattern.
3. Books: include the 68 MB, or fetch them from the live site as they're opened
   (`VITE_LIBRARY_URL`, with the Worker sending CORS headers) and keep them for offline.
4. Library files: write a `FileStore` on Capacitor's Filesystem, so they sit in the app's own
   folder and not in browser storage.
5. Back button, share sheet, opening EPUBs from other apps, device voices.

An `.apk` can go straight onto your own phone. For Google Play, a new personal account must first
run a closed test with
[at least 12 testers for 14 days](https://support.google.com/googleplay/android-developer/answer/14151465).
Outside Play, Google now wants developers verified: since September 2026 in four countries, and
[worldwide from 2027](https://android-developers.googleblog.com/2026/03/android-developer-verification-rolling-out-to-all-developers.html).

## Step 3: macOS

The code is the same. It needs a Mac (or a hosted Mac build, such as GitHub Actions) and an Apple
Developer membership, to sign the app and have Apple notarize it. Without that, macOS blocks a
downloaded app by default.

## Step 4: iOS

1. Needs a Mac with Xcode and the same Apple membership.
   [Capacitor 9 asks for Xcode 27 and iOS 16](https://capacitorjs.com/docs/updating/9-0).
2. **Try the library's storage first.** It writes with `createWritable`, which Safari was long
   missing. The `FileStore` from the Android step avoids the question.
3. Check that reading aloud works with the screen locked.
4. TestFlight first, then the App Store.

Until then, the live site can be added to an iPhone's Home Screen, the way Verdandi does it.

## Order, and what to decide

Sync test → Windows → Android → macOS → iOS. The first two need nothing you don't have.

- [ ] Is this for your own devices, or for others too? Signing and store accounts only matter for
      others, except on iPhone.
- [ ] Is there a Mac to build on?
- [ ] Are the hosted books inside the apps, or fetched when opened?
- [ ] Do installed apps update themselves (electron-updater with GitHub releases), or by hand?
