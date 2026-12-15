'use client';

import { useEffect } from 'react';

type GtagWindow = Window & { gtag?: (...args: unknown[]) => void };

/**
 * Sends a GA4 `qr_click` event when a link on the QR card is tapped
 * (link = whatsapp | email | website | save_contact, from data-qr-link).
 * One delegated listener; transport_type beacon so the hit survives leaving the page.
 */
export default function QrLinkTracking() {
    useEffect(() => {
        const onClick = (e: MouseEvent) => {
            const el = (e.target as Element | null)?.closest<HTMLElement>('[data-qr-link]');
            if (!el) return;
            (window as GtagWindow).gtag?.('event', 'qr_click', {
                link: el.dataset.qrLink,
                transport_type: 'beacon',
            });
        };
        document.addEventListener('click', onClick);
        return () => document.removeEventListener('click', onClick);
    }, []);
    return null;
}
