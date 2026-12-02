"use client";

import { useState, useEffect } from "react";
import { useLocale } from "next-intl";

export default function CookieBanner() {
    const [isVisible, setIsVisible] = useState(false);
    const locale = useLocale();
    const isRu = locale === "ru";

    useEffect(() => {
        const consent = localStorage.getItem("cookie_consent");
        if (!consent) {
            setIsVisible(true);
        }
    }, []);

    if (!isVisible) return null;

    const acceptCookies = () => {
        localStorage.setItem("cookie_consent", "true");
        setIsVisible(false);
    };

    return (
        <div
            role="region"
            aria-label={isRu ? "Уведомление об использовании cookie" : "Cookie consent notice"}
            className="fixed bottom-0 left-0 right-0 bg-white/95 backdrop-blur-md border-t border-brand-sage shadow-[0_-6px_24px_rgba(0,0,0,0.06)] z-[90] px-3 py-2 sm:px-6 sm:py-3"
        >
            <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
                <p className="text-[11px] sm:text-xs text-brand-gray leading-snug text-left">
                    {isRu
                        ? "Мы используем cookie для работы сайта и аналитики. Продолжая, вы соглашаетесь с Политикой конфиденциальности."
                        : "We use cookies for site functionality and analytics. By continuing, you consent to our Privacy Policy."
                    }
                </p>
                <button
                    type="button"
                    onClick={acceptCookies}
                    className="shrink-0 whitespace-nowrap min-h-[36px] px-4 sm:px-6 py-1.5 bg-brand-leaf text-white text-xs sm:text-sm font-semibold rounded-full hover:bg-brand-leaf-light transition-colors"
                >
                    {isRu ? "Ок" : "Accept"}
                </button>
            </div>
        </div>
    );
}
