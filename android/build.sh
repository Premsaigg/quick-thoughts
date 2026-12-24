#!/bin/bash
# Builds the signed install file with Google's tools alone; the app has no other parts.
# ANDROID_HOME: the SDK (platform 35, build-tools 35.0.0). Usage: build.sh <out.apk>
# QT_SIGNING and QT_NOTION: signing.properties and notion.properties, if they are not beside this file.
# CODE and NAME: the version. CODE must go up for an update to install over the old app.
set -euo pipefail
OUT=$(realpath "$1"); cd "$(dirname "$0")"; QT_SIGNING=${QT_SIGNING:-signing.properties}; QT_NOTION=${QT_NOTION:-notion.properties}
 B=$ANDROID_HOME/build-tools/35.0.0; P=$ANDROID_HOME/platforms/android-35/android.jar; M=app/src/main; W=$(mktemp -d)
v(){ grep "^$1=" "$QT_SIGNING" | cut -d= -f2-; }
id(){ grep "^$1=" "$QT_NOTION" | cut -d= -f2- | grep -xE "[0-9a-fA-F-]{32,36}" || { echo "Set $1 in $QT_NOTION" >&2; return 1; }; }
TASKS=$(id tasks); PROJECTS=$(id projects); mkdir -p $W/gen/app/quickthoughts
echo "package app.quickthoughts; final class Databases { static final String TASKS = \"$TASKS\", PROJECTS = \"$PROJECTS\"; }" > $W/gen/app/quickthoughts/Databases.java
sed 's/<manifest /<manifest package="app.quickthoughts" /' $M/AndroidManifest.xml > $W/AndroidManifest.xml
$B/aapt2 compile --dir $M/res -o $W/res.zip
$B/aapt2 link -o $W/a.apk -I $P --manifest $W/AndroidManifest.xml -A $M/assets --java $W/gen --min-sdk-version 29 --target-sdk-version 35 --version-code "${CODE:-1}" --version-name "${NAME:-1.0}" $W/res.zip
javac -nowarn -Xlint:-options --release 17 -cp $P -d $W/classes $(find $M/java $W/gen -name '*.java')
$B/d8 --release --min-api 29 --lib $P --output $W $(find $W/classes -name '*.class')
(cd $W && zip -q a.apk classes.dex)
$B/zipalign -f 4 $W/a.apk $W/b.apk
PASS=$(v password) $B/apksigner sign --ks "$(v store)" --ks-key-alias "$(v alias)" --ks-pass env:PASS --out "$OUT" $W/b.apk
$B/apksigner verify --print-certs "$OUT"
rm -rf "$W"
