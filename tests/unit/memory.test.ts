import { describe, expect, it } from 'vitest';
import { createMemory, memorySchema } from '../../src/main/memory/memory';
import { findSensitive } from '../../src/main/memory/sensitive';
import { memoryStore, setupAssistant } from './assistant-fakes';

function setup() {
  const files: string[] = [];
  const memory = createMemory(
    memoryStore().collection('memories', memorySchema),
    () => undefined,
    (_name, content) => {
      files.push(content);
      return Promise.resolve();
    },
  );
  return { ...memory, files };
}

describe('what Link refuses to remember', () => {
  it.each([
    'my password is hunter2',
    'my pass\u200bword is hunter2',
    'the wifi passcode is blue',
    'my PIN is 4821',
    'card 4111 1111 1111 1111',
    'my account number ends in 20',
    'my salary is 50k',
    'I have diabetes',
    'I take insulin at 8',
    'passport X1234567',
    'aadhaar 1234 5678 9012',
    'api key abc',
    ['ghp', 'abcdefghijklmnop'].join('_'),
    'token aB3dE5fG7hJ9kL1mN3pQ5rS7',
  ])('%s', (text) => {
    expect(findSensitive(text)).not.toBeNull();
    const { store } = setup();
    expect(() => store.save({ id: null, kind: 'preference', text })).toThrow(/does not remember/);
    expect(store.list()).toEqual([]);
  });

  it.each([
    'I like short replies',
    'my manager is Priya',
    'project Atlas ships on 12 March',
    'I stand up at 9:30 every weekday',
  ])('but accepts: %s', (text) => {
    expect(findSensitive(text)).toBeNull();
  });
});

describe('memory', () => {
  it('can be edited, exported and deleted', async () => {
    const { store, handlers, files } = setup();
    const { id } = store.save({ id: null, kind: 'person', text: 'Sam is my editor' });
    store.save({ id, kind: 'person', text: 'Sam Lee is my editor' });
    expect(store.lines()).toEqual(['person: Sam Lee is my editor']);
    expect(await handlers['memory:save']({ id, kind: 'person', text: 'pin 1234' })).toMatchObject({
      ok: false,
    });
    await handlers['memory:export']();
    expect(files[0]).toContain('Sam Lee');
    handlers['memory:clear']();
    expect(store.list()).toEqual([]);
  });

  it('reaches the model as background, and is saved only with a click', async () => {
    const { store, tools } = setup();
    const { controller, bodies, reach, decide } = setupAssistant({
      tools,
      memories: ['preference: short replies'],
      moves: [
        { call: 'memory_save', input: { kind: 'preference', text: 'Tea, not coffee' } },
        { say: 'Noted.' },
      ],
    });
    controller.submit('please keep in mind that tea beats coffee', false);
    await reach('approval');
    expect(store.list()).toEqual([]);
    decide('approve');
    await reach('done');
    expect(store.lines()).toEqual(['preference: Tea, not coffee']);
    expect(bodies[0]?.['instructions']).toContain('short replies');
  });
});
