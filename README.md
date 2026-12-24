# Quick thoughts

A small Android app for getting a thought out of your head by voice or text. Journal entries and thoughts go to Obsidian. Tasks, projects and project notes go to Notion.

![Capture, the keyboard view, Today and the widgets](docs/screens.png)

- **Capture:** write or speak, then tap Journal or Thought. Saved notes can be edited later.
- **Today:** today's tasks from Notion, the next calendar event, and what is overdue. Tasks can be ticked off, moved and added.
- **Two widgets:** one for each view.
- **Offline:** everything is kept on the phone until Google Drive or Notion has it.

There is no server and no account. The app talks only to Notion's API, with your own key, which is encrypted by the phone's secure store. It has no trackers and no third-party libraries.

## How a note reaches Obsidian

The app writes one file, `Phone captures.txt`, to a Google Drive folder you pick. An Obsidian add-on on your computer reads that file and brings each note into your vault: as a line in the daily note, or as a note of its own. If you edit a note on the phone, the add-on changes its own copy, unless you have changed that copy in Obsidian.

The add-on finds the folder by itself only on a Mac with Google Drive for desktop. Elsewhere, set **Captures folder path** in its settings to the subfolder described below.

## What you need in Notion

Two databases, with these exact names for properties and options:

| Database | Property | Type |
| --- | --- | --- |
| Tasks | Task name | Title |
| | Status | Status, with "Not started", "Done" and "Dropped" |
| | Due date | Date |
| | Priority | Select |
| | Projects | Relation to Projects |
| Projects | Summary | Title |
| | Status | Status, with "Planned", "Active", "Paused", "Completed" and "Archived" |

Projects also needs a default template. Project notes go under a heading with the word "Thoughts" in it. A page without one gets it.

## Build the app

There is no ready-made install file, because the IDs of your two databases are built in. You need a JDK 17, `zip`, and the Android SDK with platform 35 and build-tools 35.0.0.

```sh
cd android
cp notion.properties.example notion.properties    # the IDs of your databases
cp signing.properties.example signing.properties  # your own signing key
ANDROID_HOME=/path/to/sdk CODE=1 NAME=1.0 bash build.sh quick-thoughts.apk
```

Raise `CODE` for each update, and keep the signing key: an update signed with another key won't install over the app.

## Set it up

1. In Google Drive, make a folder **Obsidian captures**, with the subfolders **Journal** and **Info brain**.
2. In Notion, create a connection with an API token that can read, update and insert content, and give it access to the two databases.
3. Install the app. In **Today**, connect Notion with that token. For the Obsidian notes, save the file in **Obsidian captures** itself, not in a subfolder.
4. Copy `obsidian-plugin/main.js` and `manifest.json` to `.obsidian/plugins/quick-thoughts-feed/` in your vault, and switch the add-on on in Obsidian.
5. In the add-on's settings, choose what the vault takes:
   - **Journal entries:** set **Captures subfolder** to `Journal`.
   - **Thoughts:** set it to `Info brain`. Set **Note folder** too if each thought should be a note of its own.

If notes take long to arrive, look at **Transfer files only over Wi-Fi** in the settings of the phone's Google Drive app.

## Tests

`JSON_JAR=/path/to/json.jar bash android/tests/run.sh`. The script says what it needs.

## Licence

[MIT](LICENSE). The fonts Figtree and Newsreader are under the SIL Open Font License; see [docs/fonts](docs/fonts).

Built with [Claude](https://claude.com/claude-code).
