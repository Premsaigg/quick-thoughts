#!/bin/bash
# Checks the page, the Notion code and the Obsidian add-on. Needs a JDK 17, Node, and `npm i playwright moment` in the repository's root.
# JSON_JAR: org.json, such as https://repo1.maven.org/maven2/org/json/json/20240303/json-20240303.jar
set -euo pipefail
cd "$(dirname "$0")"; J=../app/src/main/java/app/quickthoughts; W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
javac -cp "$JSON_JAR" -d $W/out $J/Notion.java $J/Schema.java $J/Habits.java $J/Day.java $J/Brief.java $J/Http.java jt/app/quickthoughts/T.java
java -cp "$W/out:$JSON_JAR" app.quickthoughts.T
node page.js
node ../../obsidian-plugin/tests/daily-note.js 2>/dev/null | tail -1
node ../../obsidian-plugin/tests/own-notes.js 2>/dev/null | tail -1
node ../../obsidian-plugin/tests/routes.js 2>/dev/null | tail -1
cmp ../../manifest.json ../../obsidian-plugin/manifest.json # Obsidian's plugin directory reads the one in the root
