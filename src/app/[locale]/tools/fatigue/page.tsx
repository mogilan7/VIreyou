import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { isToolFssPreviewAllowed } from '@/lib/tools/fss/access';
import { getActiveToolFssDefinition } from '@/lib/tools/fss/registry';
import FatigueAssessmentTool from '@/components/tools/FatigueAssessmentTool';
import type { ToolFssLocale } from '@/lib/tools/fss/types';

export const metadata: Metadata = {
  title: 'Fatigue Assessment Tool (Synthetic Preview) | VIReYou',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ToolFssFatiguePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  if (!isToolFssPreviewAllowed()) {
    notFound();
  }

  const { locale: rawLocale } = await params;
  const locale: ToolFssLocale = rawLocale === 'en' ? 'en' : 'ru';
  const definition = getActiveToolFssDefinition();

  return <FatigueAssessmentTool locale={locale} definition={definition} />;
}

