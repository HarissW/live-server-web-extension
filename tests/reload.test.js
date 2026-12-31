'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const configSource = fs.readFileSync(path.join(root, 'shared/config.js'), 'utf8');
const reloadSource = fs.readFileSync(path.join(root, 'reload.js'), 'utf8');

function createHarness(config, location, options = {}) {
    const sockets = [];
    const listeners = [];
    const timers = new Map();
    const configCallbacks = [];
    let nextTimer = 1;
    let reloadCount = 0;

    const windowObject = {
        location: {
            protocol: location.protocol,
            host: location.host,
            pathname: location.pathname,
            href: location.protocol + '//' + location.host + location.pathname,
            reload() { reloadCount += 1; }
        },
        sessionStorage: {
            values: new Map(),
            getItem(key) { return this.values.has(key) ? this.values.get(key) : null; },
            setItem(key, value) { this.values.set(key, String(value)); }
        }
    };

    function FakeWebSocket(endpoint) {
        this.endpoint = endpoint;
        this.readyState = 0;
        this.closed = false;
        sockets.push(this);
    }
    FakeWebSocket.prototype.close = function () {
        this.closed = true;
        this.readyState = 3;
    };
    FakeWebSocket.prototype.open = function () {
        this.readyState = 1;
        if (this.onopen) this.onopen();
    };
    FakeWebSocket.prototype.receive = function (data) {
        if (this.onmessage) this.onmessage({ data });
    };
    FakeWebSocket.prototype.serverClose = function () {
        this.readyState = 3;
        if (this.onclose) this.onclose();
    };

    const chrome = {
        runtime: {
            id: 'test-extension-id',
            lastError: null,
            onMessage: { addListener(listener) { listeners.push(listener); } },
            sendMessage(message, callback) {
                if (options.deferConfig) configCallbacks.push(callback);
                else callback(config);
            }
        }
    };

    function fakeSetTimeout(callback, delay) {
        const id = nextTimer++;
        timers.set(id, { callback, delay });
        return id;
    }
    function fakeClearTimeout(id) {
        timers.delete(id);
    }

    const sandbox = {
        window: windowObject,
        chrome,
        WebSocket: FakeWebSocket,
        document: options.document || { head: null },
        console: { error() {}, log() {} },
        URL,
        setTimeout: fakeSetTimeout,
        clearTimeout: fakeClearTimeout
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(configSource, sandbox, { filename: 'shared/config.js' });
    vm.runInContext(reloadSource, sandbox, { filename: 'reload.js' });

    assert.equal(listeners.length, 1);
    return {
        sockets,
        listeners,
        timers,
        window: windowObject,
        get reloadCount() { return reloadCount; },
        broadcast(message) { listeners[0](message); },
        respondConfig(value) {
            assert.equal(configCallbacks.length > 0, true, 'expected a pending config request');
            configCallbacks.shift()(value);
        },
        runNextTimer() {
            const entry = timers.entries().next();
            assert.equal(entry.done, false, 'expected a scheduled timer');
            const [id, timer] = entry.value;
            timers.delete(id);
            timer.callback();
            return timer.delay;
        }
    };
}

const directConfig = {
    enabled: true,
    proxySetup: false,
    actualUrl: 'http://localhost:8080/app',
    liveServerUrl: 'http://127.0.0.1:5500/'
};

function cssHarness(hrefs) {
    const inserted = [];
    const links = hrefs.map((href) => {
        const parentNode = {
            insertBefore(clone) { inserted.push(clone); },
            removeChild() {}
        };
        return {
            disabled: false,
            parentNode,
            nextSibling: null,
            type: '',
            media: '',
            getAttribute(name) { return name === 'href' ? href : null; }
        };
    });
    const document = {
        head: {},
        querySelectorAll() { return links; },
        createElement() {
            return {
                setAttribute(name, value) { this[name] = value; }
            };
        }
    };
    const harness = createHarness({ ok: true, config: directConfig }, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/'
    }, { document });
    return { harness, inserted };
}

test('a matching direct page opens the validated Live Server endpoint', () => {
    const harness = createHarness({ ok: true, config: directConfig }, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/index.html'
    });
    assert.equal(harness.sockets.length, 1);
    assert.equal(harness.sockets[0].endpoint, 'ws://127.0.0.1:5500/ws');

    harness.sockets[0].open();
    harness.sockets[0].receive('reload');
    assert.equal(harness.reloadCount, 1);
});

test('an unrelated page never opens a socket in direct mode', () => {
    const harness = createHarness({ ok: true, config: directConfig }, {
        protocol: 'http:', host: 'example.com', pathname: '/'
    });
    assert.equal(harness.sockets.length, 0);
    harness.broadcast({
        source: 'live-server-web-extension',
        req: 'live-server-config-updated',
        data: directConfig
    });
    assert.equal(harness.sockets.length, 0);
});

test('proxy mode fails closed when no Live Server address is configured', () => {
    const harness = createHarness({ ok: true, config: {
        enabled: true, proxySetup: true, liveServerUrl: ''
    } }, {
        protocol: 'http:', host: '127.0.0.1:5500', pathname: '/'
    });
    assert.equal(harness.sockets.length, 0);
});

test('proxy mode only connects to the configured Live Server origin', () => {
    const config = {
        enabled: true,
        proxySetup: true,
        liveServerUrl: 'http://127.0.0.1:5500/'
    };
    const matching = createHarness({ ok: true, config }, {
        protocol: 'http:', host: '127.0.0.1:5500', pathname: '/'
    });
    assert.equal(matching.sockets.length, 1);
    assert.equal(matching.sockets[0].endpoint, 'ws://127.0.0.1:5500/ws');

    const unrelated = createHarness({ ok: true, config }, {
        protocol: 'http:', host: 'example.com', pathname: '/'
    });
    assert.equal(unrelated.sockets.length, 0);
});

test('disabling the configuration closes the socket and stops reloads', () => {
    const harness = createHarness({ ok: true, config: directConfig }, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/'
    });
    const socket = harness.sockets[0];
    socket.open();
    harness.broadcast({
        source: 'live-server-web-extension',
        req: 'live-server-config-updated',
        data: { enabled: false, proxySetup: false }
    });
    assert.equal(socket.closed, true);
    socket.receive('reload');
    assert.equal(harness.reloadCount, 0);
});

test('a server close schedules one reconnect with the expected backoff', () => {
    const harness = createHarness({ ok: true, config: directConfig }, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/'
    });
    const first = harness.sockets[0];
    first.open();
    first.serverClose();
    assert.equal(harness.sockets.length, 1);
    assert.equal(harness.runNextTimer(), 1000);
    assert.equal(harness.sockets.length, 2);
    assert.equal(harness.sockets[1].endpoint, 'ws://127.0.0.1:5500/ws');
});

test('foreign messages and malformed server payloads are ignored', () => {
    const harness = createHarness({ ok: true, config: directConfig }, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/'
    });
    const socket = harness.sockets[0];
    socket.open();
    harness.broadcast({ source: 'another-extension', req: 'live-server-config-updated', data: { enabled: false } });
    socket.receive({ unexpected: true });
    socket.receive('not-a-command');
    assert.equal(harness.reloadCount, 0);
    assert.equal(socket.closed, false);
});

test('a stale configuration response cannot reopen a socket', () => {
    const harness = createHarness(null, {
        protocol: 'http:', host: 'localhost:8080', pathname: '/app/'
    }, { deferConfig: true });
    harness.broadcast({
        source: 'live-server-web-extension',
        req: 'live-server-config-updated',
        data: directConfig
    });
    assert.equal(harness.sockets.length, 1);
    harness.respondConfig({ ok: true, config: { enabled: false } });
    assert.equal(harness.sockets.length, 1);
    assert.equal(harness.sockets[0].closed, false);
});

test('CSS refresh is atomic when any stylesheet is cross-origin', () => {
    const { harness, inserted } = cssHarness([
        '/app/styles.css',
        'https://cdn.example.net/third-party.css'
    ]);
    harness.sockets[0].receive('refreshcss');
    assert.equal(inserted.length, 0);
    assert.equal(harness.reloadCount, 1);
});

test('CSS refresh clones only validated same-origin HTTP(S) stylesheets', () => {
    const { harness, inserted } = cssHarness([
        '/app/styles.css',
        'blob:http://localhost:8080/style-id'
    ]);
    harness.sockets[0].receive('refreshcss');
    assert.equal(inserted.length, 0);
    assert.equal(harness.reloadCount, 1);

    const credentials = cssHarness(['http://user:pass@localhost:8080/app/private.css']);
    credentials.harness.sockets[0].receive('refreshcss');
    assert.equal(credentials.inserted.length, 0);
    assert.equal(credentials.harness.reloadCount, 1);

    const valid = cssHarness(['/app/styles.css', '/app/print.css?media=screen']);
    valid.harness.sockets[0].receive('refreshcss');
    assert.equal(valid.inserted.length, 2);
    assert.equal(valid.harness.reloadCount, 0);
    assert.match(valid.inserted[0].href, /_=/);
});
