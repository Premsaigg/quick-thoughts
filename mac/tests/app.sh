#!/bin/sh
# Runs the app for tests (sh mac/build.sh test) with a pretend Notion and a folder of its own. SHOTS=folder keeps pictures.
set -eu
cd "$(dirname "$0")/.."
export QT_HOME="$(mktemp -d)" QT_API=http://localhost:8765/
mkdir "$QT_HOME/captures"
echo '{"id":"p1","type":"journal","created":"'"$(date +%Y-%m-%dT00:00:01)"'","text":"Written on the phone"}' > "$QT_HOME/captures/Phone captures.txt"
python3 - "$QT_HOME" <<'P'
import json, sys, time
h = sys.argv[1]
json.dump({'met': True, 'inbox': h + '/captures', 'looked': time.time() * 1000, 'picks': {'tasks': 't', 'projects': '', 'events': '', 'brief': '', 'notes': ''},
  'bases': [{'id': 't', 'name': 'Tasks', 'props': [{'name': 'Name', 'type': 'title'}, {'name': 'Status', 'type': 'status', 'options': [{'name': 'To do', 'group': 'todo'}, {'name': 'Done', 'group': 'closed'}]}, {'name': 'Due date', 'type': 'date'}]}]}, open(h + '/state.json', 'w'))
P
python3 tests/notion.py & n=$!
trap 'kill $n; security delete-generic-password -s app.quickthoughts.mac.test >/dev/null 2>&1 || true' EXIT
for i in $(seq 60); do curl -s -o /dev/null http://localhost:8765/ && break; sleep 1; done # a slow Mac needs a while
"out/Test.app/Contents/MacOS/Quick thoughts" & a=$!
( sleep 240; kill $a 2>/dev/null ) & 
wait $a
