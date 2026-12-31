// src/mod을 mod/로 복사하고 내용으로 버전을 정해 dist/unlock-mementos-<버전>.zip을 만든다. 사용법: node tools/build.mjs [--install]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const MOD_ID = 'unlock-mementos';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'src/mod');
const files = fs.readdirSync(source, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile())
  .map((f) => path.relative(source, path.join(f.parentPath, f.name)).replaceAll('\\', '/'))
  .sort();
const read = (file) => fs.readFileSync(path.join(source, file), 'utf8').replaceAll('\r\n', '\n');

// 멀티플레이는 모드 ID와 버전으로 같은 모드인지 본다. 내용이 다르면 버전도 달라지게 한다.
const hash = createHash('sha256');
for (const file of files) hash.update(`${file}\0${read(file)}\0`);
const version = parseInt(hash.digest('hex').slice(0, 6), 16) + 1;

const modFolder = path.join(root, 'mod');
fs.rmSync(modFolder, { recursive: true, force: true });
for (const file of files) {
  const target = path.join(modFolder, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, read(file).replace('@VERSION@', String(version)));
}
console.log(`만듦: ${modFolder} (버전 ${version})`);

const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'um-zip-'));
fs.cpSync(modFolder, path.join(staging, MOD_ID), { recursive: true });
const zip = path.join(root, 'dist', `${MOD_ID}-${version}.zip`);
fs.mkdirSync(path.dirname(zip), { recursive: true });
execFileSync(path.join(process.env.SystemRoot, 'System32/tar.exe'), ['-a', '-cf', zip, '-C', staging, MOD_ID]);
fs.rmSync(staging, { recursive: true });
console.log(`만듦: ${zip}`);

if (process.argv.includes('--install')) {
  const target = path.join(process.env.LOCALAPPDATA, "Firaxis Games/Sid Meier's Civilization VII/Mods", MOD_ID);
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(modFolder, target, { recursive: true });
  console.log(`설치함: ${target}`);
}
