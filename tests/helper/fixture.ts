import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { createInterface } from 'node:readline';

const POWERSHELL = ['-NoProfile', '-ExecutionPolicy', 'Bypass'];

/** The test window, with everything it has reported. */
export class Fixture {
  readonly lines: string[] = [];
  private constructor(private readonly child: ChildProcess) {}

  static async open(): Promise<Fixture> {
    const child = spawn('powershell.exe', [...POWERSHELL, '-File', 'tests/fixture/window.ps1'], {
      stdio: ['ignore', 'pipe', 'inherit'],
      windowsHide: true,
    });
    const fixture = new Fixture(child);
    createInterface({ input: child.stdout }).on('line', (line) => fixture.lines.push(line));
    await fixture.expect('ready', 20_000);
    return fixture;
  }

  get processId(): number {
    return this.child.pid ?? 0;
  }

  async expect(line: string, timeoutMs = 4000): Promise<void> {
    const until = Date.now() + timeoutMs;
    while (!this.lines.includes(line)) {
      if (Date.now() > until) throw new Error(`Missing "${line}" in ${this.lines.join(' | ')}`);
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }

  close(): void {
    this.child.kill();
  }
}

/** Input from another process, which the helper must treat as the user's own. */
export function userInput(args: string): void {
  execFileSync('powershell.exe', [...POWERSHELL, '-Command', `& tests/e2e/keys.ps1 ${args}`]);
}
