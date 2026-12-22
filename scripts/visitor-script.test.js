// The visitor script's worker path (/_az/collector-worker.js). Run: node --test scripts/visitor-script.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig, getRewrittenUrl } =
    require('next/experimental/testing/server');
const nextConfig = require('../next.config.js');

const respond = (path) => unstable_getResponseFromNextConfig({ url: `https://azafco.com.eg${path}`, nextConfig });

test('only the worker file is rewritten to the collect host, and not cached for a year', async () => {
    const worker = await respond('/_az/collector-worker.js');
    assert.equal(getRewrittenUrl(worker), 'https://collect.azafco.com.eg/_az/collector-worker.js');
    assert.equal(worker.headers.get('cache-control'), 'public, max-age=60');
    for (const path of ['/_az/v1/e', '/v1/config', '/en']) assert.equal(getRewrittenUrl(await respond(path)), null);
});

test('the locale middleware leaves /_az/ alone', () => {
    const source = readFileSync(join(__dirname, '../middleware.ts'), 'utf8');
    const matcher = source.match(/^\s+'(\/\(\(\?!.*)',$/m)[1].replaceAll('\\\\', '\\');
    const matches = (url) => unstable_doesMiddlewareMatch({ config: { matcher }, nextConfig, url });
    assert.equal(matches('/_az/anything'), false);
    assert.equal(matches('/products'), true);
});
