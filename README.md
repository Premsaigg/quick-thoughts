![Quick thoughts logo](docs/logo.svg)

# Quick thoughts

Say a thought into your phone, tap once, and it's filed where it belongs.

For example, you're walking home and think, "That book was really about patience." You open the app, say it, pick **Thought**, and save. Next time you open Obsidian, it's there as a note.

If it's about your day, pick **Journal** and it joins today's daily note. If it's something to do, pick **Note** and name the day, and it goes to your task list in Notion.

![Writing a thought, the one thing to do now with the day under it, the habits of the week, projects with their next task, and the home screen widgets](docs/today.png)

- **Capture:** speak or type, pick where it goes under the page, and save. You can correct or delete a note later. Your phone's spell checker underlines mistakes, if it's switched on.
- **What you wrote:** swipe up, or tap the line with your last note, to read what you saved, folder by folder. Swipe down to go back.
- **Notes:** for everything that is neither journal nor thought, such as an idea, a book to read or a number to keep. They go to one page in Notion. A note with a day or a time in it, such as "Pay the rent friday 10am", becomes a task at once, unless you say it stays a note. Claude, or you, can sort the others each morning into tasks, ideas and project notes. If one went to the wrong place, tap it and pick another.
- **Share:** share an article or some text from another app to Quick thoughts, and add your thought above the link, which stays in the note. Open a saved note and tap the share icon to send it to any app on your phone, as text or as a picture.
- **Today:** see the one thing to do now, with **Done** and **Not now** beside it. Under it are a short brief of the day and the rest of its tasks and events, to tick off. Tap **Write or speak** at the bottom to add a task. Tap a name in the brief to open that task, event or project. The app writes the brief from your lists, or shows one that Claude or anything else writes in Notion each morning.
- **Coming up:** under Today, for this week, what comes after it, and tasks with no day yet. Tap one of those to give it a day.
- **Habits:** the ring beside **Write or speak** shows how many are left today. Tap it to tick them off. The Habits page under Today shows your week, and five weeks of each habit. A habit can be for every day, for some days, or for a number of times a week. It can tick itself when you save a note in a folder. Once it needs no thought, call it **Second nature**, and it leaves the ring and the reminders.
- **Projects:** a tab of its own, with each active project and its next task, then the planned ones. Open one to change its status, tick its tasks and add notes.
- **Ideas:** under Projects, for ideas that aren't projects yet. Add notes to one, then make it a project or drop it.
- **Notifications:** one 10 minutes, 30 minutes or an hour before an event, with its place, one in the morning with the brief and the day's habits, one in the evening to log the habits that are left, a reminder the day before a sign-up closes, and an evening nudge if you wrote nothing. Each is off until you turn it on.
- **Colours:** choose the background, and the folders take shades that match it. You can also pick a colour for each folder yourself.
- **Widgets:** write a note, finish the next thing and tick off habits from your home screen.
- **Offline:** notes are kept on your phone until they can be sent.

It's for Android, with a [companion for the Mac](#on-a-mac), and it's free. It has no sign-up of its own, no ads and no tracking. Your notes go only to your own Google Drive, Obsidian and Notion.

## Why this app

My thoughts turn up when I'm away from my desk, and they aren't all the same kind. Some are journal entries. Some are opinions on things I've read or watched. Some belong to a project I'm working on.

Each kind already had a home. My journal and my writing are in Obsidian, and my projects and tasks are in Notion. What I didn't have was a fast way in from my phone. I wanted to speak or type a thought, say what it is with one tap, and have it land in the right place, without a chain of apps to keep in sync.

It began as a simple page for quick notes. Then I wanted it on my home screen, as a widget I could write from, with today's tasks one tap away. A web page couldn't do that, so it became a small Android app, built with Claude.

The first version knew only my own vaults, folders and databases. That wouldn't have helped anybody else, so now you choose all of them.

## How a note reaches Obsidian

The app writes one file, `Phone captures.txt`, to a Google Drive folder you pick. The file holds the notes of the last 90 days, and older ones stay on the phone. An Obsidian add-on on your computer reads that file and brings each note into your vault. If you edit or delete a note in the app, the add-on changes or removes its own copy, unless you have changed that copy in Obsidian. A removed note that had a file of its own goes to your computer's trash.

Where a note goes depends on the folder you tapped in the app. In the add-on, each vault has its own **routes**. A route has:

| Part | What it is | Example |
| --- | --- | --- |
| Button name | The name of the folder in the app | `Recipe` |
| Drive subfolder | Optional. Text files (`.md`) that anything else saves in this subfolder of the captures folder are brought in too | `Recipes` |
| Note folder | A folder in this vault, where each note becomes a file of its own. Leave it empty to add the note to the daily note, as the time with your text below it | `Cooking/Ideas` |

For example, one vault can take `Journal` into its daily notes while another takes `Thought` and `Recipe` into two folders. If several routes of a vault go to its daily notes, each entry also gets a tag such as `#journal`. If no vault has a route for a folder, its notes wait in the file, and the add-on's settings offer to take them.

The add-on can also list what is new in folders you choose, such as your writing or your book highlights. Under **Index folders** in its settings, name each folder and a heading. The daily note then shows the text of each new note under that heading. The text stays in its own note, so later changes show too. If a note has a heading "Highlights", only that part shows. Switch off **Show their text** to get only links.

### What the add-on can reach

- **Files outside your vault:** it reads the captures folder in Google Drive on your computer, because that is where the phone's notes arrive. It makes that folder and its subfolders only when you click **Make the folders**. It never changes or deletes a captured file.
- **Your vault:** it makes new notes, adds to daily notes, and changes or removes only the entries and notes it wrote itself.
- **Network:** none. Google Drive's own app does the syncing. There are no ads and no tracking.

It needs Obsidian on a computer. The app and Google Drive are free to use, and Google Drive needs a Google account.

## How to set up Notion

The app works with a database for tasks, one for projects and one for events, and a page for notes. You can use all of them, or only one. This is a good structure if you're starting fresh:

**Tasks**

| Property | Type | Needed | What the app does with it |
| --- | --- | --- | --- |
| Task name | Title | Yes | Shows it |
| Status | Status: Not started, In progress, Done | Yes | Lists open tasks, and sets it to Done when you tick one off |
| Due date | Date | No | Sorts tasks into today, overdue and later |
| Priority | Select: High, Medium, Low | No | Puts the important ones first |
| Project | Relation to Projects | No | Shows a project's tasks on its page |
| Parent task | Relation to Tasks itself | No | Shows sub-tasks under their task |
| Minutes | Number | No | Adds up the time of the focus sessions from the Mac app |

**Projects**

| Property | Type | Needed | What the app does with it |
| --- | --- | --- | --- |
| Project name | Title | Yes | Shows it |
| Status | Status: Idea, Planned, Active, Paused, Completed, Archived | No | Lists active projects first, folds away paused and finished ones, and keeps those on Idea under **Ideas**. **Make it a project** sets Planned, and **Drop** sets Archived |

**Events**

| Property | Type | Needed | What the app does with it |
| --- | --- | --- | --- |
| Event name | Title | Yes | Shows it |
| Date | Date, with a time or an end if it has one | Yes | Shows the event today or in the coming two weeks, and later ones by date |
| Status | Status: Interested, Registered, Attended, Skipped | No | Shows events you go to, leaves out Interested and Skipped, and sets it to Attended when you tick the event off |
| Register by | Date | No | Reminds you the day before, while the event is still on Interested |

**Habits** and **Habit log**

You don't have to make these two. Open **Habits** in the app and tap **Make the lists in Notion**. The app puts them on a page called Habits, if its key can open one, or else beside your notes. You can also keep habits only on the device, or choose lists that you have.

| List | Property | Type | What the app does with it |
| --- | --- | --- | --- |
| Habits | Name | Title | Shows it |
| Habits | How often | Select or text, such as Every day, Weekdays, 3 a week or Mon Wed Fri | Plans the week. Anything else counts as every day |
| Habits | Ticks itself | Select or text, such as With a Journal note | Ticks the habit when you save a note in that folder |
| Habits | State | Select: Active, Second nature, Paused | Leaves the last two out of the ring and the reminders |
| Habit log | Day | Date | One entry for each day on which you did a habit |
| Habit log | Habit | Relation to Habits | Says which one |
| Habit log | From | Select: Phone, Mac, By itself | Says where it was ticked |

An event that is in Notion and in your phone's calendar, with the same name and day, shows once. The app never changes your phone's calendar: a tick on an event from there stays in the app.

The reminder before an event covers every event with a time, from Notion and from the calendars you left switched on. Events that last all day, and those marked Interested or Skipped, get none. If your calendar app reminds you too, turn one of them off.

An event whose description links to one of your tasks in Notion counts as time set aside for that task. It opens the task, can be started late, and is ticked by itself.

```
Projects                        Tasks
└─ Paint the kitchen   ◄─────   ├─ Choose the colour
   └─ Notes                     └─ Buy the paint
      └─ your notes                └─ Measure the walls  (sub-task)
```

Notes you add to a project go inside its page, under a heading called "Notes", or else one with the word "Thoughts" or "Notes" in it. A page with neither gets a new heading. New projects use the database's default template if it has one.

### The page for notes

Make a page called **Notes**, and give the app's key access to it. If you have several pages with that name, choose one in the app's settings. If it isn't listed there yet, paste its link. The app adds a heading for each day, with the newest day on top, and a line for each note:

```
Sunday, 27 December 2026
• 9:12 am Call the plumber on Tuesday

Saturday, 26 December 2026
• Idea · 8:40 pm A shelf for swapping books → A shelf for swapping books
• Task · 1:30 pm Order running shoes → Order running shoes
```

The app writes only the time and your words. The type in front and the link at the end are for whoever sorts the notes later: you, or Claude in a daily task. A line without a type stands under **Not sorted yet** in the app. A tap on a sorted note shows where it went, opens that page, or puts the note somewhere else. For a type **Unsure**, the app shows the text of a nested bullet as a question.

### If you already have databases

Keep them. The names above are only examples, and extra properties do no harm. The app finds each part by its type:

- **Status** can be a status property, a checkbox, or a select called status, state or stage that has an option such as Done.
- **Due date** is a date, best with "due" or "deadline" in its name.
- **Priority** is a select called priority, importance or urgency.
- **Project** is any relation from tasks to the projects database.
- **Ideas** are the projects on a status such as Idea. Without one, the app says so under Ideas.
- **Events** need a date. Its status can use other words: the closed one that means attended, done or finished is set by a tick, and events on words like maybe or idea are left out.
- **Register by** is a date with a word like register, RSVP, sign-up or deadline in its name.
- **Sub-tasks** need a relation from tasks to themselves with "parent" in its name.

If one database is plainly for tasks, one for projects and one for events, the app picks them. Otherwise you choose. If you have several dates or statuses, you can choose which one counts.

### A brief written by Claude

Without any setup, the app writes the brief from ready-made sentences. For one in better prose, let Claude, or anything else that can write to Notion, replace the text of one page each morning:

1. Make a page called **Daily brief**, and give the app's key access to it.
2. Schedule a daily task in Claude that has your Notion and calendar connectors, and ask it to replace the page's text. The first line is the date alone, such as `2026-12-31`. Two or three short paragraphs follow.
3. In them, the name of a task, event or project is a link to its Notion page. The name of an event that is only in your calendar is in bold. The app makes both tappable, and crosses them out once they are done.

The app shows the page only on the day in its first line. On any other day, it writes the brief itself.

The same daily task can sort your notes before it writes. Ask it to look at the new lines on the Notes page, make tasks and events of the ones that are, put a type in front of each line, and add a link to what it made at the end. Tell it to keep your words as they are, and to ask when it isn't sure.

## Set it up

Here is the whole setup in a minute:

[![The setup in six steps, from the download to the first notes](docs/set-up.gif)](docs/set-up.mp4)

[Watch it as a video](docs/set-up.mp4), where you can pause it. The app and the add-on in it are real; the data is made up.

1. **Add-on:** do this in each vault, on your computer.
   - Download [main.js](https://github.com/Premsaigg/quick-thoughts/blob/main/obsidian-plugin/main.js) and [manifest.json](https://github.com/Premsaigg/quick-thoughts/blob/main/obsidian-plugin/manifest.json), with the download button at the top right of each file.
   - In Obsidian, open **Settings → Community plugins**. If you see **Exit Restricted mode**, click it.
   - Next to **Installed plugins**, click the folder icon. This opens the vault's `plugins` folder, which is hidden otherwise.
   - Make a folder there called `quick-thoughts-feed`, and put the two files in it.
   - Back in Obsidian, click the reload icon beside the folder icon, and switch on **Quick thoughts feed**.
2. **Routes:** in the add-on's settings, add a route for each folder of the app that this vault should take. Its **Button name** is the folder's name in the app.
3. **Drive:** in the same settings, name the captures folder and tap **Make the folders**. This makes the folder and the subfolders of your routes in Google Drive. It needs Google Drive for desktop. The folder is found by itself on a Mac, and on Windows if Drive is a drive letter. Elsewhere, make the folder yourself and set **Captures folder path**.
4. **App:** on your phone (Android 10 or later), download [quick-thoughts.apk](https://github.com/Premsaigg/quick-thoughts/raw/main/download/quick-thoughts.apk) and tap it. Android asks you to allow installs from your browser, since the app isn't in the Play Store. A short setup opens by itself. Everything in it is also in the settings, behind the icon at the top right.
   - **Obsidian notes:** save the file in the captures folder itself, not in a subfolder.
   - **Folders:** give them the same names as your routes. You can have up to four. Hold and drag to change their order, and the first one opens first.
   - **Calendar, colours and notifications:** all optional, in the same place.
   - **Notion:** create a connection in Notion with an API token that can read, update and insert content, and give it access to your databases. Paste the token, then choose the databases and the page for notes.

You can use Obsidian without Notion, or Notion without Obsidian.

If notes take long to arrive, look at **Transfer files only over Wi-Fi** in the settings of the phone's Google Drive app.

## On a Mac

The Mac app sits at the notch, or in the middle of the menu bar on a Mac without one. It needs macOS 13 or later.

![The first page at the notch, with the focus bar, a place to write, the tasks and the habits, and under it the pages Today, Coming up and Projects](docs/mac.png)

- **⌥ Space** opens one line from any app. Write or speak, choose a place with ⌘1, ⌘2 and so on, and press Return.
- **⇧⌥ Space** opens the same line and listens at once. Return saves what it heard; the shortcut again stops listening and keeps the words, to correct them first.
- **⌃⌥1, ⌃⌥2 and so on** open the line straight in one place.
- **Rest the pointer on the notch**, or click it, to see the first page: what to focus on, a place to write, the tasks of today and the habits. Everything can be ticked or started right there.
- **C, T, P and F** open Capture, Today, Projects and Focus while you are not writing. Esc goes back.
- **Habits** can be ticked on the first page. Their own page shows the week and the month, and lets you tick a day that is over. In the evening a small window comes down by itself if some are left, and leaves the keyboard where it is.
- **Capture** has a page to write on, with your notes beside it. Click one to change or delete it there, also one that you wrote on the phone. **Today** has the day's summary, the thing to start, and the day in order. Drag a task to another place, here or on the first page, and the times follow: the tasks change places among them, and events stay where they are. A task with sub-tasks for today leaves its place to them. **Coming up** shows the week, with the tasks that have no day yet under it: drag one to a day to plan it. **Projects** goes from the project to its sub-projects, their tasks and the sub-tasks. The window closes when the pointer leaves, and keeps what you were writing.
- **A day or a time in your words**, such as "tomorrow 5pm", changes colour as soon as it is understood, and the note becomes a task for that time.
- **Drop** a link or some text on the notch, or select text in another app and choose **Services, Add to Quick thoughts**.
- Beside the notch stands the focus timer, such as "12 min", or what begins in the next half hour. Otherwise nothing stands there.
- **Before an event**, if you turn it on under **Notifications**, the app plays one sound and comes down from the notch with the minutes that are left. An online event has a **Join** button. **At the time of a task** it comes down too, unless you turn that off there.
- **The focus timer** counts up from the moment you press ▶, on a task or on nothing in particular. Every 30 minutes, or as often as you choose under **Focus**, it asks whether to keep going. **Done** ticks the task, and **Stop** leaves it open and asks what you got done. If the Mac wasn't touched for 15 minutes, that time is left out unless you say it counts. The minutes add up on the task in Notion, in a number field called **Minutes** (the app can add it for you, under **Connections**), and your line goes to the project's notes, or to the task's own page if it has no project. Time without a task is only added up on the Mac.
- **The evening wrap-up** comes only on a day when more of today's tasks are open than done. Close them, or move them to another day. Its time is under **Notifications**.
- **With two screens**, the window opens on the one that the pointer is on.
- **The icon in the menu bar** opens the window, a line to write on, the focus timer, and the settings.

### Install it

1. Download [quick-thoughts-mac.zip](https://github.com/Premsaigg/quick-thoughts/raw/main/download/quick-thoughts-mac.zip), open it, and move **Quick thoughts** to your Applications folder.
2. Open it. macOS stops it the first time, since the app isn't checked by Apple. If you trust it, go to **System Settings → Privacy & Security**, scroll down, and click **Open Anyway**. Each new version needs this again.
3. The settings open by themselves. Under **Connections**, choose the captures folder if the app hasn't found it, and paste your Notion token. When macOS asks if the app may use the key, choose **Always Allow**.

If ⌥ Space or ⇧⌥ Space already belongs to another app, choose other keys in the settings.

### With the phone app

It works with the phone app, or without it. Set up each one with the same Notion token and the same captures folder; nothing else links them, and there is no account.

- **Files:** each Mac writes its own file in the captures folder, `Phone captures Mac ….txt`. The Obsidian add-on reads all of them.
- **Folders:** the phone leads. Their names and order come over to the Mac by themselves.
- **The Mac's notes on the phone:** pick the Mac's file once in the phone app, under **Connections**.
- **Habits:** both show the same ticks, through Notion.
- **The reminder before an event** has its own switch on each. If both are on, both remind you.
- **The morning and evening reminders:** under **Notifications**, the Mac asks where they should come: on the Mac, on the phone, or on the one you're using. The last one needs the Mac's file on the phone, and the phone then waits five minutes to see if the Mac was first.

## Privacy

The app has no server of its own and no third-party libraries. It talks directly only to Notion, with your own key, which is encrypted by the phone's secure store. It reads your phone's calendars only if you allow it, and what it reads there stays on the phone, with one exception: when you tick a calendar event, its name, day and time go into the captures file, so that the Mac app shows the tick too. Notes for Obsidian go through the Google Drive app on your phone. Speech is turned into text by the phone's own speech service.

The Mac app works the same way. It keeps the Notion key in the Mac's keychain, and turns speech into text on the Mac itself where macOS can, or else through Apple's service.

## Build the app yourself

You don't have to: there is a ready-made install file in the [download](download) folder. To build your own, you need a JDK 17, `zip`, and the Android SDK with platform 35 and build-tools 35.0.0.

```sh
cd android
cp signing.properties.example signing.properties  # your own signing key
ANDROID_HOME=/path/to/sdk CODE=1 NAME=1.0 bash build.sh quick-thoughts.apk
```

Raise `CODE` for each update, and keep the signing key: an update signed with another key won't install over the app. So your own build can't replace the ready-made one either: uninstall that first, which deletes the notes and settings kept in the app.

For the Mac app, run `sh mac/build.sh` on a Mac with Xcode's command line tools. It puts the app in `mac/out`.

## Tests

`JSON_JAR=/path/to/json.jar bash android/tests/run.sh`. The script says what it needs.

For the Mac app: `node mac/tests/core.js`, `node mac/tests/page.js` (with Playwright), and on a Mac `sh mac/build.sh test && sh mac/tests/app.sh`.

## Licence

[MIT](LICENSE). The font Inter is under the SIL Open Font License; see [docs/fonts](docs/fonts).

Built with [Claude](https://claude.com/claude-code).
