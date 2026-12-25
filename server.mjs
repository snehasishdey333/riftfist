import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const port = Number(process.env.RIFTFIST_PORT ?? 4173);
const types = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  mjs: 'text/javascript; charset=utf-8',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
  task: 'application/octet-stream',
};

const runtime = {
  '/runtime/vision_bundle.mjs': 'node_modules/@mediapipe/tasks-vision/vision_bundle.mjs',
  '/runtime/vision_wasm_internal.js': 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js',
  '/runtime/vision_wasm_internal.wasm': 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm',
  '/runtime/vision_wasm_nosimd_internal.js': 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.js',
  '/runtime/vision_wasm_nosimd_internal.wasm': 'node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_nosimd_internal.wasm',
  '/runtime/hand_landmarker.task': '.camera-model/hand_landmarker.task',
  '/runtime/pose_landmarker_lite.task': '.camera-model/pose_landmarker_lite.task',
};

createServer(async (request, response) => {
  const [pathname] = request.url.split('?');
  const path = pathname === '/' ? '/index.html' : pathname;
  const allowed = /^\/(?:index\.html|styles\.css|(?:assets|src|dist)\/[\w-]+\.(?:js|png|jpg|webp|woff2))$/;

  if (!['GET', 'HEAD'].includes(request.method) || !(allowed.test(path) || Object.hasOwn(runtime, path))) {
    response.writeHead(404).end();
    return;
  }

  const asset = new URL(runtime[path] ?? path.slice(1), root);
  try {
    const file = await stat(asset);
    response.writeHead(200, {
      'Content-Type': types[path.split('.').at(-1)],
      'Content-Length': file.size,
      'Permissions-Policy': 'camera=(self), microphone=()',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(asset).on('error', () => response.destroy()).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
}).listen(port, '127.0.0.1', () => {
  console.log(`Riftfist is ready at http://127.0.0.1:${port}`);
});
