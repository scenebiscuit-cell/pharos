// Checks the security policy that build_demo.py writes into each generated page:
// one inline script, allowed only by its SHA-256 hash, no inline event handlers, and a tight list of outside hosts.
// Run after `python build_demo.py`:  node tests/csp.js
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) process.exitCode = 1; };
for (const file of ["index.html", "demo/index.html", "portal/index.html"]) {
  const html = fs.readFileSync(path.join(__dirname, "..", file), "utf8").replace(/\r\n/g, "\n");   // browsers read CRLF as LF
  const csp = (html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/) || [])[1] || "";
  const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
  ok(scripts.length === 1, `${file}: exactly one script`);
  const hash = crypto.createHash("sha256").update(scripts[0][1], "utf8").digest("base64");
  const src = (csp.match(/script-src ([^;]+)/) || [])[1] || "";
  ok(src === `'sha256-${hash}'`, `${file}: the policy allows this script and nothing else`);
  ok(csp.startsWith("default-src 'none'") && csp.includes("base-uri 'none'") && csp.includes("form-action 'none'"), `${file}: everything not listed is refused`);
  const hosts = ((csp.match(/connect-src ([^;]+)/) || [])[1] || "").split(" ");
  ok(hosts.every(h => /^https:\/\/[\w.-]+$/.test(h) || h === "http://localhost:11434" || h === "'none'") && hosts.length <= 2, `${file}: network calls limited to ${hosts.join(", ")}`);
  ok(!/\son[a-z]+\s*=\s*["']/i.test(html.replace(scripts[0][0], "")), `${file}: no inline event handlers in the markup`);
  ok(!/\beval\(|new Function\(/.test(scripts[0][1]), `${file}: the script never builds code from text`);
}
if (!process.exitCode) console.log("all passed");
