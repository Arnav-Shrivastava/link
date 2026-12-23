import { describe, expect, it } from 'vitest';
import { actionSchema, isPassive, type Action } from '../../src/shared/actions';

const element = { by: 'element', id: 3 };

describe('actionSchema', () => {
  it('accepts element and point targets, including negative coordinates', () => {
    expect(actionSchema.safeParse({ type: 'click', target: element }).success).toBe(true);
    const target = { by: 'point', point: { x: -1200, y: 40 } };
    expect(actionSchema.safeParse({ type: 'click', target }).success).toBe(true);
  });

  it.each([
    ['an unknown action', { type: 'run_command', command: 'dir' }],
    ['an extra field', { type: 'click', target: element, approved: true }],
    ['a missing target', { type: 'click' }],
    [
      'a fractional coordinate',
      { type: 'click', target: { by: 'point', point: { x: 1.5, y: 2 } } },
    ],
    ['an empty hotkey', { type: 'hotkey', keys: [] }],
    ['an endless wait', { type: 'wait', milliseconds: 3_600_000 }],
  ])('rejects %s', (_name, value) => {
    expect(actionSchema.safeParse(value).success).toBe(false);
  });
});

describe('isPassive', () => {
  it('classifies every action type', () => {
    const passive = actionSchema.options
      .map((option) => option.shape.type.value)
      .filter((type) => isPassive({ type } as Action));
    expect(passive).toEqual(['wait', 'point', 'annotate', 'ask', 'done']);
  });
});
