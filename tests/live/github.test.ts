// Reads the real GitHub, without a token. Run by hand: npm run test:live
import { expect, it } from 'vitest';
import { GitHub } from '../../src/main/integrations/github';
import { Secrets } from '../../src/main/integrations/secrets';

const encryption = {
  isAvailable: () => true,
  encrypt: () => Promise.reject(new Error('not used')),
  decrypt: () => Promise.reject(new Error('not used')),
};
const signal = new AbortController().signal;

it('lists and reads public issues and pull requests', async () => {
  const github = new GitHub(new Secrets('unused', encryption), 'https://api.github.com');
  const [list, read] = github.tools();
  const pulls = await list?.bind({ repo: 'electron/electron', kind: 'pulls' })?.run(signal);
  const number = Number(/^#(\d+) /.exec(pulls?.text ?? '')?.[1]);
  expect(number).toBeGreaterThan(0);
  const pull = await read?.bind({ repo: 'electron/electron', number })?.run(signal);
  expect(pull?.text).toMatch(/\d+ files, \+\d+ -\d+/);
  const issues = await list?.bind({ repo: 'electron/electron', kind: 'issues' })?.run(signal);
  expect(issues?.text).toMatch(/^#\d+ /);
});
