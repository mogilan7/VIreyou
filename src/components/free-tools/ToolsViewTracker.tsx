'use client';

import { useEffect } from 'react';
import { trackFreeToolsEvent, type FreeToolsEvent } from '@/lib/free-tools/analytics';
import type { ToolLocale } from '@/lib/free-tools/types';

export default function ToolsViewTracker({ event, locale }: { event: FreeToolsEvent; locale: ToolLocale }) {
  useEffect(() => {
    trackFreeToolsEvent(event, { locale });
  }, [event, locale]);
  return null;
}
