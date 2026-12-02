import React from 'react';
import { Lock, Crown, ArrowLeft, LogIn } from 'lucide-react';
import { Link } from '@/i18n/routing';
import PublicNavbar from '@/components/layout/PublicNavbar';
import PublicFooter from '@/components/layout/PublicFooter';
import { getServerSubscriptionAccess } from '@/lib/auth/subscription';

interface PremiumRouteGateProps {
    slug: string;
    locale: string;
    children: React.ReactNode;
}

export default async function PremiumRouteGate({
    slug,
    locale,
    children,
}: PremiumRouteGateProps) {
    const access = await getServerSubscriptionAccess(slug);

    if (access.hasTestAccess) {
        return <>{children}</>;
    }

    const isRu = locale === 'ru';
    const isExpired = access.tier === 'expired';
    const isGuest = !access.authenticated;

    const title = isRu
        ? (isExpired ? 'Подписка истекла' : 'Инструмент доступен по подписке')
        : (isExpired ? 'Subscription Expired' : 'Subscribers-Only Diagnostic');

    const subtitle = isRu
        ? (isExpired
            ? 'Срок действия вашей подписки завершился. Продлите тариф, чтобы снова открыть все 13 инструментов премиум-диагностики и сохранение в медицинский архив.'
            : isGuest
                ? 'Этот диагностический тест входит в премиум-пакет VIReYou (13 клинических шкал). Войдите в аккаунт с активной подпиской или выберите тариф.'
                : 'Этот диагностический тест входит в премиум-пакет VIReYou (13 клинических шкал). Оформите подписку, чтобы получить полный доступ.')
        : (isExpired
            ? 'Your subscription has expired. Renew your plan to regain access to all 13 premium diagnostic instruments and medical archive storage.'
            : isGuest
                ? 'This diagnostic assessment is part of the VIReYou Premium Suite (13 clinical instruments). Sign in with an active subscription or choose a plan.'
                : 'This diagnostic assessment is part of the VIReYou Premium Suite (13 clinical instruments). Upgrade your plan to unlock full access.');

    return (
        <div className="bg-brand-bg min-h-screen flex flex-col">
            <PublicNavbar />
            <main className="flex-grow flex items-center justify-center px-4 pt-32 pb-20">
                <div className="w-full max-w-xl bg-white rounded-3xl border border-orange-200/80 shadow-xl p-8 md:p-10 text-center">
                    <div className="w-16 h-16 rounded-2xl bg-orange-50 border border-orange-200 flex items-center justify-center mx-auto mb-6">
                        {isExpired ? (
                            <Crown className="w-8 h-8 text-orange-500" />
                        ) : (
                            <Lock className="w-8 h-8 text-orange-500" />
                        )}
                    </div>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-50 text-orange-600 text-[10px] font-bold uppercase tracking-widest mb-4">
                        {isRu ? 'Премиум-диагностика VIReYou' : 'VIReYou Premium Suite'}
                    </div>

                    <h1 className="font-serif text-2xl md:text-3xl font-bold text-brand-text mb-4">
                        {title}
                    </h1>

                    <p className="text-sm text-brand-gray leading-relaxed mb-8">
                        {subtitle}
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                        <Link
                            href="/pricing"
                            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full bg-brand-leaf hover:bg-brand-leaf-light text-white text-sm font-bold transition-colors shadow-md"
                        >
                            <Crown size={16} />
                            {isRu
                                ? (isExpired ? 'Продлить подписку' : 'Посмотреть тарифы')
                                : (isExpired ? 'Renew Subscription' : 'View Plans')}
                        </Link>

                        {isGuest && (
                            <Link
                                href="/login"
                                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-full border border-brand-sage text-brand-text hover:border-brand-leaf hover:text-brand-leaf text-sm font-bold transition-colors"
                            >
                                <LogIn size={16} />
                                {isRu ? 'Войти в аккаунт' : 'Sign In'}
                            </Link>
                        )}
                    </div>

                    <div className="mt-8 pt-6 border-t border-brand-sage/20">
                        <Link
                            href="/diagnostics"
                            className="inline-flex items-center gap-2 text-xs font-bold text-brand-gray hover:text-brand-leaf transition-colors"
                        >
                            <ArrowLeft size={14} />
                            {isRu ? 'Вернуться к бесплатным калькуляторам' : 'Back to Free Calculators'}
                        </Link>
                    </div>
                </div>
            </main>
            <PublicFooter />
        </div>
    );
}
