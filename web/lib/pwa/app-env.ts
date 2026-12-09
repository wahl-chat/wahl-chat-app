// dev.wahl.chat (a preview deployment) and local dev install as their own app,
// named and badged so a tester's home screen never mixes them up with the real
// one. VERCEL_ENV is the signal seo.ts uses for indexing. It is read at build
// time on the server only: client code gets no VERCEL_ENV.

export type AppEnv = 'prod' | 'dev';

export type AppIdentity = {
  name: string;
  /** Home screens cut long names at about 12 characters, so DEV comes first. */
  shortName: string;
  /** Icons rendered by scripts/generate-pwa-icons.mjs. */
  iconDir: string;
};

export function appEnv(vercelEnv = process.env.VERCEL_ENV): AppEnv {
  return vercelEnv === 'production' ? 'prod' : 'dev';
}

export function appIdentity(env: AppEnv = appEnv()): AppIdentity {
  return env === 'prod'
    ? { name: 'wahl.chat', shortName: 'wahl.chat', iconDir: '/pwa/prod' }
    : {
        name: 'wahl.chat (Dev)',
        shortName: 'DEV wahl.chat',
        iconDir: '/pwa/dev',
      };
}
