import { describe, expect, it } from 'bun:test';
import { type StorageLike, claimOnce, isClaimed } from './browser-storage';

function fakeStorage(): StorageLike {
  const data: Record<string, string> = {};
  return {
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('claimOnce', () => {
  it('is true once per key, then false, as after a reload or in a second tab', () => {
    const storage = fakeStorage();
    expect(claimOnce(storage, 'stimmts:started:a')).toBe(true);
    expect(claimOnce(storage, 'stimmts:started:a')).toBe(false);
    expect(claimOnce(storage, 'stimmts:started:b')).toBe(true);
  });

  it('counts rather than loses an event when storage is missing or blocked', () => {
    expect(claimOnce(null, 'stimmts:started:a')).toBe(true);
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(claimOnce(blocked, 'stimmts:started:a')).toBe(true);
  });
});

describe('isClaimed', () => {
  it('reads what claimOnce wrote, without claiming', () => {
    const storage = fakeStorage();
    expect(isClaimed(storage, 'push:asked:welcome')).toBe(false);
    expect(isClaimed(storage, 'push:asked:welcome')).toBe(false);
    claimOnce(storage, 'push:asked:welcome');
    expect(isClaimed(storage, 'push:asked:welcome')).toBe(true);
  });

  it('cannot tell when storage is missing or blocked', () => {
    expect(isClaimed(null, 'push:asked:welcome')).toBeNull();
    const blocked: StorageLike = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {},
    };
    expect(isClaimed(blocked, 'push:asked:welcome')).toBeNull();
  });
});
