import React from 'react';
import PremiumRouteGate from '@/components/diagnostics/PremiumRouteGate';

export default async function Layout({
    children,
    params,
}: {
    children: React.ReactNode;
    params: Promise<{ locale: string }>;
}) {
    const { locale } = await params;
    return (
        <PremiumRouteGate slug="functional-bio-age" locale={locale}>
            {children}
        </PremiumRouteGate>
    );
}
