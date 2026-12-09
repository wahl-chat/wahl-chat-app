import { describe, expect, it } from 'bun:test';
import { serializeJsonLd } from './json-ld';

describe('serializeJsonLd', () => {
  it('cannot close the script it sits in', () => {
    const text = serializeJsonLd({ headline: 'a</script><script>alert(1)' });
    expect(text).not.toContain('</script>');
    expect(text).not.toContain('<');
  });

  it('parses back to the same data', () => {
    const data = { headline: 'Rente <> Grundsicherung', n: 1 };
    expect(JSON.parse(serializeJsonLd(data))).toEqual(data);
  });
});
