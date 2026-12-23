import { describe, expect, it } from 'vitest';
import { parseHelperLine } from '../../src/shared/helper-protocol';

describe('parseHelperLine', () => {
  it('parses results, errors and events', () => {
    expect(parseHelperLine('{"v":1,"id":1,"ok":true,"result":{}}')).toMatchObject({ ok: true });
    expect(
      parseHelperLine(
        '{"v":1,"id":2,"ok":false,"error":{"code":"blocked_password_field","message":"no"}}',
      ),
    ).toMatchObject({ error: { code: 'blocked_password_field' } });
    expect(parseHelperLine('{"v":1,"event":"escape_pressed"}')).toMatchObject({
      event: 'escape_pressed',
    });
  });

  it.each([
    ['broken JSON', '{"v":1,'],
    ['another protocol version', '{"v":2,"id":1,"ok":true,"result":{}}'],
    ['an unknown error code', '{"v":1,"id":1,"ok":false,"error":{"code":"x","message":""}}'],
    ['an unknown event', '{"v":1,"event":"approved"}'],
  ])('returns null for %s', (_name, line) => {
    expect(parseHelperLine(line)).toBeNull();
  });
});
