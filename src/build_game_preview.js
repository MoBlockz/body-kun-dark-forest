// Bundles the dark Roblox MugeN (無限) WebGL2 HDR sword PvP game into game-preview.html
// (zero external URLs, T3 html_render compliant fixed-height layout, synchronous opening frame).

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
function strip(code) {
  return code
    .replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];\s*$/gm, '')
    .replace(/^\s*export\s+\{[^}]*\};\s*$/gm, '')
    .replace(/^\s*export\s+(?=(const|let|var|function|class)\b)/gm, '');
}

const files = [
  'math.js', 'sculpt.js', 'body_kun.js', 'regalia.js', 'weapons.js',
  'forest.js', 'animator.js', 'renderer.js', 'audio.js', 'game.js',
];
const bundle = files.map((f) => `// === ${f} ===\n` + strip(readFileSync(join(ROOT, 'src', f), 'utf8'))).join('\n\n');

const html = readFileSync(join(ROOT,'index.html'),'utf8').replace(/<link rel="(?:manifest|icon|apple-touch-icon)"[^>]*>/g,'').replace(
  /<script type="module">[\s\S]*?<\/script>/,
  () => '<script>\n' + bundle + '\nbootGame({noPointerLock:true});\n</script>'
);
writeFileSync(join(ROOT, 'game-preview.html'), html, 'utf8');
console.log(`Built game-preview.html (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`);
