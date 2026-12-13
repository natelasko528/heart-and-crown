// Guards against a bug class that has bitten this codebase three times: a `//` comment in the middle of a
// one-line statement swallows the code after it ("// note for (const c of mine) order(c);" never runs).
// Run: node scripts/check-comments.mjs   (exits 1 and lists suspects)
import fs from 'fs';
import path from 'path';

const files = [];
(function walk(d) { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.ts')) files.push(p); } })('src');

const code = /\b(for|if|const|let|return|await)\b\s*[(\w].*[;{]/; // a statement keyword followed by code
const call = /\w\(.*\)\s*;|\)\s*[$\w.]+\s*=(?!=).*;/; // call or conditional assignment
let bad = 0;
for (const f of files) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    const m = line.match(/(?<![:"'`\\])\/\/(.*)$/); // a line comment that is not inside a URL or a string start
    if (m && code.test(m[1]) && call.test(m[1])) { bad++; console.log(`${f}:${i + 1}: code after // comment: ${m[1].trim().slice(0, 120)}`); }
  });
}
if (bad) { console.log(`\n${bad} line(s) look like code hidden behind a // comment. Use /* */ for mid-line notes.`); process.exit(1); }
console.log('check-comments: no code hidden behind // comments');
