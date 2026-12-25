import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { runtime } from './runtime.mjs';

// Only ship files used by the browser, including both MediaPipe WASM builds.
for (const dir of ['dist', 'assets', 'runtime']) {
  await mkdir('site/' + dir, { recursive: true });
}
for (const file of ['index.html', 'styles.css', 'dist/game.js']) {
  await copyFile(file, 'site/' + file);
}
for (const file of await readdir('assets', { withFileTypes: true })) {
  if (file.isFile() && /\.(png|jpg|webp|woff2)$/.test(file.name)) {
    await copyFile('assets/' + file.name, 'site/assets/' + file.name);
  }
}
for (const [path, source] of Object.entries(runtime)) {
  await copyFile(source, 'site' + path);
}
const notices = ['MediaPipe Tasks Vision and tracking models\n' + await readFile('Apache-2.0.txt', 'utf8')];
for (const name of ['react', 'react-dom', 'scheduler']) {
  notices.push(name + '\n' + await readFile('node_modules/' + name + '/LICENSE', 'utf8'));
}
await writeFile('site/THIRD-PARTY-NOTICES.txt', notices.join('\n\n'));
await writeFile('site/.nojekyll', '');
