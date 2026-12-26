// Downloads MediaPipe's hand landmark model into public/models/ and checks
// its SHA-256, so every build ships exactly the model the tests ran against.
// Skips the download when the file is already there and matches.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const URL_ =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const SHA256 = 'fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1';
const target = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'models', 'hand_landmarker.task');

const sha = (buf) => createHash('sha256').update(buf).digest('hex');

if (existsSync(target) && sha(readFileSync(target)) === SHA256) {
  console.log('hand_landmarker.task is present and verified.');
  process.exit(0);
}

console.log(`Downloading ${URL_} …`);
const res = await fetch(URL_);
if (!res.ok) {
  console.error(`Download failed: HTTP ${res.status}`);
  process.exit(1);
}
const buf = Buffer.from(await res.arrayBuffer());
if (sha(buf) !== SHA256) {
  console.error('Checksum mismatch: the model at that address has changed. Not saving it.');
  process.exit(1);
}
mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, buf);
console.log(`Saved ${(buf.length / 1e6).toFixed(1)} MB to public/models/hand_landmarker.task`);
