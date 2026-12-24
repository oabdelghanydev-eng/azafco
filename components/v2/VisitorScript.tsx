'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';

declare global {
    interface Window {
        /** Every page seen in this document, in order. The collector reads it at its own pace. */
        __AZAFCO_NAV__?: { url: string; lang: string }[];
        __AZAFCO_COLLECTOR_HANDLE__?: { notifySpaNavigation(): Promise<unknown> };
    }
}

/**
 * Our own visitor script, once per document. The collector may start after the visitor has
 * already moved on, so pages are queued on `window`: the landing page, then one entry per
 * path change. Its off switch is on the collect host (CONFIG_ENABLED), not in this repo.
 */
export default function VisitorScript() {
    const pathname = usePathname();

    useEffect(() => {
        const page = { url: window.location.href, lang: document.documentElement.lang };
        const nav = window.__AZAFCO_NAV__;
        if (!nav) {
            window.__AZAFCO_NAV__ = [page];
        } else if (new URL(nav[nav.length - 1].url).pathname !== window.location.pathname) {
            nav.push(page);
            try {
                void window.__AZAFCO_COLLECTOR_HANDLE__?.notifySpaNavigation();
            } catch {
                // The collector is released without the site: an error thrown here would replace the whole page
            }
        }
    }, [pathname]);

    return (
        <Script
            src="https://collect.azafco.com.eg/v1/loader.js"
            data-config-url="https://collect.azafco.com.eg/v1/config"
            data-site="main"
        />
    );
}
