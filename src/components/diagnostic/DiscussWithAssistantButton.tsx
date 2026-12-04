"use client";

import React, { useState } from "react";
import { MessageSquare } from "lucide-react";
import { useLocale } from "next-intl";
import AssistantModal from "@/components/diagnostic/AssistantModal";
import type { PortalCalculatorContext } from "@/lib/assistant/portalContext";
import { trackEvent } from "@/lib/analytics";

interface DiscussWithAssistantButtonProps {
    context: PortalCalculatorContext;
    entryPoint?: string;
    variant?: "primary" | "compact";
    className?: string;
}

/**
 * UX-003.2 — Reusable button to discuss a calculator or saved archive result with the Portal AI Assistant.
 * Never puts medical data into URLs, UTMs, or analytics metadata.
 */
export default function DiscussWithAssistantButton({
    context,
    entryPoint = "calculator_result",
    variant = "primary",
    className = "",
}: DiscussWithAssistantButtonProps) {
    const locale = useLocale();
    const isRu = locale === "ru";
    const [open, setOpen] = useState(false);

    const handleOpen = () => {
        // Strictly anonymized entry click — zero medical score/interpretation in analytics
        trackEvent("assistant_entry_click", {
            channel: "portal",
            entry_point: entryPoint,
            tool_slug: context.testType,
            has_context: true,
        });
        setOpen(true);
    };

    const label = isRu ? "Обсудить результат с ассистентом" : "Discuss result with Assistant";

    return (
        <>
            <button
                type="button"
                onClick={handleOpen}
                className={
                    variant === "compact"
                        ? `inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-brand-forest/10 hover:bg-brand-forest text-brand-forest hover:text-white text-xs font-semibold transition-colors ${className}`
                        : `w-full py-3.5 px-5 bg-[#1B3B2B] hover:bg-[#132B1F] text-white rounded-2xl font-semibold text-sm flex items-center justify-center gap-2.5 shadow-md transition-all active:scale-[0.99] ${className}`
                }
            >
                <MessageSquare size={variant === "compact" ? 14 : 18} />
                <span>{label}</span>
            </button>

            {open && (
                <AssistantModal
                    isOpen={open}
                    onClose={() => setOpen(false)}
                    initialContext={context}
                    entryPoint={entryPoint}
                />
            )}
        </>
    );
}
