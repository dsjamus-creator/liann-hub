#!/usr/bin/env python3
"""Generate all iPhone/iPad targets with XcodeGen; no signing secrets or app-store identifiers invented."""
import json, pathlib, plistlib, subprocess, sys
root = pathlib.Path(__file__).resolve().parent
apps = json.loads((root/'catalogue.json').read_text())
project = {'name':'LiANNSuite','options':{'deploymentTarget':{'iOS':'16.0'},'xcodeVersion':'16.0'},'settings':{'base':{'SWIFT_VERSION':'5.0','IPHONEOS_DEPLOYMENT_TARGET':'16.0','TARGETED_DEVICE_FAMILY':'1,2','CODE_SIGN_STYLE':'Automatic','MARKETING_VERSION':'0.1.0','CURRENT_PROJECT_VERSION':'10001','ENABLE_USER_SCRIPT_SANDBOXING':'YES'}},'packages':{'LiANNCore':{'path':'.'}},'targets':{},'schemes':{}}
for app in apps:
 name = ''.join(w.title() for w in app['id'].split('-'))
 info = {'CFBundleDisplayName': app['name'],'CFBundleShortVersionString':'$(MARKETING_VERSION)','CFBundleVersion':'$(CURRENT_PROJECT_VERSION)','CFBundleIdentifier':'$(PRODUCT_BUNDLE_IDENTIFIER)','CFBundleExecutable':'$(EXECUTABLE_NAME)','CFBundleName':'$(PRODUCT_NAME)','CFBundlePackageType':'APPL','LSRequiresIPhoneOS':True,'UILaunchScreen':{},'UIApplicationSceneManifest':{'UIApplicationSupportsMultipleScenes':False},'UISupportedInterfaceOrientations':['UIInterfaceOrientationPortrait','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight'],'UISupportedInterfaceOrientations~ipad':['UIInterfaceOrientationPortrait','UIInterfaceOrientationPortraitUpsideDown','UIInterfaceOrientationLandscapeLeft','UIInterfaceOrientationLandscapeRight'],'LiANNAppID':app['id'],'ITSAppUsesNonExemptEncryption':False}
 if app['id'] in ['phrasepath','alongside','polyflow']: info['NSMicrophoneUsageDescription']='Use the microphone when you start a live conversation, classroom session or PolyFlow voice-onset input. PhrasePath saves text, not audio recordings.'
 if app['id']=='alongside': info['NSCameraUsageDescription']='Use the camera only when you choose video in your classroom.'
 if app['id']=='phrasepath':
  info['NSLocationWhenInUseUsageDescription']='Record your trip when you tap Start recording and choose the location for stops, photos and conversation text.'
  info['UIBackgroundModes']=['location']
  info['NSLocationTemporaryUsageDescriptionDictionary']={'JourneyPrecision':'Precise location places your confirmed journey points accurately.'}
 out = root/'Generated'/app['id'];out.mkdir(parents=True,exist_ok=True)
 (out/'Info.plist').write_bytes(plistlib.dumps(info))
 debug_info=dict(info)
 debug_info['NSAppTransportSecurity']={'NSExceptionDomains':{'localhost':{'NSExceptionAllowsInsecureHTTPLoads':True}}}
 (out/'Debug-Info.plist').write_bytes(plistlib.dumps(debug_info))
 project['targets'][name]={'type':'application','platform':'iOS','sources':['App',{'path':'catalogue.json','buildPhase':'resources'},{'path':str(out.relative_to(root))+'/Assets.xcassets','buildPhase':'resources'}],'info':{'path':str(out.relative_to(root))+'/Info.plist','properties':info},'settings':{'base':{'PRODUCT_BUNDLE_IDENTIFIER':app['bundle'],'ASSETCATALOG_COMPILER_APPICON_NAME':'AppIcon'}},'dependencies':[{'package':'LiANNCore'},{'sdk':'CoreLocation.framework'},{'sdk':'CoreMIDI.framework'},{'sdk':'WebKit.framework'}]}
 project['schemes'][name]={'build':{'targets':{name:'all'}}}
 project['targets'][name]['settings']['configs']={'Debug':{'INFOPLIST_FILE':str(out.relative_to(root))+'/Debug-Info.plist'},'Release':{'INFOPLIST_FILE':str(out.relative_to(root))+'/Info.plist'}}
project['targets']['ContainerTests']={'type':'bundle.ui-testing','platform':'iOS','sources':['UITests'],'settings':{'base':{'PRODUCT_BUNDLE_IDENTIFIER':'com.lwliann.suite.ios.uitests','GENERATE_INFOPLIST_FILE':'YES'}},'dependencies':[{'target':'Hub'}]}
project['targets']['HubUnitTests']={'type':'bundle.unit-test','platform':'iOS','sources':['UnitTests'],'settings':{'base':{'PRODUCT_BUNDLE_IDENTIFIER':'com.lwliann.suite.ios.unittests','GENERATE_INFOPLIST_FILE':'YES'}},'dependencies':[{'target':'Hub'}]}
project['schemes']['Hub']['test']={'targets':['HubUnitTests','ContainerTests']}
(root/'project.yml').write_text(json.dumps(project,indent=2)+'\n')
print('Prepared '+str(len(apps))+' iPhone and iPad app targets.')
if '--generate' in sys.argv: subprocess.run(['xcodegen','generate','--spec',str(root/'project.yml')],cwd=root,check=True)
