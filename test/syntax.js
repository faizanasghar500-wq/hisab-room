// Checks that the inline app script in index.html and the other JS files parse, and that key wiring is present.
const fs = require("fs"), vm = require("vm"), path = require("path");
let bad = 0;
const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (c ? "" : " - " + d)); if (!c) bad++; };
const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
ok("index.html has an inline script", scripts.length > 0, "none");
scripts.forEach((s, i) => { try { new vm.Script(s); ok("inline script #" + i + " parses", true); } catch (e) { ok("inline script #" + i + " parses", false, e.message); } });
["config.example.js", "demo.js", "sw.js", "lib/money.js"].forEach(f => { try { new vm.Script(fs.readFileSync(path.join(root, f), "utf8")); ok(f + " parses", true); } catch (e) { ok(f + " parses", false, e.message); } });
ok("index.html loads lib/money.js", /<script src="lib\/money\.js"><\/script>/.test(html), "script tag missing");
ok("the app uses the tested money functions", ["parseAmount", "balances", "settle"].every(f => html.includes("HRMoney." + f + "(")), "own maths in index.html");
// Texts: the same keys in all three languages, and no key defined twice (the second one would win).
const texts = html.slice(html.indexOf("const T={"), html.indexOf("\nlet lang;")).replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/g, '""');
const keys = Object.fromEntries([...texts.matchAll(/\b(en|ur|hi):\{([^}]*)\}/g)].map(m => [m[1], [...m[2].matchAll(/(\w+):/g)].map(k => k[1])]));
ok("texts in three languages", Object.keys(keys).join() === "en,ur,hi", Object.keys(keys).join());
for (const [lang, list] of Object.entries(keys)) {
  const twice = list.filter((k, i) => list.indexOf(k) !== i), missing = keys.en.filter(k => !list.includes(k));
  ok(lang + ": no text defined twice", !twice.length, twice.join());
  ok(lang + ": no text missing", !missing.length, missing.join());
}
console.log(bad ? bad + " check(s) failed" : "all syntax checks passed");
process.exit(bad ? 1 : 0);
