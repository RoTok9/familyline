// One place for the things that change between test and release.
window.LT = {
  name: "Family Line",
  api: "https://familyline.tokarskirj.workers.dev",
  site: "https://rotok9.github.io/familyline",
  join: "https://familyline.tokarskirj.workers.dev/j" // the page an invite link opens; the code goes after "#"
};
// Local testing: open index.html?api=http://127.0.0.1:8787
(function () {
  try {
    var q = new URLSearchParams(location.search).get("api");
    if (q && /^(localhost|127\.0\.0\.1)$/.test(location.hostname)) window.LT.api = q;
  } catch (e) {}
})();
