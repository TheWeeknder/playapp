// Copies the settings window's HTML, CSS and SVG images (the Spotify logos) next to its compiled scripts in
// dist/renderer, and the small playapp icon (D40) for the sidebar.
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const from = path.join(root, 'src', 'renderer');
const to = path.join(root, 'dist', 'renderer');

mkdirSync(to, { recursive: true });
for (const name of readdirSync(from)) {
  if (/\.(html|css|svg)$/.test(name)) copyFileSync(path.join(from, name), path.join(to, name));
}
copyFileSync(path.join(root, 'assets', 'icon-small.svg'), path.join(to, 'playapp-icon.svg'));
