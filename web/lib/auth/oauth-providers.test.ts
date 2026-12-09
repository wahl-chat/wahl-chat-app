import { describe, expect, it } from 'bun:test';
import { createProvider, providerName } from './oauth-providers';

describe('createProvider', () => {
  it('builds the Firebase provider for each id', () => {
    expect(createProvider('google').providerId).toBe('google.com');
    expect(createProvider('github').providerId).toBe('github.com');
    expect(createProvider('apple').providerId).toBe('apple.com');
  });

  it('asks Apple for the email and name', () => {
    const apple = createProvider('apple') as unknown as {
      getScopes(): string[];
    };
    expect(apple.getScopes()).toEqual(['email', 'name']);
  });
});

describe('providerName', () => {
  it('names the providers we offer as they write themselves', () => {
    expect(providerName('google.com')).toBe('Google');
    expect(providerName('github.com')).toBe('GitHub');
    expect(providerName('apple.com')).toBe('Apple');
  });

  it('shows an unknown provider id as it is', () => {
    expect(providerName('microsoft.com')).toBe('microsoft.com');
  });
});
