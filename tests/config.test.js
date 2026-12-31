'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const lib = require('../shared/config.js');

test('missing and malformed configurations are disabled and empty', () => {
    for (const input of [null, undefined, '', 'hello', 42, [], true]) {
        const config = lib.sanitizeConfig(input);
        assert.equal(config.enabled, false);
        assert.equal(config.proxySetup, false);
        assert.equal(config.actualUrl, '');
        assert.equal(config.liveServerUrl, '');
        assert.equal(config.schema, lib.SCHEMA_VERSION);
    }
});

test('unknown keys are dropped and booleans are not coerced from strings', () => {
    const config = lib.sanitizeConfig({
        enabled: 'yes',
        proxySetup: 1,
        actualUrl: 'http://localhost:8080/',
        liveServerUrl: 'http://127.0.0.1:5500/',
        hackerField: { nested: true },
        toString: 'x'
    });
    assert.equal(config.enabled, false);
    assert.equal(config.proxySetup, false);
    assert.equal(Object.hasOwn(config, 'hackerField'), false);
    assert.equal(Object.hasOwn(config, 'toString'), false);
});

test('a throwing configuration getter fails closed', () => {
    const input = {};
    Object.defineProperty(input, 'actualUrl', {
        enumerable: true,
        get() { throw new Error('untrusted getter'); }
    });
    const config = lib.sanitizeConfig(input);
    assert.equal(config.enabled, false);
    assert.equal(config.actualUrl, '');
    assert.equal(config.liveServerUrl, '');
});

test('legacy isEnable settings remain readable after an update', () => {
    const config = lib.sanitizeConfig({
        isEnable: true,
        proxySetup: false,
        actualUrl: 'localhost:8080',
        liveServerUrl: '127.0.0.1:5500'
    });
    assert.equal(config.enabled, true);
    assert.equal(config.actualUrl, 'http://localhost:8080/');
    assert.equal(config.liveServerUrl, 'http://127.0.0.1:5500/');
    assert.equal(lib.isConfigUsable(config), true);
});

test('explicit enabled=false takes precedence over a legacy alias', () => {
    const config = lib.sanitizeConfig({ enabled: false, isEnable: true });
    assert.equal(config.enabled, false);
});

test('http and https addresses are normalised', () => {
    assert.equal(lib.normalizeUrl('http://localhost:8080'), 'http://localhost:8080/');
    assert.equal(lib.normalizeUrl('https://example.com/app'), 'https://example.com/app/');
    assert.equal(lib.normalizeUrl('http://127.0.0.1:5500/index.php'), 'http://127.0.0.1:5500/index.php/');
});

test('a missing scheme is tolerated, including host:port shorthand', () => {
    assert.equal(lib.normalizeUrl('127.0.0.1:5500'), 'http://127.0.0.1:5500/');
    assert.equal(lib.normalizeUrl('localhost:8080'), 'http://localhost:8080/');
    assert.equal(lib.normalizeUrl('example.com:8080'), 'http://example.com:8080/');
    assert.equal(lib.normalizeUrl('localhost'), 'http://localhost/');
    assert.equal(lib.normalizeUrl('[::1]:5500'), 'http://[::1]:5500/');
});

test('query strings and fragments are discarded', () => {
    assert.equal(
        lib.normalizeUrl('http://localhost:8080/app?token=abc#x'),
        'http://localhost:8080/app/'
    );
});

test('dangerous schemes are refused, even when they contain a port', () => {
    const inputs = [
        'javascript:alert(1)', 'javascript:8080', 'file:///etc/passwd',
        'data:text/html,<script>1</script>', 'ws://127.0.0.1:5500',
        'wss://example.com', 'ftp://example.com', 'chrome://settings',
        'about:blank', 'vbscript:msgbox(1)', 'blob:https://example.com/id'
    ];
    for (const input of inputs) {
        assert.equal(lib.parseUrl(input), null, input);
        assert.equal(lib.normalizeUrl(input), '', input);
    }
});

test('ambiguous URL forms and backslashes are refused', () => {
    for (const input of [
        'http:8080', 'https:443', 'http:alert(1)', 'https:example.com',
        'http:/example.com', 'http:\\example.com', '//example.com',
        'http://example.com\\@evil.com'
    ]) {
        assert.equal(lib.parseUrl(input, { lenient: true }), null, input);
        assert.equal(lib.normalizeUrl(input), '', input);
    }
});

test('embedded credentials are refused', () => {
    assert.equal(lib.parseUrl('http://user:pass@localhost:8080/'), null);
    assert.equal(lib.parseUrl('http://user@localhost:8080/'), null);
});

test('control characters and invisible characters are rejected', () => {
    for (const input of [
        'http://localhost:8080/\u0000\u0007',
        'http://localhost:8080/\u2028',
        'http://local\nhost:8080/',
        'http://localhost:8080/\ufeff'
    ]) {
        assert.equal(lib.parseUrl(input), null, JSON.stringify(input));
        assert.equal(lib.normalizeUrl(input), '', JSON.stringify(input));
    }
});

test('overlong input is rejected rather than silently truncated', () => {
    const input = 'http://localhost:8080/' + 'a'.repeat(lib.URL_MAX_LENGTH);
    assert.equal(lib.parseUrl(input), null);
    assert.equal(lib.normalizeUrl(input), '');
});

test('IPv6 hosts keep exactly one pair of brackets', () => {
    assert.equal(lib.normalizeUrl('http://[::1]:5500/'), 'http://[::1]:5500/');
    assert.equal(lib.buildWsEndpoint('http://[::1]:5500/'), 'ws://[::1]:5500/ws');
});

test('the websocket endpoint follows the scheme and path of the server', () => {
    assert.equal(lib.buildWsEndpoint('http://127.0.0.1:5500/'), 'ws://127.0.0.1:5500/ws');
    assert.equal(lib.buildWsEndpoint('https://example.com/'), 'wss://example.com/ws');
    assert.equal(lib.buildWsEndpoint('https://example.com/app/'), 'wss://example.com/app/ws');
    assert.equal(lib.buildWsEndpoint('http://127.0.0.1:5500'), 'ws://127.0.0.1:5500/ws');
    assert.equal(lib.buildWsEndpoint('not a url'), '');
});

test('default ports are not repeated', () => {
    assert.equal(lib.normalizeUrl('http://example.com:80/'), 'http://example.com/');
    assert.equal(lib.normalizeUrl('https://example.com:443/'), 'https://example.com/');
    assert.equal(lib.normalizeUrl('http://example.com:8080/'), 'http://example.com:8080/');
});

test('the proxy endpoint is derived from a validated page location', () => {
    assert.equal(
        lib.buildWsEndpointFromPage({ protocol: 'http:', host: '127.0.0.1:5500', pathname: '/' }),
        'ws://127.0.0.1:5500/ws'
    );
    assert.equal(
        lib.buildWsEndpointFromPage({ protocol: 'https:', host: 'example.com', pathname: '/app/index.php' }),
        'wss://example.com/app/index.php/ws'
    );
    assert.equal(
        lib.buildWsEndpointFromPage({ protocol: 'file:', host: '', pathname: '/x' }),
        ''
    );
    assert.equal(lib.buildWsEndpointFromPage(null), '');
});

test('the direct page guard matches only the configured application', () => {
    const config = lib.sanitizeConfig({
        enabled: true,
        proxySetup: false,
        actualUrl: 'http://localhost:8080/app',
        liveServerUrl: 'http://127.0.0.1:5500/'
    });

    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app'
    }), true);
    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/admin'
    }), true);
    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/application'
    }), false);
    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'http:', host: 'localhost:8081', pathname: '/app'
    }), false);
    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'https:', host: 'localhost:8080', pathname: '/app'
    }), false);
});

test('proxy mode fails closed without an explicit Live Server address', () => {
    const withoutAddress = lib.sanitizeConfig({ enabled: true, proxySetup: true });
    assert.equal(lib.isConfigUsable(withoutAddress), false);
    assert.equal(lib.pageMatchesConfig(withoutAddress, {
        protocol: 'http:', host: 'example.com', pathname: '/'
    }), false);

    const config = lib.sanitizeConfig({
        enabled: true,
        proxySetup: true,
        liveServerUrl: 'http://127.0.0.1:5500/'
    });
    assert.equal(lib.isConfigUsable(config), true);
    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'http:', host: '127.0.0.1:5500', pathname: '/'
    }), true);
    assert.equal(lib.pageMatchesConfig(config, {
        protocol: 'http:', host: 'example.com', pathname: '/'
    }), false);
});

test('a configuration is usable only when it can really work', () => {
    assert.equal(lib.isConfigUsable(lib.sanitizeConfig(null)), false);
    assert.equal(lib.isConfigUsable(lib.sanitizeConfig({ enabled: true, proxySetup: true })), false);
    assert.equal(lib.isConfigUsable(lib.sanitizeConfig({
        enabled: true,
        proxySetup: true,
        liveServerUrl: 'http://127.0.0.1:5500/'
    })), true);

    const direct = lib.sanitizeConfig({
        enabled: true,
        proxySetup: false,
        actualUrl: 'http://localhost:8080/',
        liveServerUrl: 'http://127.0.0.1:5500/'
    });
    assert.equal(lib.isConfigUsable(direct), true);
    assert.equal(lib.isConfigComplete(direct), true);

    const incomplete = lib.sanitizeConfig({
        enabled: true,
        proxySetup: false,
        actualUrl: 'http://localhost:8080/',
        liveServerUrl: 'javascript:alert(1)'
    });
    assert.equal(incomplete.liveServerUrl, '');
    assert.equal(lib.isConfigUsable(incomplete), false);
    assert.equal(lib.isConfigComplete(incomplete), false);
});

test('the storage key and message source are stable', () => {
    assert.equal(lib.STORAGE_KEY, 'live-reload-extension-new-setup-v2');
    assert.equal(lib.MESSAGE_SOURCE, 'live-server-web-extension');
});
