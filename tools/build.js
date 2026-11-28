// Bundle the game into a single self-contained HTML file.
//   node tools/build.js                 -> dist/galaxybox.html (full standalone page)
//   node tools/build.js --fragment out  -> page body without <html>/<head>/<body> wrappers (for hosts that add their own)
'use strict';
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const args = process.argv.slice(2);
const fragment = args.includes('--fragment');
const outArg = args.filter((a) => !a.startsWith('--'))[0];
const out = outArg ? path.resolve(outArg) : path.join(root, 'dist', 'galaxybox.html');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const between = (a, b) => {
  const i = html.indexOf(a), j = html.indexOf(b);
  if (i < 0 || j < 0) throw new Error('marker missing: ' + a);
  return html.slice(i + a.length, j);
};
const body = between('<!-- BODY:START -->', '<!-- BODY:END -->').trim();
const scripts = [...between('<!-- SCRIPTS:START -->', '<!-- SCRIPTS:END -->').matchAll(/src="([^"]+)"/g)].map((m) => m[1]);
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
const fonts = html.match(/<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com[^"]+)"/)[1];
const js = scripts
  .map((s) => `<script>\n/* ${s} */\n${fs.readFileSync(path.join(root, s), 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`)
  .join('\n');

const head = `<title>GalaxyBox</title>
<link rel="stylesheet" href="${fonts}">
<style>
${css}
</style>`;

const page = fragment
  ? `${head}\n${body}\n${js}\n`
  : `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
${head}
</head>
<body>
${body}
${js}
</body>
</html>
`;

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`Wrote ${path.relative(process.cwd(), out)} (${(page.length / 1024).toFixed(0)} KB, ${scripts.length} scripts)`);
