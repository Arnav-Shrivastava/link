// Builds the native helper for this computer into native/dist. Run: npm run build:helper
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const run = (command, args) => execFileSync(command, args, { stdio: 'inherit' });

mkdirSync('native/dist', { recursive: true });
if (process.platform === 'win32') {
  run('dotnet', [
    ...['publish', 'native/windows', '-c', 'Release', '-o', 'native/dist'],
    ...['--nologo', '-v', 'quiet'],
  ]);
} else if (process.platform === 'darwin') {
  const args = ['--package-path', 'native/macos', '-c', 'release', '--arch', 'arm64'];
  const all = ['build', ...args, '--arch', 'x86_64'];
  run('swift', all);
  const folder = execFileSync('swift', [...all, '--show-bin-path'], { encoding: 'utf8' }).trim();
  copyFileSync(join(folder, 'link-helper'), 'native/dist/link-helper');
} else {
  throw new Error('Link runs on Windows and macOS only.');
}
