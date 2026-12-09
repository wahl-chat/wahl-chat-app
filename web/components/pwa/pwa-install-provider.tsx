'use client';

import {
  type InstallState,
  getServerSnapshot,
  getSnapshot,
  startInstallTracking,
  subscribe,
} from '@/lib/pwa/install-store';
import { useEffect, useSyncExternalStore } from 'react';

/**
 * Mounted once in the root layout, so beforeinstallprompt is caught on any
 * page, not only where the install button is.
 */
export default function PwaInstallProvider() {
  useEffect(() => startInstallTracking(), []);
  return null;
}

export function useInstallState(): InstallState {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
