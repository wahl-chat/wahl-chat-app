import { describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { appEnv, appIdentity } from './app-env';
import { buildManifest } from './manifest';

const PUBLIC_DIR = path.join(import.meta.dir, '..', '..', 'public');

describe('appEnv', () => {
  it('is prod only on Vercel production deployments', () => {
    expect(appEnv('production')).toBe('prod');
    expect(appEnv('preview')).toBe('dev');
    expect(appEnv('development')).toBe('dev');
    expect(appEnv(undefined)).toBe('dev');
  });
});

describe('buildManifest', () => {
  for (const env of ['prod', 'dev'] as const) {
    const manifest = buildManifest(appIdentity(env));

    it(`makes ${env} installable in Chromium`, () => {
      expect(manifest.id).toBe('/');
      expect(manifest.start_url).toBe('/');
      expect(manifest.display).toBe('standalone');
      const purposes = (size: string) =>
        manifest.icons
          ?.filter((icon) => icon.sizes === size)
          .map((icon) => icon.purpose)
          .sort();
      expect(purposes('192x192')).toEqual(['any', 'maskable']);
      expect(purposes('512x512')).toEqual(['any', 'maskable']);
      expect(manifest).not.toHaveProperty('prefer_related_applications');
    });

    it(`points ${env} at icons that exist`, () => {
      const { iconDir } = appIdentity(env);
      for (const icon of manifest.icons ?? []) {
        expect(icon.src.startsWith(`${iconDir}/`)).toBe(true);
        expect(existsSync(path.join(PUBLIC_DIR, icon.src))).toBe(true);
      }
      expect(
        existsSync(path.join(PUBLIC_DIR, iconDir, 'apple-touch-icon.png')),
      ).toBe(true);
    });
  }

  it('names the dev app so it cannot pass for the real one', () => {
    const prod = buildManifest(appIdentity('prod'));
    const dev = buildManifest(appIdentity('dev'));
    expect(prod.name).toBe('wahl.chat');
    expect(dev.name).not.toBe(prod.name);
    expect(dev.short_name?.startsWith('DEV')).toBe(true);
  });
});
