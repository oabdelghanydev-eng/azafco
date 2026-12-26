import createMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { publishedLocales, defaultLocale, type PublishedLocale } from './i18n';

const localeMiddleware = createMiddleware({
    // Published locales only: Accept-Language / cookie detection never picks a
    // language whose translation is not live yet.
    locales: publishedLocales,

    // Used when no locale matches
    defaultLocale: defaultLocale as PublishedLocale,

    // Always use locale prefix in URL for SEO (e.g., /ar/products, /en/products)
    localePrefix: 'always',

    // Automatic locale detection based on Accept-Language header
    localeDetection: true,

    // No hreflang `Link` response header: every page sets its own alternates in
    // <head> (x-default → /en). The header pointed x-default at the locale-less
    // URL and conflicted with the head tags.
    alternateLinks: false,
});

/**
 * Our visitor cookie. The Worker (azafco-qr, worker/src/index.ts) also sets it, in the answer to a request the page
 * makes. Its network is not Vercel's, so Safari cuts that cookie to 7 days. One that comes with the page keeps 400 days.
 * Name, Domain and Path must stay equal to the Worker's, or browsers hold two cookies and the Worker accepts neither.
 */
export default function middleware(request: NextRequest) {
    const response = localeMiddleware(request);
    // After a redirect the next page load sets it.
    if (response.headers.has('location') || !isPageLoad(request.headers)) return response;
    // Vercel looks in its page cache after the middleware, so a cached page never holds an id. A company proxy could store
    // one with the page, and Vercel's 304 answers bring no cookie to replace it. So no shared cache may keep a page load.
    response.headers.set('cache-control', 'private, max-age=0, must-revalidate');
    const id = visitorId(request.headers);
    if (id) response.headers.append('set-cookie', `az_vid=${id}; Domain=azafco.com.eg; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax`);
    return response;
}

/**
 * Somebody opens a page. Next.js hides its RSC headers from middleware, so this goes by what the browser says.
 * Safari before 16.4 sends no Sec-Fetch-Dest.
 */
function isPageLoad(headers: Headers) {
    const dest = headers.get('sec-fetch-dest') ?? (headers.get('accept')?.includes('text/html') ? 'document' : null);
    return dest === 'document' && !/prefetch/i.test(`${headers.get('sec-purpose')} ${headers.get('purpose')}`);
}

/** The id to set on this page load: the one the browser sent, or a new one if it sent none. None off our own domain. */
function visitorId(headers: Headers) {
    if (!/(^|\.)azafco\.com\.eg$/.test(headers.get('host') ?? '')) return null;

    const sent = (headers.get('cookie') ?? '').split(';').map((c) => c.trim()).filter((c) => c.startsWith('az_vid='));
    if (sent.length === 0) return newId();
    // Same rule as VisitorCookieId in azafco-qr, contracts/src/ids.ts. Like the Worker, leave a bad or doubled cookie alone.
    const id = sent[0].slice(7);
    return sent.length === 1 && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(id) ? id : null;
}

/** A ULID, made like ulid() in the Worker. */
function newId() {
    const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
    let time = '';
    for (let i = 0, ms = Date.now(); i < 10; i++, ms = Math.floor(ms / 32)) time = alphabet[ms % 32] + time;
    return time + Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => alphabet[b & 31]).join('');
}

export const config = {
    // Match all pathnames except for:
    // - API routes
    // - Static files (images, fonts, etc.)
    // - Next.js internals (_next)
    // - Certificate verification pages (/v/)
    // - QR contact card (/qr)
    // - Hidden offer pages (/offer/...)
    matcher: [
        '/((?!api|v|qr|offer|_next|_vercel|.*\\..*).*)',
        // Also match root
        '/'
    ]
};
