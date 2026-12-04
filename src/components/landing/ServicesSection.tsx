"use client";

import { useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import AssistantModal from "@/components/diagnostic/AssistantModal";

export default function ServicesSection() {
    const t = useTranslations('Landing.Services');
    const locale = useLocale();
    const isRu = locale === 'ru';
    const [isAssistantOpen, setIsAssistantOpen] = useState(false);

    return (
        <section id="services" className="py-32 px-6 bg-white relative overflow-hidden">
            <div className="max-w-[1400px] mx-auto">
                <div className="flex flex-col md:flex-row justify-between items-end mb-20 gap-8">
                    <div className="max-w-xl text-center md:text-left z-10 w-full">
                        <h2 className="text-4xl md:text-5xl lg:text-6xl mb-6 font-serif text-brand-text">
                            {t('title')}
                        </h2>
                        <p className="text-brand-gray/80 text-lg md:text-xl font-light">
                            {t('desc')}
                        </p>
                    </div>
                    {/* Decorative Element */}
                    <div className="hidden md:block w-32 h-px bg-gradient-to-r from-brand-sage/50 to-transparent"></div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                    {/* Step 1 - Clickable with always-visible AI Assistant CTA (UX-003.2) */}
                    <div 
                        role="button"
                        tabIndex={0}
                        onClick={() => setIsAssistantOpen(true)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setIsAssistantOpen(true); } }}
                        className="group p-10 bg-[#FAFAFA] border border-brand-sage/30 rounded-[2rem] hover:bg-brand-forest transition-colors duration-500 hover:border-brand-forest cursor-pointer relative flex flex-col"
                    >
                        <div className="absolute top-6 right-6 text-brand-forest group-hover:text-brand-mint text-xs font-bold border border-brand-forest/30 group-hover:border-brand-mint/40 bg-white/90 group-hover:bg-transparent px-3 py-1 rounded-full transition-colors">
                            {isRu ? "Запустить ИИ" : "Launch AI"}
                        </div>
                        <div className="text-7xl font-serif text-brand-sage mb-10 group-hover:text-white/80 transition-colors duration-500">
                            01
                        </div>
                        <h4 className="text-2xl font-serif font-bold mb-4 italic text-brand-text group-hover:text-white transition-colors duration-500">
                            {t('s1Title')}
                        </h4>
                        <p className="text-sm font-sans text-brand-gray/80 leading-relaxed group-hover:text-white/80 transition-colors duration-500 flex-1">
                            {t('s1Desc')}
                        </p>
                        <span className="mt-6 inline-flex items-center justify-center px-4 py-2.5 rounded-xl bg-[#1B3B2B] text-white group-hover:bg-white group-hover:text-[#1B3B2B] text-xs font-bold transition-colors">
                            {isRu ? "Открыть ИИ-ассистента →" : "Open AI Assistant →"}
                        </span>
                    </div>

                    {/* Step 2 */}
                    <div className="group p-10 bg-[#FAFAFA] border border-brand-sage/30 rounded-[2rem] hover:bg-brand-forest transition-colors duration-500 hover:border-brand-forest">
                        <div className="text-7xl font-serif text-brand-sage mb-10 group-hover:text-white/80 transition-colors duration-500">
                            02
                        </div>
                        <h4 className="text-2xl font-serif font-bold mb-4 italic text-brand-text group-hover:text-white transition-colors duration-500">
                            {t('s2Title')}
                        </h4>
                        <p className="text-sm font-sans text-brand-gray/80 leading-relaxed group-hover:text-white/80 transition-colors duration-500">
                            {t('s2Desc')}
                        </p>
                    </div>

                    {/* Step 3 */}
                    <div className="group p-10 bg-[#FAFAFA] border border-brand-sage/30 rounded-[2rem] hover:bg-brand-forest transition-colors duration-500 hover:border-brand-forest">
                        <div className="text-7xl font-serif text-brand-sage mb-10 group-hover:text-white/80 transition-colors duration-500">
                            03
                        </div>
                        <h4 className="text-2xl font-serif font-bold mb-4 italic text-brand-text group-hover:text-white transition-colors duration-500">
                            {t('s3Title')}
                        </h4>
                        <p className="text-sm font-sans text-brand-gray/80 leading-relaxed group-hover:text-white/80 transition-colors duration-500">
                            {t('s3Desc')}
                        </p>
                    </div>

                    {/* Step 4 */}
                    <div className="group p-10 bg-[#FAFAFA] border border-brand-sage/30 rounded-[2rem] hover:bg-brand-forest transition-colors duration-500 hover:border-brand-forest">
                        <div className="text-7xl font-serif text-brand-sage mb-10 group-hover:text-white/80 transition-colors duration-500">
                            04
                        </div>
                        <h4 className="text-2xl font-serif font-bold mb-4 italic text-brand-text group-hover:text-white transition-colors duration-500">
                            {t('s4Title')}
                        </h4>
                        <p className="text-sm font-sans text-brand-gray/80 leading-relaxed group-hover:text-white/80 transition-colors duration-500">
                            {t('s4Desc')}
                        </p>
                    </div>
                </div>
            </div>

            {/* Assistant Modal */}
            <AssistantModal 
                isOpen={isAssistantOpen} 
                onClose={() => setIsAssistantOpen(false)} 
            />
        </section>
    );
}

