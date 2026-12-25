import { access, mkdir, rename, unlink, writeFile } from 'node:fs/promises';

const directory = new URL('./.camera-model/', import.meta.url);
const models = [
  ['hand_landmarker', 'hand_landmarker'],
  ['pose_landmarker', 'pose_landmarker_lite'],
];

await mkdir(directory, { recursive: true });
await Promise.all(models.map(async ([family, name]) => {
  const model = new URL(`${name}.task`, directory);
  try {
    await access(model);
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }

  const source = `https://storage.googleapis.com/mediapipe-models/${family}/${name}/float16/1/${name}.task`;
  const response = await fetch(source, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${name} download failed (HTTP ${response.status}).`);

  const partial = new URL(`${name}-${process.pid}.tmp`, directory);
  try {
    await writeFile(partial, Buffer.from(await response.arrayBuffer()));
    await rename(partial, model);
  } finally {
    await unlink(partial).catch(() => {});
  }
}));
console.log('Hand and pose tracking models are ready.');
