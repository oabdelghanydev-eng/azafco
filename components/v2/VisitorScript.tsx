'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Script from 'next/script';

declare global {
    interface Window {
        __AZAFCO_COLLECTOR_HANDLE__?: { notifySpaNavigation(): Promise<unknown> };
    }
}

// Module scope: changing the language remounts the layout, so a ref would lose the last page.
let lastPath: string | null = null;

/**
 * Our own visitor script, once per document. The script counts full page loads itself;
 * client-side navigations are reported from here. Its off switch is on the collect host
 * (CONFIG_ENABLED), not in this repo.
 */
export default function VisitorScript() {
    const pathname = usePathname();

    useEffect(() => {
        if (lastPath !== null && lastPath !== pathname) {
            void window.__AZAFCO_COLLECTOR_HANDLE__?.notifySpaNavigation();
        }
        lastPath = pathname;
    }, [pathname]);

    return (
        <Script
            src="https://collect.azafco.com.eg/v1/loader.js"
            data-config-url="https://collect.azafco.com.eg/v1/config"
            data-site="main"
        />
    );
}
