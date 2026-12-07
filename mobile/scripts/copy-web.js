// Copies the web app (../app) into www/ for Capacitor.
const fs = require("fs"), path = require("path");
const src = path.join(__dirname, "..", "..", "app"), out = path.join(__dirname, "..", "www");
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true });
// A release build must not ship with the support address unset on the website pages the app links to.
const site = path.join(__dirname, "..", "..", "site");
const unset = fs.readdirSync(site).filter((f) => f.endsWith(".html") && fs.readFileSync(path.join(site, f), "utf8").includes("SUPPORT_EMAIL"));
if (unset.length) { console.error("Support address not set yet in: " + unset.join(", ") + ". Run tools/set_support.sh you@example.com"); if (process.env.LT_RELEASE) process.exit(1); }
console.log("www ready:", fs.readdirSync(out).join(", "));
