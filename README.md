<img src="docs/logo.svg" alt="" width="72">

# Quick thoughts

**Say a thought, tap once, and it's where it belongs.** A journal entry or an idea goes to Obsidian, a task or a note goes to Notion. The same app then shows you the one thing to do now.

For Android and the Mac. Free and open source, with no account, no ads and no tracking.

![On the phone, three thoughts are written and saved. One lands in today's note in Obsidian, one among the thoughts, and one becomes a task in Notion](docs/hero.gif)

[**Get it for Android**](https://github.com/Premsaigg/quick-thoughts/raw/main/download/quick-thoughts.apk) · [**Get it for the Mac**](https://github.com/Premsaigg/quick-thoughts/raw/main/download/quick-thoughts-mac.zip) · [Set it up](#set-up-and-installation)

## Where the idea came from

My thoughts turn up when I'm away from my desk, and they aren't all the same kind. Some are journal entries, some are about a book, some belong to a project.

Each kind already had a home: my journal and writing in Obsidian, my projects and tasks in Notion. What I didn't have was a fast way in. So I built one with Claude: speak or type, say what it is with one tap, and move on.

Then it grew into what I open all day, for the next task, my habits and my projects, first on the phone and then at the notch of my Mac.

## Features

| | |
| --- | --- |
| **Capture** | Speak or type, pick a folder, save. It works offline too. |
| **Understands days** | "Pay the rent friday 10am" becomes a task for that time. |
| **Today** | One thing to do now, a short brief, and the day in order. |
| **Drag to plan** | Move a task, and the times of the others follow. |
| **Coming up** | The week ahead, and tasks that have no day yet. |
| **Habits** | Tick them off each day, and see your week. |
| **Projects** | Each project with its tasks, sub-tasks and notes. |
| **Your own setup** | You choose the folders, databases and colours, and switch off the pages you don't need. |

### Phone

| Do the next thing, drag the rest | Tick off habits | Keep only what you use |
| :---: | :---: | :---: |
| ![The task at hand is ticked off, the next one takes its place, and a later task is dragged to an earlier time](docs/phone-today.gif) | ![Three habits are ticked off, and the week shows them](docs/phone-habits.gif) | ![In the settings, habits, notes and projects are switched off, and leave the app](docs/phone-pages.gif) |

- **Widgets** to write, finish the next task and tick habits from the home screen.
- **Share** any article or text to the app, and add your thought to it.
- **Notifications** before an event, in the morning and in the evening. All are off until you want them.

### Mac

Rest the pointer on the notch and it opens. Move away and it closes, with your words kept. Without a notch, it sits in the middle of the menu bar.

![The notch opens with a place to write, the tasks and the habits. T, P and C open Today, Projects and Capture](docs/mac-open.gif)

**Write from any app.** Press ⌥ Space, type, and press Return. ⇧⌥ Space listens instead.

![A line opens at the notch. "Call the plumber tomorrow 5pm" turns into a task for that time](docs/mac-write.gif)

**Plan and focus.** Drag a task to another time. Press play, and the time you spend on it counts beside the notch and adds up in Notion.

![A task is dragged to an earlier time, then the focus timer starts and stays beside the notch](docs/mac-plan.gif)

| Keys | |
| --- | --- |
| ⌥ Space, ⇧⌥ Space | Write, or speak, from any app |
| C, T, P, F | Capture, Today, Projects, Focus |
| ⌘1, ⌘2, … | Choose where the words go |
| Esc | One step back |

## Set-up and installation

You need Android 10 or later, or macOS 13 or later. Use Obsidian, Notion, or both.

[![The setup in six steps, from the download to the first notes](docs/set-up.gif)](docs/set-up.mp4)

**1. Install**

- **Phone:** download [quick-thoughts.apk](https://github.com/Premsaigg/quick-thoughts/raw/main/download/quick-thoughts.apk) and tap it. Android asks you to allow installs from your browser, since the app isn't in the Play Store.
- **Mac:** download [quick-thoughts-mac.zip](https://github.com/Premsaigg/quick-thoughts/raw/main/download/quick-thoughts-mac.zip), open it, and move the app to Applications. macOS stops it the first time, since Apple hasn't checked it. If you trust it, click **Open Anyway** under **System Settings → Privacy & Security**. Each new version needs this again.

**2. Connect Notion**

1. Make a connection at [notion.so/my-integrations](https://www.notion.so/my-integrations) that can read, update and insert content, and give it access to your databases.
2. Paste its key into the app, and choose your databases for tasks, projects and events. [Which fields they need](docs/set-up.md#how-to-set-up-notion)

**3. Connect Obsidian**

1. Put [main.js](https://github.com/Premsaigg/quick-thoughts/blob/main/obsidian-plugin/main.js) and [manifest.json](https://github.com/Premsaigg/quick-thoughts/blob/main/obsidian-plugin/manifest.json) in a folder `quick-thoughts-feed` inside your vault's `.obsidian/plugins`, and switch the add-on on under **Community plugins**.
2. In its settings, add a route for each folder of the app, such as Journal to the daily note, and click **Make the folders**. This needs Google Drive on your computer.
3. In the app, choose that Google Drive folder and tap **Save**. [More on routes](docs/set-up.md#how-a-note-reaches-obsidian)

With both apps, use the same key and the same folder in each. Nothing else links them.

**Your data stays yours.** The app has no server. It talks to Notion with your own key, which stays locked on your device, and notes for Obsidian go through your own Google Drive. [Privacy in full](docs/set-up.md#privacy)

To change the code, see [how to build and test it](docs/set-up.md#build-the-apps-yourself).

## Licenses and contact

Quick thoughts is under the [MIT licence](LICENSE). Its font, Inter, is under the [SIL Open Font License](docs/fonts/inter-OFL.txt).

Found a bug, or have an idea? [Open an issue](https://github.com/Premsaigg/quick-thoughts/issues), or find me on GitHub as [@Premsaigg](https://github.com/Premsaigg).

Built with [Claude](https://claude.com/claude-code).
