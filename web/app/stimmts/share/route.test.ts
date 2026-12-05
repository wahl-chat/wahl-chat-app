import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  spyOn,
  test,
} from 'bun:test';
import type { StimmtsContent } from '@/lib/stimmts/content';
import { FIXTURE_PUZZLES } from '@/lib/stimmts/fixtures';

// No test reaches the network: each font loads, or fails, as the test says.
const failing = new Set<string>();
const requested: string[] = [];
mock.module('@/lib/og/google-font', () => ({
  loadGoogleFont: (spec: string) => {
    const family = spec.split(':')[0];
    requested.push(family);
    return failing.has(family)
      ? Promise.reject(new Error('offline'))
      : Promise.resolve(new ArrayBuffer(8));
  },
}));

// The puzzles come from Firestore; the fixtures stand in, or nothing at all.
let content: StimmtsContent | null = {
  puzzles: FIXTURE_PUZZLES,
  puzzleIds: FIXTURE_PUZZLES.map((puzzle) => puzzle.id),
};
mock.module('@/lib/firebase/firebase-server', () => ({
  getStimmtsContent: async () => content,
}));

type Route = typeof import('./route');

// The route keeps what it loaded for the life of the instance, so each test
// imports a fresh copy.
let copy = 0;
async function freshRoute(): Promise<Route> {
  copy += 1;
  return import(`./route?copy=${copy}`);
}

const BASE =
  'http://localhost:3000/stimmts/share?f=square&n=1&s=3&d=2026-11-15';
const request = (route: Route, query = '') =>
  route.GET(new Request(`${BASE}${query}`));

// A failed font load is logged on purpose; these tests provoke it and keep the
// output clean.
beforeEach(() => {
  spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  failing.clear();
  requested.length = 0;
  mock.restore();
});

describe('share image route: style parameter', () => {
  test('an unknown style redirects to the canonical URL without it', async () => {
    const response = await request(await freshRoute(), '&t=GOLD');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(BASE);
  });

  test('with several styles the first counts', async () => {
    const response = await request(await freshRoute(), '&t=nacht&t=gold');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`${BASE}&t=nacht`);
  });

  test('a valid style draws a PNG', async () => {
    const response = await request(await freshRoute(), '&t=nacht');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
  });
});

describe('share image route: language parameter', () => {
  test('English draws a PNG at its own canonical URL', async () => {
    const response = await request(await freshRoute(), '&l=en');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
  });

  test('German spelled out redirects to the URL without it', async () => {
    const response = await request(await freshRoute(), '&l=de');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(BASE);
  });

  test('an unknown language redirects to German, which does not redirect', async () => {
    const route = await freshRoute();
    const response = await request(route, '&l=fr');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(BASE);
    const followed = await route.GET(new Request(BASE));
    expect(followed.status).toBe(200);
  });

  test('the language sits after the style in the canonical spelling', async () => {
    const response = await request(await freshRoute(), '&l=en&t=nacht');
    expect(response.status).toBe(308);
    expect(response.headers.get('location')).toBe(`${BASE}&t=nacht&l=en`);
  });
});

describe('share image route: fonts', () => {
  test('without the base fonts the image is not cached', async () => {
    failing.add('Arimo');
    const response = await request(await freshRoute());
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  test('only a Papier image loads the serif font', async () => {
    const route = await freshRoute();
    await request(route, '&t=nacht');
    expect(requested).not.toContain('Tinos');
    await request(route);
    expect(requested).not.toContain('Tinos');
    await request(route, '&t=papier');
    expect(requested).toContain('Tinos');
  });

  test('a Papier image without its serif font is not cached', async () => {
    failing.add('Tinos');
    const response = await request(await freshRoute(), '&t=papier');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('image/png');
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  test('a failed serif font does not affect the other styles', async () => {
    failing.add('Tinos');
    const response = await request(await freshRoute(), '&t=nacht');
    expect(response.headers.get('cache-control')).not.toBe('no-store');
  });
});

describe('share image route: puzzles', () => {
  test('without the puzzles it answers 503 and nothing is cached', async () => {
    const stored = content;
    content = null;
    try {
      const response = await request(await freshRoute());
      expect(response.status).toBe(503);
      expect(response.headers.get('Cache-Control')).toBe('no-store');
    } finally {
      content = stored;
    }
  });
});
