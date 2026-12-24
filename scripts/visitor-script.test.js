// The visitor script: navigation queue and worker path. Run: node --test scripts/visitor-script.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig, getRewrittenUrl } =
    require('next/experimental/testing/server');
const ts = require('typescript');
const nextConfig = require('../next.config.js');

const respond = (path) => unstable_getResponseFromNextConfig({ url: `https://azafco.com.eg${path}`, nextConfig });

test('only the worker file is rewritten to the collect host, and not cached for a year', async () => {
    const worker = await respond('/_az/collector-worker.js');
    assert.equal(getRewrittenUrl(worker), 'https://collect.azafco.com.eg/_az/collector-worker.js');
    assert.equal(worker.headers.get('cache-control'), 'public, max-age=60');
    for (const path of ['/_az/v1/e', '/v1/config', '/en']) assert.equal(getRewrittenUrl(await respond(path)), null);
});

test('the locale middleware skips the worker file', () => {
    const source = readFileSync(join(__dirname, '../middleware.ts'), 'utf8');
    const matcher = source.match(/^\s+'(\/\(\(\?!.*)',$/m)[1].replaceAll('\\\\', '\\');
    const matches = (url) => unstable_doesMiddlewareMatch({ config: { matcher }, nextConfig, url });
    assert.equal(matches('/_az/collector-worker.js'), false);
    assert.equal(matches('/products'), true);
});

// The real component with React, Next.js and the collector replaced by the smallest stand-ins.
function openPage(path, lang) {
    const window = { location: null };
    const document = { documentElement: { lang } };
    const views = [];
    const read = () => window.__AZAFCO_NAV__.slice(views.length).forEach((e) => views.push([views.length ? 'spa' : 'document', e.url, e.lang]));
    let effect;
    const modules = {
        react: { useEffect: (fn) => { effect = fn; } },
        'next/navigation': { usePathname: () => window.location.pathname },
        'next/script': () => null,
        'react/jsx-runtime': { jsx: () => null },
    };
    const source = readFileSync(join(__dirname, '../components/v2/VisitorScript.tsx'), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: 'commonjs', target: 'es2022', jsx: 'react-jsx' } });
    const exports = {};
    new Function('require', 'exports', 'window', 'document', outputText)((name) => modules[name], exports, window, document);
    const page = {
        views,
        changeUrl: (to, toLang) => { window.location = new URL(to, 'https://azafco.com.eg'); document.documentElement.lang = toLang; },
        runEffect: () => { exports.default(); effect(); },
        startBrokenCollector: () => { window.__AZAFCO_COLLECTOR_HANDLE__ = { notifySpaNavigation: () => { throw new Error('collector bug'); } }; },
        startCollector: () => { read(); window.__AZAFCO_COLLECTOR_HANDLE__ = { notifySpaNavigation: async () => read() }; },
    };
    page.changeUrl(path, lang);
    page.runEffect();
    return page;
}

const orders = {
    'before the first navigation': ['startCollector', 'changeUrl', 'runEffect'],
    'after the navigation': ['changeUrl', 'runEffect', 'startCollector'],
    'between the URL change and the effect': ['changeUrl', 'startCollector', 'runEffect'],
};
for (const [name, steps] of Object.entries(orders)) {
    test(`collector starts ${name}: both pages once, in order`, () => {
        const page = openPage('/en?utm_source=qr', 'en');
        for (const step of steps) page[step]('/de/products', 'de');
        assert.deepEqual(page.views, [
            ['document', 'https://azafco.com.eg/en?utm_source=qr', 'en'],
            ['spa', 'https://azafco.com.eg/de/products', 'de'],
        ]);
    });
}

test('a remount, a query change and a hash change are not views; going back is', () => {
    const page = openPage('/en', 'en');
    page.startCollector();
    for (const to of ['/en', '/en?a=1', '/en#b', '/en/products', '/en']) {
        page.changeUrl(to, 'en');
        page.runEffect();
    }
    assert.deepEqual(page.views.map((v) => v[1].slice(21)), ['/en', '/en/products', '/en']);
});

test('a collector that throws does not break the page', () => {
    const page = openPage('/en', 'en');
    page.startBrokenCollector();
    page.changeUrl('/en/products', 'en');
    assert.doesNotThrow(page.runEffect);
});
