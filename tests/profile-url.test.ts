import { describe, expect, it } from 'vitest';
import { normalizeProfileUrl } from '../lib/profile-url';

describe('normalizeProfileUrl', () => {
  const canonical = 'https://www.linkedin.com/in/jane-doe';

  it.each([
    'https://www.linkedin.com/in/jane-doe',
    'https://www.linkedin.com/in/jane-doe/',
    'https://www.linkedin.com/in/Jane-Doe?utm_source=share#about',
    'https://www.linkedin.com/in/jane-doe/details/experience/',
    'http://linkedin.com/in/jane-doe',
    'https://uk.linkedin.com/in/jane-doe',
    '  https://www.linkedin.com/in/jane-doe  ',
  ])('folds %s into one form', (raw) => {
    expect(normalizeProfileUrl(raw)).toBe(canonical);
  });

  it('decodes non-ASCII names', () => {
    expect(normalizeProfileUrl('https://www.linkedin.com/in/%E5%BC%A0%E4%BC%9F')).toBe(
      'https://www.linkedin.com/in/张伟',
    );
  });

  it.each([
    'https://www.linkedin.com/feed/',
    'https://www.linkedin.com/in/',
    'https://www.linkedin.com/company/acme',
    'https://notlinkedin.com/in/jane-doe',
    'https://linkedin.com.example.com/in/jane-doe',
    'chrome://extensions',
    'https://www.linkedin.com/in/%E0%A4%A',
    '',
  ])('rejects %s', (raw) => {
    expect(normalizeProfileUrl(raw)).toBeNull();
  });
});
