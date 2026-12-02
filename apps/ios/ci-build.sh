#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p artifacts
python3 generate-icons.py
python3 generate-project.py --generate
python3 - <<'PY'
import json,plistlib,pathlib
for a in json.load(open('catalogue.json')):
 info=plistlib.loads(pathlib.Path('Generated',a['id'],'Info.plist').read_bytes())
 assert info['LiANNAppID']==a['id'] and info['CFBundleDisplayName']==a['name'],'App profile metadata was overwritten'
 assert 'NSAppTransportSecurity' not in info,'Release must not inherit the isolated localhost test exception'
 debug=plistlib.loads(pathlib.Path('Generated',a['id'],'Debug-Info.plist').read_bytes())
 assert list(debug['NSAppTransportSecurity']['NSExceptionDomains'])==['localhost']
PY
swift test --parallel 2>&1 | tee artifacts/core-tests.log
python3 - <<'PY' > artifacts/targets.tsv
import json
for a in json.load(open('catalogue.json')):print(''.join(w.title() for w in a['id'].split('-'))+'\t'+a['bundle'])
PY
device=$(xcrun simctl list devices available -j | python3 -c 'import json,sys; d=json.load(sys.stdin);print(next(x["udid"] for a in d["devices"].values() for x in a if x["name"].startswith("iPhone")))')
xcrun simctl boot "$device" || true
xcrun simctl bootstatus "$device" -b
while IFS=$'\t' read -r scheme bundle; do
  echo "Building and launching $scheme on iPhone"
  xcodebuild -project LiANNSuite.xcodeproj -scheme "$scheme" -configuration Debug -destination "platform=iOS Simulator,id=$device" -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- build > "artifacts/$scheme-simulator.log" 2>&1 || { tail -100 "artifacts/$scheme-simulator.log"; exit 1; }
  app="DerivedData/Build/Products/Debug-iphonesimulator/$scheme.app"
  /usr/libexec/PlistBuddy -c 'Print :LiANNAppID' "$app/Info.plist" > "artifacts/$scheme-profile.txt"
  xcrun simctl install "$device" "$app"
  xcrun simctl launch "$device" "$bundle" --container-test
  sleep 1
  xcrun simctl io "$device" screenshot "artifacts/$scheme-iphone.png"
  xcrun simctl terminate "$device" "$bundle"
done < artifacts/targets.tsv
echo 'Running iPhone native account and all-app WebKit checks'
export IOS_IPHONE_CHECKS=passed IOS_IPAD_CHECKS=passed
suite_failures=0
if ! xcodebuild -project LiANNSuite.xcodeproj -scheme Hub -destination "platform=iOS Simulator,id=$device" -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- -resultBundlePath artifacts/iPhone.xcresult test > artifacts/iphone-ui-tests.log 2>&1; then
  tail -100 artifacts/iphone-ui-tests.log
  IOS_IPHONE_CHECKS=failed
  suite_failures=1
fi
ipad=$(xcrun simctl list devices available -j | python3 -c 'import json,sys;d=json.load(sys.stdin);print(next(x["udid"] for a in d["devices"].values() for x in a if x["name"].startswith("iPad")))')
xcrun simctl boot "$ipad" || true
xcrun simctl bootstatus "$ipad" -b
while IFS=$'\t' read -r scheme bundle; do xcrun simctl install "$ipad" "DerivedData/Build/Products/Debug-iphonesimulator/$scheme.app"; done < artifacts/targets.tsv
echo 'Running iPad native account and all-app WebKit checks'
if ! xcodebuild -project LiANNSuite.xcodeproj -scheme Hub -destination "platform=iOS Simulator,id=$ipad" -derivedDataPath DerivedData CODE_SIGNING_ALLOWED=YES CODE_SIGN_IDENTITY=- -resultBundlePath artifacts/iPad.xcresult test > artifacts/ipad-ui-tests.log 2>&1; then
  tail -100 artifacts/ipad-ui-tests.log
  IOS_IPAD_CHECKS=failed
  suite_failures=1
fi
# Archives are intentionally unsigned. Apple Team signing is a separate final distribution step.
while IFS=$'\t' read -r scheme bundle; do
 echo "Archiving unsigned device build $scheme"
 xcodebuild -project LiANNSuite.xcodeproj -scheme "$scheme" -configuration Release -destination 'generic/platform=iOS' -archivePath "artifacts/$scheme-unsigned.xcarchive" CODE_SIGNING_ALLOWED=NO archive > "artifacts/$scheme-device.log" 2>&1 || { tail -100 "artifacts/$scheme-device.log"; exit 1; }
done < artifacts/targets.tsv
ditto -c -k --keepParent DerivedData/Build/Products/Debug-iphonesimulator artifacts/LiANN-iOS-simulator-apps.zip
python3 - <<'PY'
import json,pathlib,os
apps=json.load(open('catalogue.json'))
pathlib.Path('artifacts/acceptance.json').write_text(json.dumps({'version':'0.1.0-test.1','apps':[a['id'] for a in apps],'iphoneContainerTests':os.environ['IOS_IPHONE_CHECKS'],'ipadContainerTests':os.environ['IOS_IPAD_CHECKS'],'unsignedDeviceArchives':'built','physicalDeviceTests':'pending','azureProviderTests':'pending signed-in provider and device verification','appStoreSubmission':'not submitted'},indent=2))
PY
exit "$suite_failures"
