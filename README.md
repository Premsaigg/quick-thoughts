# Quick thoughts

A small Android app for getting a thought out of your head by voice or text. Notes go to any Obsidian vault and folder you choose. Tasks, projects and project notes go to your own Notion databases.

![Capture, the keyboard view, Today and the widgets](docs/screens.png)

- **Capture:** write or speak, then tap one of your own buttons, such as Journal or Thought. You can have up to four. Saved notes can be edited later.
- **Today:** today's tasks from Notion, the next calendar event, and what is overdue. Tasks can be ticked off, moved and added, with sub-tasks if your database has them.
- **Two widgets:** one for each view.
- **Offline:** everything is kept on the phone until Google Drive or Notion has it.

There is no server and no account. The app talks only to Notion's API, with your own key, which is encrypted by the phone's secure store. It has no trackers and no third-party libraries.

## See the setup in a minute

[![The setup in six steps, from the download to the first notes](docs/setup.gif)](docs/setup.mp4)

[Watch it as a video](docs/setup.mp4), where you can pause it. The app and the add-on in it are real; the data is made up.

## How a note reaches Obsidian

The app writes one file, `Phone captures.txt`, to a Google Drive folder you pick. An Obsidian add-on on your computer reads that file and brings each note into your vault. If you edit a note on the phone, the add-on changes its own copy, unless you have changed that copy in Obsidian.

Where a note goes depends on the button you tapped. In the add-on, each vault has its own **routes**. A route has:

| Part | What it is | Example |
| --- | --- | --- |
| Button name | The same name as in the app | `Recipe` |
| Drive subfolder | Optional. Text files (`.md`) that anything else saves in this subfolder of the captures folder are brought in too | `Recipes` |
| Note folder | A folder in this vault, where each note becomes a file of its own. Leave it empty to add the note as a line in the daily note | `Cooking/Ideas` |

For example, one vault can take `Journal` into its daily notes while another takes `Thought` and `Recipe` into two folders. If no vault has a route for a button, its notes wait in the file, and the add-on's settings offer to take them.

## Your Notion databases

Any databases work, whatever they and their properties are called. The app reads each one's properties and finds the parts it needs by their type:

| Part | Found as | Needed |
| --- | --- | --- |
| Status | A status property, a select called status, state or stage, or a checkbox | For tasks |
| Due date | A date, such as "Due" or "Deadline" | No |
| Priority | A select called priority, importance or urgency | No |
| Project | A relation from tasks to your projects database | No |
| Sub-tasks | A relation from tasks to themselves with "parent" in its name | No |

If one database is plainly for tasks and one for projects, the app picks them. Otherwise you choose. You can use only one of them, or none. If you have several dates or statuses, you can choose which one counts.

Project notes go under a heading in the project's page with the word "Thoughts" in it, or else "Notes". A page with neither gets a new heading.

## Set it up

1. **Add-on:** copy `obsidian-plugin/main.js` and `manifest.json` to `.obsidian/plugins/quick-thoughts-feed/` in each vault, and switch the add-on on in Obsidian.
2. **Routes:** in the add-on's settings, add a route for each button this vault should take.
3. **Drive:** in the same settings, name the captures folder and tap **Make the folders**. This makes the folder and the subfolders of your routes in Google Drive. It needs Google Drive for desktop. The folder is found by itself on a Mac, and on Windows if Drive is a drive letter. Elsewhere, make the folder yourself and set **Captures folder path**.
4. **App:** on your phone (Android 10 or later), download `quick-thoughts.apk` from [Releases](https://github.com/Premsaigg/quick-thoughts/releases/latest) and tap it. Android asks you to allow installs from your browser, since the app isn't in the Play Store. In **Today**, open the settings icon at the top left.
   - **Obsidian notes:** save the file in the captures folder itself, not in a subfolder.
   - **Buttons:** give them the same names as your routes.
   - **Notion:** create a connection in Notion with an API token that can read, update and insert content, and give it access to your databases. Paste the token, then choose the databases.

You can use Obsidian without Notion, or Notion without Obsidian.

If notes take long to arrive, look at **Transfer files only over Wi-Fi** in the settings of the phone's Google Drive app.

## Build the app yourself

You don't have to: there is a ready-made install file under [Releases](https://github.com/Premsaigg/quick-thoughts/releases/latest). To build your own, you need a JDK 17, `zip`, and the Android SDK with platform 35 and build-tools 35.0.0.

```sh
cd android
cp signing.properties.example signing.properties  # your own signing key
ANDROID_HOME=/path/to/sdk CODE=1 NAME=1.0 bash build.sh quick-thoughts.apk
```

Raise `CODE` for each update, and keep the signing key: an update signed with another key won't install over the app. So your own build can't replace the ready-made one either: uninstall that first, which deletes the notes and settings kept in the app.

## Tests

`JSON_JAR=/path/to/json.jar bash android/tests/run.sh`. The script says what it needs.

## Licence

[MIT](LICENSE). The fonts Figtree and Newsreader are under the SIL Open Font License; see [docs/fonts](docs/fonts).

Built with [Claude](https://claude.com/claude-code).
