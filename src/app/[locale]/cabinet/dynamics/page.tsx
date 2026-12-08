import { redirect } from '@/i18n/routing';
import { getCabinetDynamicsData } from '@/actions/free-tools';
import DynamicsDashboard from '@/components/dashboard/DynamicsDashboard';
import type { ToolLocale } from '@/lib/free-tools/types';

export default async function CabinetDynamicsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale: raw } = await params;
  const locale: ToolLocale = raw === 'en' ? 'en' : 'ru';

  const data = await getCabinetDynamicsData(locale);
  if (!data.userId) {
    redirect({ href: '/login?next=/cabinet/dynamics', locale });
  }

  return <DynamicsDashboard locale={locale} initialGroups={data.groups} />;
}

