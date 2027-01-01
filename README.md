# hal

A browser extension that keeps your Nostr identities and signs for you, so websites never see your keys.

![Three hal windows: trusting a website, switching identities, and adding a new one](images/hal.png)

**hal is a fork of [nos2x](https://github.com/fiatjaf/nos2x) by [fiatjaf](https://github.com/fiatjaf).** nos2x is where signing in with a Nostr extension started, and hal exists because of it. Thank you, fiatjaf, and everyone who worked on nos2x. Their history is kept in this repository.

hal gives websites the same `window.nostr` (NIP-07), so it works wherever nos2x does. The key storage, the permissions and every screen are new. It was made for [Halo](https://haloapp.fyi).

## What it does

- **Keeps all your identities.** Add one, rename it or switch with a click or a number key.
- **Asks one simple question.** Trust a website once, and hal signs everyday things like notes and likes by itself.
- **Stops when something is off.** It asks before a website changes your profile, reads your private messages, deletes something or spends money.
- **Protects your follow list.** If an app is about to wipe the people you follow, hal tells you how many you would lose.

![Two questions from hal: one warns that 409 people would be lost from the follow list, the other asks about reading private messages](images/questions.png)

## Install

hal works in Brave, Chrome, Edge and other browsers built on Chromium.

1. Download `hal.zip` from the [latest release](https://github.com/holokat/hal/releases/latest) and unzip it somewhere it can stay.
2. Open `brave://extensions` or `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose the unzipped folder.
4. Turn off other Nostr extensions, because they compete for the same place.

hal doesn't update itself when it's installed this way. To update, replace the files in that folder and press the reload button on hal.

## How your keys are kept

- Your keys are encrypted with AES-256-GCM. The passphrase that opens them goes through scrypt, which makes guessing slow.
- While hal is open, the vault key is only in the browser's memory. It is gone when hal locks or the browser closes.
- hal can't go online. Its security policy blocks every connection, so it has no way to send a key anywhere.
- Websites can't reach the storage. They send a request and get back a signature, a message or a no.
- Make a backup of every identity. Nobody can reset your passphrase or bring back a lost key.

## What to know before you trust it

hal has been tested, but it hasn't had an independent security audit. Like any extension, it can't protect you from malware on your computer or from a passphrase that is easy to guess. Somebody who uses your computer while hal is open can use your identities, so let it lock.

"Yes, always" means the website can do that thing again without asking, until you disconnect it under Sites. "Sign everything" turns off most questions, so keep it for websites you fully trust. hal still asks there about money, erasing your account, large losses from your follow list, a new address for zaps, and the first time the website reads private messages or opens lists you keep private, like who you mute.

If you find a security problem, please [report it privately](https://github.com/holokat/hal/security/advisories/new).

## Build it yourself

You need Node 22 or newer.

```bash
npm install
npm run check && npm test && npm run build
```

The extension is then in `unpacked/`. The code isn't minified, so you can read exactly what runs.

## License

[MIT](LICENSE). nos2x, which hal is based on, is in the public domain.
