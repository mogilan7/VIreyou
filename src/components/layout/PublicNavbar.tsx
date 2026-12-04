"use client";
import { Link, usePathname } from "@/i18n/routing";
import { User, Menu, X, MessageSquare } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { useState, useEffect } from "react";
import AssistantModal from "@/components/diagnostic/AssistantModal";
import { trackEvent } from "@/lib/analytics";

interface NavLinksProps {
    mobile?: boolean;
    isCabinet: boolean;
    isSpecialist: boolean;
    t: (key: string) => string;
    tDashboard: (key: string) => string;
    setIsMenuOpen: (open: boolean) => void;
}

const NavLinks = ({ mobile = false, isCabinet, isSpecialist, t, tDashboard, setIsMenuOpen }: NavLinksProps) => {
    if (isCabinet || isSpecialist) {
        const clientLinks = [
            { name: tDashboard('cDash'), href: "/cabinet" },
            { name: tDashboard('cRes'), href: "/cabinet/results" },
            { name: tDashboard('cArch'), href: "/cabinet/archive" },
            { name: tDashboard('cAssgn'), href: "/cabinet/lifestyle" },
            { name: tDashboard('cWallet'), href: "/cabinet/wallet" },
            { name: tDashboard('cSquads'), href: "/cabinet/squads" },
            { name: tDashboard('cProf'), href: "/cabinet/profile" },
        ];

        const specialistLinks = [
            { name: tDashboard('sDash'), href: "/specialist" },
            { name: tDashboard('sClient'), href: "/specialist/clients" },
        ];

        const links = isSpecialist ? specialistLinks : clientLinks;

        return (
            <>
                {links.map((link) => (
                    <Link
                        key={link.href}
                        href={link.href as "/cabinet" | "/specialist"}
                        onClick={() => setIsMenuOpen(false)}
                        className={`hover:text-brand-leaf transition-all duration-200 ${mobile ? 'text-2xl font-serif py-4 w-full text-center text-brand-forest active:scale-95 active:opacity-70' : 'hover:text-brand-forest'}`}
                    >
                        {link.name}
                    </Link>
                ))}
                <Link
                    href="/"
                    onClick={() => setIsMenuOpen(false)}
                    className={`hover:text-brand-leaf transition-all duration-200 font-bold ${mobile ? 'text-2xl font-serif py-4 w-full text-center text-brand-leaf active:scale-95 active:opacity-70' : 'text-brand-leaf'}`}
                >
                    {t('home')}
                </Link>
            </>
        );
    }

    return (
        <>
            <Link
                href="/#philosophy"
                onClick={() => setIsMenuOpen(false)}
                className={`hover:text-brand-leaf transition-all duration-200 ${mobile ? 'text-3xl font-serif py-4 w-full text-center text-brand-forest tracking-wide active:scale-95 active:opacity-70' : 'hover:text-brand-forest'}`}
            >
                {t('philosophy')}
            </Link>
            <Link
                href="/diagnostics"
                onClick={() => setIsMenuOpen(false)}
                className={`hover:text-brand-leaf transition-all duration-200 ${mobile ? 'text-3xl font-serif py-4 w-full text-center text-brand-forest tracking-wide active:scale-95 active:opacity-70' : 'hover:text-brand-forest'}`}
            >
                {t('diagnostics')}
            </Link>
            <Link
                href="/pricing"
                onClick={() => setIsMenuOpen(false)}
                className={`hover:text-brand-leaf transition-all duration-200 ${mobile ? 'text-3xl font-serif py-4 w-full text-center text-brand-forest tracking-wide active:scale-95 active:opacity-70' : 'hover:text-brand-forest'}`}
            >
                {t('pricing')}
            </Link>
        </>
    );
};

interface LangSwitcherProps {
    mobile?: boolean;
    pathname: string;
    toggleLocale: string;
    locale: string;
    setIsMenuOpen: (open: boolean) => void;
}

const LangSwitcher = ({ mobile = false, pathname, toggleLocale, locale, setIsMenuOpen }: LangSwitcherProps) => (
    <Link
        href={pathname}
        locale={toggleLocale}
        aria-label={locale === 'en' ? 'Switch language to Russian' : 'Переключить язык на английский'}
        onClick={() => setIsMenuOpen(false)}
        className={`text-brand-gray/70 hover:text-brand-leaf font-bold inline-flex items-center justify-center ${mobile ? 'text-xs min-h-[44px] min-w-[44px] px-2 text-brand-forest/80' : 'text-[10px] tracking-widest min-h-[36px] min-w-[36px] px-2 hover:text-brand-forest'}`}
    >
        {locale === 'en' ? 'RU' : 'EN'}
    </Link>
);

export default function PublicNavbar() {
    const t = useTranslations('Nav');
    const locale = useLocale();
    const pathname = usePathname();
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const [isAssistantOpen, setIsAssistantOpen] = useState(false);

    const openNavbarAssistant = (entryPoint: string) => {
        setIsMenuOpen(false);
        trackEvent("assistant_entry_click", { channel: "portal", entry_point: entryPoint });
        setIsAssistantOpen(true);
    };

    const toggleLocale = locale === 'en' ? 'ru' : 'en';

    // Prevent scrolling when menu is open
    useEffect(() => {
        if (isMenuOpen) {
            document.body.style.overflow = 'hidden';
        } else {
            document.body.style.overflow = 'unset';
        }
        return () => { document.body.style.overflow = 'unset'; };
    }, [isMenuOpen]);

    const isCabinet = pathname.includes('/cabinet');
    const isSpecialist = pathname.includes('/specialist');
    const tDashboard = useTranslations('Dashboard.Sidebar');

    return (
        <>
            <nav className={`fixed top-0 w-full z-[150] py-2 px-4 sm:px-6 lg:px-12 flex items-center justify-between bg-brand-bg/60 backdrop-blur-[10px] border-b border-brand-sage/20 transition-all duration-300 ${(isCabinet || isSpecialist) ? 'lg:hidden' : ''}`}>
                {/* Brand Logo */}
                <div className="flex items-center shrink-0">
                    <Link href="/" onClick={() => setIsMenuOpen(false)} aria-label="VIReYou Home">
                        <div className="relative h-14 w-32 sm:h-16 sm:w-36 lg:h-20 lg:w-40">
                            <img
                                src="/logo.png"
                                alt="VIReYou Logo"
                                className="h-full w-full object-contain mix-blend-multiply brightness-[1.05] contrast-[1.05]"
                            />
                        </div>
                    </Link>
                </div>

                {/* Desktop Navigation (lg:1024px+ prevents tablet 768px overflow — UX-002.5) */}
                <div className="hidden lg:flex items-center gap-6 xl:gap-8 text-xs tracking-widest font-semibold text-brand-gray-dark uppercase">
                    {!(isCabinet || isSpecialist) && (
                        <NavLinks
                            isCabinet={isCabinet}
                            isSpecialist={isSpecialist}
                            t={t}
                            tDashboard={tDashboard}
                            setIsMenuOpen={setIsMenuOpen}
                        />
                    )}
                    {!(isCabinet || isSpecialist) && (
                        <button
                            type="button"
                            onClick={() => openNavbarAssistant("navbar_desktop")}
                            className="inline-flex items-center gap-1.5 hover:text-brand-forest transition-colors whitespace-nowrap cursor-pointer"
                        >
                            <MessageSquare size={14} className="text-brand-leaf" />
                            <span>{locale === 'ru' ? 'ИИ-ассистент' : 'AI Assistant'}</span>
                        </button>
                    )}
                    {!(isCabinet || isSpecialist) && (
                        <Link
                            href="/#contact"
                            className="bg-brand-leaf hover:bg-brand-leaf-light text-white px-5 py-2.5 rounded-full transition-colors flex items-center ml-1 whitespace-nowrap"
                        >
                            {t('consultation')}
                        </Link>
                    )}
                    <div className="flex items-center gap-2">
                        <LangSwitcher
                            pathname={pathname}
                            toggleLocale={toggleLocale}
                            locale={locale}
                            setIsMenuOpen={setIsMenuOpen}
                        />
                        <Link
                            href={isSpecialist ? "/specialist" : "/cabinet"}
                            aria-label={locale === 'ru' ? 'Личный кабинет' : 'Personal Account'}
                            className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] text-brand-gray-dark hover:text-brand-forest rounded-full"
                        >
                            <User size={18} />
                        </Link>
                    </div>
                </div>

                {/* Mobile & Tablet Actions (< 1024px) */}
                <div className="lg:hidden flex items-center gap-1 sm:gap-2">
                    {!(isCabinet || isSpecialist) && (
                        <LangSwitcher
                            mobile
                            pathname={pathname}
                            toggleLocale={toggleLocale}
                            locale={locale}
                            setIsMenuOpen={setIsMenuOpen}
                        />
                    )}
                    {!(isCabinet || isSpecialist) && (
                        <Link
                            href={isSpecialist ? "/specialist" : "/cabinet"}
                            aria-label={locale === 'ru' ? 'Личный кабинет' : 'Personal Account'}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-brand-gray-dark hover:text-brand-forest rounded-full"
                        >
                            <User size={20} />
                        </Link>
                    )}
                    <button
                        type="button"
                        onClick={() => setIsMenuOpen(!isMenuOpen)}
                        aria-label={isMenuOpen ? (locale === 'ru' ? 'Закрыть меню' : 'Close menu') : (locale === 'ru' ? 'Открыть меню' : 'Open menu')}
                        aria-expanded={isMenuOpen}
                        className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] text-brand-gray-dark focus:outline-none z-[110] rounded-full"
                    >
                        {isMenuOpen ? <X size={26} /> : <Menu size={26} />}
                    </button>
                </div>
            </nav>

            {/* Mobile & Tablet Menu Overlay */}
            <div className={`fixed inset-0 bg-brand-bg/98 backdrop-blur-2xl z-[100] transition-all duration-500 lg:hidden flex flex-col items-center justify-start overflow-y-auto pt-28 pb-12 px-6 ${isMenuOpen ? 'opacity-100 visible shadow-2xl' : 'opacity-0 invisible pointer-events-none'}`}>
                <div className={`flex flex-col items-center gap-4 w-full max-w-xs transition-all duration-700 transform ${isMenuOpen ? 'translate-y-0 opacity-100' : 'translate-y-12 opacity-0'}`}>
                    <NavLinks
                        mobile
                        isCabinet={isCabinet}
                        isSpecialist={isSpecialist}
                        t={t}
                        tDashboard={tDashboard}
                        setIsMenuOpen={setIsMenuOpen}
                    />
                    {!(isCabinet || isSpecialist) && (
                        <button
                            type="button"
                            onClick={() => openNavbarAssistant("navbar_mobile")}
                            className="w-full py-4 text-2xl font-serif text-brand-forest hover:text-brand-leaf flex items-center justify-center gap-2 transition-all"
                        >
                            <MessageSquare size={20} className="text-brand-leaf" />
                            <span>{locale === 'ru' ? 'ИИ-ассистент' : 'AI Assistant'}</span>
                        </button>
                    )}
                    {!(isCabinet || isSpecialist) && (
                        <Link
                            href="/#contact"
                            onClick={() => setIsMenuOpen(false)}
                            className="bg-brand-forest hover:bg-brand-leaf text-white px-8 py-5 rounded-full transition-all duration-200 flex items-center justify-center w-full text-lg mt-4 shadow-xl shadow-brand-forest/20 font-bold uppercase tracking-wider active:scale-95 active:opacity-90"
                        >
                            {t('consultation')}
                        </Link>
                    )}
                </div>

                {/* Visual Accent */}
                <div className="mt-12 opacity-5 grayscale pointer-events-none shrink-0">
                    <img src="/logo.png" alt="" className="h-48" />
                </div>
            </div>

            {isAssistantOpen && (
                <AssistantModal
                    isOpen={isAssistantOpen}
                    onClose={() => setIsAssistantOpen(false)}
                    entryPoint="navbar"
                />
            )}
        </>
    );
}
