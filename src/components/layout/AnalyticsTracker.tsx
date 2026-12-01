"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { trackPortalVisit } from "@/lib/analytics";

function AnalyticsTrackerInner() {
    const searchParams = useSearchParams();
    const utmKey = [
        searchParams.get('utm_source') || '',
        searchParams.get('utm_medium') || '',
        searchParams.get('utm_campaign') || '',
        searchParams.get('utm_content') || '',
    ].join('|');

    useEffect(() => {
        trackPortalVisit();
    }, [utmKey]);

    return null;
}

export default function AnalyticsTracker() {
    return (
        <Suspense fallback={null}>
            <AnalyticsTrackerInner />
        </Suspense>
    );
}
