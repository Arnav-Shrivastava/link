import { execFile, spawn } from 'node:child_process';

export interface CommandResult {
  code: number | null;
  /** The last part of what it printed. */
  output: string;
}

const KEEP = 30_000;
const windows = process.platform === 'win32';

/**
 * Runs an approved command in a folder. The caller has checked that it holds only plain words, so
 * the Windows shell has nothing to interpret. The shell is needed there to find npm.cmd.
 */
export function runCommand(
  words: readonly string[],
  folder: string,
  signal: AbortSignal,
  timeoutMs: number,
): Promise<CommandResult> {
  const [program = '', ...rest] = words;
  return new Promise((resolve, reject) => {
    signal.throwIfAborted();
    const child = windows
      ? spawn('cmd.exe', ['/d', '/s', '/c', words.join(' ')], {
          cwd: folder,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          // Without this, Windows would run a file called npm.cmd from inside the project.
          env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1', NO_COLOR: '1', CI: '1' },
        })
      : spawn(program, rest, {
          cwd: folder,
          detached: true,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: { ...process.env, NO_COLOR: '1', CI: '1' },
        });
    let output = '';
    let late = false;
    const add = (data: Buffer) => {
      output = (output + data.toString('utf8')).slice(-KEEP);
    };
    child.stdout.on('data', add);
    child.stderr.on('data', add);

    /** Ends the command and everything that it started. */
    const stop = () => {
      if (child.pid === undefined) return;
      if (windows) execFile('taskkill', ['/pid', String(child.pid), '/t', '/f'], () => undefined);
      else {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          // It has already ended.
        }
      }
    };
    const timer = setTimeout(() => {
      late = true;
      stop();
    }, timeoutMs);
    signal.addEventListener('abort', stop, { once: true });
    const clean = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    };
    child.on('error', () => {
      clean();
      reject(new Error('That command could not start. Check that the program is installed.'));
    });
    child.on('close', (code) => {
      clean();
      if (signal.aborted) reject(signal.reason as Error);
      else if (late) reject(new Error('The command took too long, so Link stopped it.'));
      else resolve({ code, output });
    });
  });
}
