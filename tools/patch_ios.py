"""Applies the app's settings to the generated Xcode project. Run after `npx cap add ios`."""
import plistlib, pathlib
p = pathlib.Path(__file__).resolve().parent.parent / "mobile/ios/App/App/Info.plist"
d = plistlib.load(open(p, "rb"))
d["CFBundleDisplayName"] = "Family Line"
d["NSCameraUsageDescription"] = "Take a photo to add to a memory in your family book."
d["NSPhotoLibraryUsageDescription"] = "Choose photos to add to a memory in your family book."
d["ITSAppUsesNonExemptEncryption"] = False
d["UISupportedInterfaceOrientations"] = ["UIInterfaceOrientationPortrait"]
d["UISupportedInterfaceOrientations~ipad"] = ["UIInterfaceOrientationPortrait", "UIInterfaceOrientationPortraitUpsideDown", "UIInterfaceOrientationLandscapeLeft", "UIInterfaceOrientationLandscapeRight"]
d["UIStatusBarStyle"] = "UIStatusBarStyleLightContent"
d["CFBundleURLTypes"] = [{"CFBundleURLName": "app.familyline.memories", "CFBundleTypeRole": "Editor", "CFBundleURLSchemes": ["familyline"]}]  # invite links open the app
plistlib.dump(d, open(p, "wb"))
print("Info.plist set for", d["CFBundleDisplayName"])

# The privacy manifest: UserDefaults is read by the Preferences plugin (reason CA92.1), no tracking, and the same data types as the App Privacy answers.
dt = lambda t: {"NSPrivacyCollectedDataType": t, "NSPrivacyCollectedDataTypeLinked": True, "NSPrivacyCollectedDataTypeTracking": False, "NSPrivacyCollectedDataTypePurposes": ["NSPrivacyCollectedDataTypePurposeAppFunctionality"]}
man = {"NSPrivacyTracking": False, "NSPrivacyTrackingDomains": [],
       "NSPrivacyAccessedAPITypes": [{"NSPrivacyAccessedAPIType": "NSPrivacyAccessedAPICategoryUserDefaults", "NSPrivacyAccessedAPITypeReasons": ["CA92.1"]}],
       "NSPrivacyCollectedDataTypes": [dt("NSPrivacyCollectedDataTypeName"), dt("NSPrivacyCollectedDataTypePhotosorVideos"), dt("NSPrivacyCollectedDataTypeOtherUserContent"), dt("NSPrivacyCollectedDataTypeUserID")]}
plistlib.dump(man, open(p.parent / "PrivacyInfo.xcprivacy", "wb"))
proj = p.parent.parent / "App.xcodeproj/project.pbxproj"
if "PrivacyInfo.xcprivacy" not in proj.read_text():
    print("WARNING: PrivacyInfo.xcprivacy is not referenced in project.pbxproj. Add it to the App target's resources.")
