// The visitor cookie that the middleware sets on page loads. Run: node --test scripts/visitor-cookie.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { NextRequest } = require('next/server');
const { unstable_doesMiddlewareMatch } = require('next/experimental/testing/server');
const ts = require('typescript');

// The real middleware with the real next-intl. Only ./i18n is swapped for the plain module it re-exports.
function load(file) {
    const source = readFileSync(join(__dirname, '..', file), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: 'commonjs', target: 'es2022' } });
    const exports = {};
    new Function('require', 'exports', outputText)((name) => (name === './i18n' ? load('i18n-config.ts') : require(name)), exports);
    return exports;
}
const { default: middleware, config } = load('middleware.ts');

const ID = '01J00000000000000000000000';
const ATTRIBUTES = '; Domain=azafco.com.eg; Path=/; Max-Age=34560000; Secure; HttpOnly; SameSite=Lax';
const LOAD = { host: 'azafco.com.eg', accept: 'text/html,*/*;q=0.8', 'sec-fetch-dest': 'document', cookie: `NEXT_LOCALE=en; az_vid=${ID}` };

/** Sends a page load with some headers changed (null removes one). `vid` holds every az_vid cookie in the answer. */
function open(changes = {}, path = '/en/products') {
    const headers = new Headers();
    for (const [name, value] of Object.entries({ ...LOAD, ...changes })) if (value !== null) headers.set(name, value);
    const response = middleware(new NextRequest(`https://${headers.get('host')}${path}`, { headers }));
    return { response, vid: response.headers.getSetCookie().filter((c) => c.startsWith('az_vid=')) };
}

test("a page load renews the id with exactly the Worker's attributes", () => {
    assert.deepEqual(open().vid, [`az_vid=${ID}${ATTRIBUTES}`]);
    assert.deepEqual(open({ 'sec-fetch-dest': null }).vid, [`az_vid=${ID}${ATTRIBUTES}`], 'Safari before 16.4');
});

test('a page load without the cookie gets a new id of its own, next to the language cookie', () => {
    const names = open({ cookie: null }).response.headers.getSetCookie().map((c) => c.split('=')[0]);
    assert.deepEqual(names.sort(), ['NEXT_LOCALE', 'az_vid']);
    const before = Date.now();
    const ids = [null, 'NEXT_LOCALE=en', 'xaz_vid=1'].map((cookie) => {
        const [set, ...more] = open({ cookie }).vid;
        assert.equal(more.length, 0);
        assert.equal(set.slice(33), ATTRIBUTES);
        return set.slice(7, 33);
    });
    assert.equal(new Set(ids).size, 3);
    for (const id of ids) {
        assert.match(id, /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
        const time = [...id.slice(0, 10)].reduce((ms, c) => ms * 32 + '0123456789ABCDEFGHJKMNPQRSTVWXYZ'.indexOf(c), 0);
        assert.ok(time >= before && time <= Date.now(), 'the id starts with the time it was made');
    }
});

test('an invalid or doubled id is neither renewed nor replaced', () => {
    assert.equal(open().vid.length, 1, 'a valid one is');
    for (const value of ['', 'broken', ID.toLowerCase(), `8${ID.slice(1)}`, `${ID}0`, `%30${ID.slice(1)}`, `"${ID}"`, `${ID}; az_vid=${ID}`])
        assert.deepEqual(open({ cookie: `az_vid=${value}` }).vid, [], value);
});

test('prefetches, background fetches, frames and images are left alone', () => {
    assert.equal(open().vid.length, 1, 'a page load is not');
    for (const changes of [
        { 'sec-purpose': 'prefetch' }, { 'sec-purpose': 'prefetch;prerender' }, { purpose: 'prefetch' },
        { 'sec-fetch-dest': 'empty' }, { 'sec-fetch-dest': 'iframe' }, { 'sec-fetch-dest': 'image' },
        { 'sec-fetch-dest': null, accept: '*/*' },
    ]) {
        assert.deepEqual(open(changes).vid, [], JSON.stringify(changes));
        assert.deepEqual(open({ ...changes, cookie: null }).vid, [], JSON.stringify(changes));
    }
});

test('a locale redirect sets nothing: the page it leads to does', () => {
    for (const path of ['/', '/products']) {
        const { response, vid } = open({}, path);
        assert.equal(response.status, 307);
        assert.deepEqual(vid, []);
    }
});

test('only our own domain gets the cookie', () => {
    for (const host of ['azafco-git-x.vercel.app', 'localhost:3000', 'notazafco.com.eg', 'azafco.com.eg.example.com']) {
        const { response, vid } = open({ host });
        assert.equal(response.status, 200);
        assert.deepEqual(vid, [], host);
    }
    assert.equal(open({ host: 'preview.azafco.com.eg' }).vid.length, 1);
});

test('no shared cache may keep a page load, on any domain; other answers keep the cache rules of the page', () => {
    const rule = (changes, path) => open(changes, path).response.headers.get('cache-control');
    for (const changes of [{}, { cookie: null }, { cookie: 'az_vid=broken' }, { host: 'azafco-git-x.vercel.app' }, { 'sec-fetch-dest': null }])
        assert.equal(rule(changes), 'private, max-age=0, must-revalidate', JSON.stringify(changes));
    for (const changes of [{ 'sec-fetch-dest': 'empty' }, { 'sec-purpose': 'prefetch' }]) assert.equal(rule(changes), null, JSON.stringify(changes));
    assert.equal(rule({}, '/'), null);
});

test('the middleware runs on pages only', () => {
    const matches = (url) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url });
    for (const url of ['/', '/en', '/ar/products/tilapia']) assert.equal(matches(url), true, url);
    for (const url of ['/api/x', '/qr', '/offer/kw-air-1111', '/v/token', '/_next/static/a.js', '/_next/image', '/items/tilapia.jpg', '/sitemap.xml'])
        assert.equal(matches(url), false, url);
});
