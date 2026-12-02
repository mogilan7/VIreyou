"use client";

import { useState, useRef, useEffect } from "react";
import { Mail, MessageCircle, ChevronDown } from "lucide-react";
import { useTranslations, useLocale } from "next-intl";
import { submitContactForm } from "@/app/actions/contact";

export default function ContactSection() {
    const t = useTranslations('Landing.Contact');
    const locale = useLocale();
    const isRu = locale === 'ru';
    const [isSubmitted, setIsSubmitted] = useState(false);
    const [isPending, setIsPending] = useState(false);
    const [phone, setPhone] = useState("");
    const [messenger, setMessenger] = useState("Telegram");
    const [isDropdownOpen, setIsDropdownOpen] = useState(false);
    const dropdownRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
                setIsDropdownOpen(false);
            }
        }
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsPending(true);
        
        const formElement = e.target as HTMLFormElement;
        const formData = new FormData(formElement);
        
        const result = await submitContactForm(formData);
        
        setIsPending(false);
        if (result?.success) {
            setIsSubmitted(true);
            setPhone("");
            formElement.reset();
            // Reset after 5 seconds to allow another message if needed
            setTimeout(() => setIsSubmitted(false), 5000);
        } else {
            alert(result?.error || "Error sending request");
        }
    };

    return (
        <section id="contact" className="py-32 px-6 bg-brand-forest text-white relative overflow-hidden">

            {/* Background elements */}
            <div className="absolute top-0 right-0 w-[400px] h-[400px] bg-brand-leaf/20 rounded-full blur-[100px] -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>

            <div className="max-w-[1400px] mx-auto grid lg:grid-cols-2 gap-16 lg:gap-24 relative z-10">
                {/* Left: Text & Contact Info */}
                <div className="flex flex-col justify-center">
                    <h2 className="text-4xl md:text-5xl lg:text-6xl mb-8 font-serif leading-tight">
                        {t('title')}
                    </h2>
                    <p className="text-white/80 mb-12 text-lg md:text-xl font-light font-sans max-w-lg leading-relaxed">
                        {t('desc')}
                    </p>

                    <div className="space-y-8">
                        {/* Telegram */}
                        <a href="https://t.me/VI_Beautylife" target="_blank" rel="noopener noreferrer" className="flex items-center space-x-6 group w-max">
                            <div className="w-14 h-14 bg-white/5 rounded-full flex items-center justify-center border border-white/10 group-hover:bg-[#229ED9]/20 group-hover:border-[#229ED9]/50 transition-all duration-300">
                                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" className="text-[#229ED9]">
                                    <path d="m22 2-7 20-4-9-9-4Z" />
                                    <path d="M22 2 11 13" />
                                </svg>
                            </div>
                            <span className="text-white/90 font-medium tracking-wide group-hover:text-white transition-colors duration-300">@VI_Beautylife</span>
                        </a>
                        {/* Email */}
                        <a href="mailto:cleverval23@gmail.com" className="flex items-center space-x-6 group w-max">
                            <div className="w-14 h-14 bg-white/5 rounded-full flex items-center justify-center border border-white/10 group-hover:bg-brand-leaf/20 group-hover:border-brand-leaf/50 transition-all duration-300">
                                <Mail className="text-brand-leaf" size={24} />
                            </div>
                            <span className="text-white/90 font-medium tracking-wide group-hover:text-white transition-colors duration-300">cleverval23@gmail.com</span>
                        </a>
                    </div>
                </div>

                {/* Right: Contact Form */}
                <div className="bg-white p-10 md:p-14 rounded-[2.5rem] shadow-2xl border border-brand-sage/20 relative">
                    <div className="absolute top-0 right-0 p-8 opacity-5 text-brand-forest pointer-events-none">
                        <Mail size={150} />
                    </div>

                    <form onSubmit={handleSubmit} className="space-y-8 relative z-10">
                        {/* Name */}
                        <div>
                            <label className="block text-brand-text text-[10px] uppercase font-bold tracking-widest mb-3">
                                {t('nameLabel')}
                            </label>
                            <input
                                type="text"
                                name="name"
                                required
                                placeholder={t('namePlaceholder')}
                                className="w-full bg-[#FAFAFA] border border-brand-sage/40 rounded-2xl px-5 py-4 text-brand-text focus:outline-none focus:ring-1 focus:ring-brand-leaf transition-all placeholder:text-brand-gray/40 text-sm font-medium"
                            />
                        </div>

                        {/* Contact */}
                        <div>
                            <label className="block text-brand-text text-[10px] uppercase font-bold tracking-widest mb-3">
                                {t('contactLabel') || "Ваш номер телефона"}
                            </label>
                            <input
                                type="tel"
                                name="contact"
                                required
                                value={phone}
                                onChange={(e) => {
                                    let val = e.target.value;
                                    if (val.startsWith('9') && val.length === 1) {
                                        val = '+7 ' + val;
                                    } else if (val.startsWith('89') && val.length === 2) {
                                        val = '+7 9';
                                    }
                                    setPhone(val);
                                }}
                                placeholder={t('contactPlaceholder') || "+7 (999) 000-00-00"}
                                className="w-full bg-[#FAFAFA] border border-brand-sage/40 rounded-2xl px-5 py-4 text-brand-text focus:outline-none focus:ring-1 focus:ring-brand-leaf transition-all placeholder:text-brand-gray/40 text-sm font-medium"
                            />
                        </div>

                        {/* Messenger */}
                        <div>
                            <label className="block text-brand-text text-[10px] uppercase font-bold tracking-widest mb-3">
                                {t('messengerLabel') || "Предпочитаемый мессенджер"}
                            </label>
                            <div className="relative" ref={dropdownRef}>
                                <input type="hidden" name="messenger" value={messenger} />
                                <button
                                    type="button"
                                    onClick={() => setIsDropdownOpen(!isDropdownOpen)}
                                    className="w-full bg-[#FAFAFA] border border-brand-sage/40 rounded-2xl px-5 py-4 text-brand-text focus:outline-none focus:ring-1 focus:ring-brand-leaf transition-all text-sm font-medium flex items-center justify-between"
                                >
                                    <span className="flex items-center gap-3">
                                        {messenger === "Telegram" && (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#229ED9]"><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></svg>
                                        )}
                                        {messenger === "WhatsApp" && (
                                            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#25D366]"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
                                        )}
                                        {messenger === "Viber" && (
                                            <MessageCircle className="w-[18px] h-[18px] text-[#7360F2]" />
                                        )}
                                        {messenger}
                                    </span>
                                    <ChevronDown className={`w-5 h-5 text-brand-gray/50 transition-transform ${isDropdownOpen ? 'rotate-180' : ''}`} />
                                </button>
                                
                                {isDropdownOpen && (
                                    <div className="absolute top-full left-0 mt-2 w-full bg-white border border-slate-100 rounded-xl shadow-xl overflow-hidden z-20">
                                        {['Telegram', 'WhatsApp', 'Viber'].map((item) => (
                                            <button
                                                key={item}
                                                type="button"
                                                className="w-full text-left px-5 py-3 hover:bg-slate-50 transition-colors text-sm font-medium flex items-center gap-3 text-slate-800"
                                                onClick={() => {
                                                    setMessenger(item);
                                                    setIsDropdownOpen(false);
                                                }}
                                            >
                                                {item === "Telegram" && (
                                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#229ED9]"><path d="m22 2-7 20-4-9-9-4Z" /><path d="M22 2 11 13" /></svg>
                                                )}
                                                {item === "WhatsApp" && (
                                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-[#25D366]"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" /></svg>
                                                )}
                                                {item === "Viber" && (
                                                    <MessageCircle className="w-[18px] h-[18px] text-[#7360F2]" />
                                                )}
                                                {item}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        {/* Request */}
                        <div>
                            <label className="block text-brand-text text-[10px] uppercase font-bold tracking-widest mb-3">
                                {t('requestLabel')}
                            </label>
                            <textarea
                                name="request"
                                rows={4}
                                required
                                placeholder={t('requestPlaceholder')}
                                className="w-full bg-[#FAFAFA] border border-brand-sage/40 rounded-2xl px-5 py-4 text-brand-text focus:outline-none focus:ring-1 focus:ring-brand-leaf transition-all placeholder:text-brand-gray/40 text-sm font-medium resize-none"
                            ></textarea>
                        </div>

                        {/* Submit Button */}
                        <button
                            type="submit"
                            disabled={isPending || isSubmitted}
                            className={`w-full py-5 rounded-2xl font-bold transition-all shadow-lg hover:shadow-xl hover:-translate-y-1 uppercase tracking-widest text-xs ${
                                isSubmitted ? 'bg-green-500' : 'bg-brand-forest hover:bg-brand-leaf'
                            } text-white disabled:opacity-70 disabled:cursor-not-allowed`}
                        >
                            {isPending ? (
                                <span className="flex items-center justify-center gap-2">
                                    <div className="w-3 h-3 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                                    {isRu ? 'Отправка...' : 'Sending...'}
                                </span>
                            ) : isSubmitted ? (
                                (isRu ? 'Заявка отправлена!' : 'Request Sent!')
                            ) : t('btn')}
                        </button>

                        {isSubmitted && (
                            <p className="text-brand-forest text-center text-xs font-bold mt-4 animate-in fade-in slide-in-from-top-2 duration-500">
                                {isRu ? 'Спасибо! Мы свяжемся с вами в ближайшее время.' : 'Thank you! We will get back to you shortly.'}
                            </p>
                        )}
                    </form>
                </div>
            </div>
        </section>
    );
}
