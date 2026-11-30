#!/usr/bin/env node
// Season rollover helper.
//
// Usage:  node scripts/new-season.js 2027-28
//
// Rewrites the human-facing season label (e.g. "2026-27") in index.html and
// README.md. It deliberately does NOT touch app.js: the built-in fallback
// season dates and `seasonLabel` there must be updated by hand once the NHL
// publishes the new schedule (the app self-corrects from /api/schedule?bounds=1,
// but the fallback should still be refreshed).
//
// Manual steps this script cannot do for you:
//   - Rename the Vercel project (or accept the old *.vercel.app subdomain)
//   - Update og:url / og:image / twitter:image domains in index.html if the
//     domain changes
//   - Regenerate og-image.png if it shows the season year
//   - Update the fallback dates + seasonLabel in app.js (see its comment block)

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const arg = process.argv[2];

if (!arg || !/^\d{4}-\d{2}$/.test(arg)) {
    console.error('Usage: node scripts/new-season.js YYYY-YY   (e.g. 2027-28)');
    process.exit(1);
}

const CURRENT = '2026-27';
const FILES = ['index.html', 'README.md'];

for (const rel of FILES) {
    const file = path.join(ROOT, rel);
    let text;
    try {
        text = fs.readFileSync(file, 'utf8');
    } catch (err) {
        console.warn(`skip ${rel}: ${err.message}`);
        continue;
    }
    const count = (text.match(new RegExp(CURRENT.replace('-', '\\-'), 'g')) || []).length;
    if (count === 0) {
        console.log(`${rel}: no "${CURRENT}" found - already up to date?`);
        continue;
    }
    fs.writeFileSync(file, text.split(CURRENT).join(arg));
    console.log(`${rel}: replaced ${count} occurrence(s) of "${CURRENT}" -> "${arg}"`);
}

console.log(`
Done. Remaining manual steps for the ${arg} season:
  1. app.js - update seasonStart/seasonEnd fallback dates and seasonLabel
     once the NHL publishes the schedule (top of app.js, marked comment block).
  2. Vercel - rename the project or update the domain, then fix the
     og:url / og:image URLs in index.html if they change.
  3. icons/og-image - regenerate if it shows the old season year.
`);
