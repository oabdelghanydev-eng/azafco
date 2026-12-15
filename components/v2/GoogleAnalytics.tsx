import Script from 'next/script';
import { companyConfig } from '@/config/company.config';
import { CONSENT_DENIED_REGIONS, CONSENT_STORAGE_KEY, consentState } from './consent';

/**
 * Google Analytics 4 with Consent Mode v2, no banner: analytics_storage granted by default,
 * denied by default in the EEA, the UK and Switzerland (cookieless pings there). A choice made
 * on the privacy page (localStorage, components/v2/consent.ts) overrides both. Advertising
 * storage, ad user data and ad personalisation are denied everywhere and never granted.
 *
 * Used by every root layout that should be measured: app/[locale]/layout.tsx and app/qr/layout.tsx.
 */
export default function GoogleAnalytics() {
    const gaId = companyConfig.analytics.googleAnalyticsId;
    const consentDenied = JSON.stringify(consentState('denied'));
    const consentGranted = JSON.stringify(consentState('granted'));
    const deniedRegions = JSON.stringify(CONSENT_DENIED_REGIONS);

    return (
        <>
            <Script id="ga4-gtag" strategy="afterInteractive" src={`https://www.googletagmanager.com/gtag/js?id=${gaId}`} />
            <Script
                id="ga4-config"
                strategy="afterInteractive"
                dangerouslySetInnerHTML={{
                    __html: `
                        window.dataLayer = window.dataLayer || [];
                        function gtag(){dataLayer.push(arguments);}
                        window.gtag = gtag;
                        gtag('consent', 'default', ${consentGranted});
                        gtag('consent', 'default', Object.assign(${consentDenied}, { region: ${deniedRegions} }));
                        try {
                            var c = localStorage.getItem('${CONSENT_STORAGE_KEY}');
                            if (c === 'granted') gtag('consent', 'update', ${consentGranted});
                            if (c === 'denied') gtag('consent', 'update', ${consentDenied});
                        } catch (e) {}
                        gtag('js', new Date());
                        gtag('config', '${gaId}');
                    `,
                }}
            />
        </>
    );
}
