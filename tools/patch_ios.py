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
plistlib.dump(d, open(p, "wb"))
print("Info.plist set for", d["CFBundleDisplayName"])
