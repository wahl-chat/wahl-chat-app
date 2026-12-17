'use client';

import { useInstallState } from '@/components/pwa/pwa-install-provider';
import { type GuideSource, trackGuideOpened } from '@/lib/pwa/analytics';
import { detectCurrentPlatform } from '@/lib/pwa/detect';
import { useState } from 'react';

/** The install guide's open state; opening it is counted by where from. */
export function useInstallGuide() {
  const { canOneTap } = useInstallState();
  const [open, setOpen] = useState(false);
  const openGuide = (source: GuideSource) => {
    trackGuideOpened(detectCurrentPlatform(), canOneTap, source);
    setOpen(true);
  };
  return { open, setOpen, openGuide };
}
