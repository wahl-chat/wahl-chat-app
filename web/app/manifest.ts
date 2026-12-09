import { appIdentity } from '@/lib/pwa/app-env';
import { buildManifest } from '@/lib/pwa/manifest';
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return buildManifest(appIdentity());
}
