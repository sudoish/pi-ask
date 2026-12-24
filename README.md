# Questions

For Pi Roam: what the agent needs from you, as something to pick instead of an answer to type: one choice, several, a yes or no, or a
few words. Several questions come one after another in the same card, and what the agent recommends is marked.

![A question with several answers to pick](docs/questions.png)

## Install it

In Pi, press Cmd+K (Ctrl+K on Windows and Linux), open **Plugins**, press **Add plugin** and paste:

```text
https://github.com/sudoish/pi-ask
```

Or in a terminal, where you have the `pi-roam` command (the Mac app doesn't add it):

```sh
pi-roam plugin install git:github.com/sudoish/pi-ask
```

Agents have it from their next turn. Turn it off or remove it on the Plugins page.

It needs Pi Roam 1.10 or newer. It is tested on 1.10 and 1.11, in WebKit (the Mac app's engine) and Chromium.

## What you can do with it

- **Next** goes on, **Back** returns with your picks kept, and the answers so far stay in view. **Send** sends them all.
- **Something else** takes your own words, on any question with choices.
- **Reply in chat** closes the questions. The agent is told that nothing was approved or chosen, and waits for you.
- A recommendation is marked, never picked for you.
- The questions are in your Inbox too, and wait through a restart. Stopping the agent takes them back.

A message you write in the chat while questions are open waits until they are answered or closed: press **Reply in chat**.

## With Vim keys

[pi-vim](https://github.com/sudoish/pi-vim) (after 0.1.1) works in it with nothing to set up:

| Keys | |
| --- | --- |
| `g r` | To the question; `j` and `k` in the conversation walk onto it too |
| `j k`, `g g`, `G` | Between the choices and buttons |
| `Space` | Picks, or takes back |
| `Enter` | Picks a choice; on a picked one goes on, or sends |
| `i`, `Esc` | Into a field, and out of it |

The next question has the keyboard as soon as it shows. A card that appears never takes it from you.

## How the agent uses it

It gets a tool, `questions__ask`, and a few lines in its prompt: use it for every question to you, ask all it needs at
once, mark what it recommends and say why. It still is the model that decides to call it, so a question may now and then
come as text. Subagents don't have it: they report to their agent, which asks. Pi's own approvals (Admin for a while,
making a thing) keep their own cards.

## Good to know

- **What it can do:** like every Pi plugin, its code runs with your Pi's rights and sees the page. It reads no files and
  sends nothing anywhere by itself: your answers go into the conversation, and so to the model your agent uses. It has no
  dependencies.
- **It may need a fix after a Pi update.** A weekly test against the newest Pi tells when it does.
- Another plugin that gives agents a tool for questions leaves them two to choose from. Keep one of them on.

## Working on it

```sh
npm install --ignore-scripts
npm run check && npm test
npm run test:browser   # a throwaway Pi with pi-vim beside this folder's copy; PI_VIM names another folder
                       # PI_ROAM_CLI names another Pi's dist/pi-roam.js
```

It needs Pi Roam 1.10 and its Node (26.15.1) or newer. `questions.ts` says what a question and an answer are,
`worker.ts` is the agent's tool, and `questions-form.tsx` the card.

[MIT](LICENSE)
