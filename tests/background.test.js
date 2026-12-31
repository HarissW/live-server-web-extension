'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const configSource = fs.readFileSync(path.join(root, 'shared/config.js'), 'utf8');
const backgroundSource = fs.readFileSync(path.join(root, 'background.js'), 'utf8');
const storageKey = 'live-reload-extension-new-setup-v2';
const extensionId = 'test-extension-id';

function wait(ms = 15) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function createHarness(options = {}) {
    const data = { ...(options.data || {}) };
    const messageListeners = [];
    const installedListeners = [];
    const sentMessages = [];
    const chrome = {
        runtime: {
            id: extensionId,
            lastError: null,
            onMessage: { addListener(listener) { messageListeners.push(listener); } },
            onInstalled: { addListener(listener) { installedListeners.push(listener); } }
        },
        storage: {
            local: {
                get(keys, callback) {
                    setTimeout(() => {
                        chrome.runtime.lastError = options.getError || null;
                        const result = {};
                        for (const key of keys) {
                            if (Object.hasOwn(data, key)) result[key] = data[key];
                        }
                        callback(result);
                        chrome.runtime.lastError = null;
                    }, 0);
                },
                set(payload, callback) {
                    setTimeout(() => {
                        chrome.runtime.lastError = options.setError || null;
                        if (!options.setError) Object.assign(data, payload);
                        callback();
                        chrome.runtime.lastError = null;
                    }, 0);
                },
                remove(keys, callback) {
                    setTimeout(() => {
                        chrome.runtime.lastError = options.removeError || null;
                        if (!options.removeError) {
                            for (const key of keys) delete data[key];
                        }
                        callback();
                        chrome.runtime.lastError = null;
                    }, 0);
                }
            }
        },
        tabs: {
            query(query, callback) {
                setTimeout(() => {
                    chrome.runtime.lastError = null;
                    callback([{ id: 1 }, { id: 2 }, { id: -1 }, null]);
                }, 0);
            },
            sendMessage(tabId, message, callback) {
                sentMessages.push({ tabId, message });
                if (callback) {
                    setTimeout(() => {
                        chrome.runtime.lastError = null;
                        callback();
                    }, 0);
                }
            }
        }
    };

    const sandbox = {
        chrome,
        console: { error() {}, log() {} },
        URL,
        Promise,
        setTimeout,
        clearTimeout
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(configSource, sandbox, { filename: 'shared/config.js' });
    vm.runInContext(backgroundSource, sandbox, { filename: 'background.js' });

    assert.equal(messageListeners.length, 1);
    assert.equal(installedListeners.length, 1);

    function dispatch(message, sender = { id: extensionId }) {
        return new Promise((resolve, reject) => {
            const returned = messageListeners[0](message, sender, resolve);
            if (returned !== true) reject(new Error('Expected an asynchronous response'));
        });
    }

    return { chrome, data, sentMessages, messageListeners, installedListeners, dispatch };
}

test('get returns a sanitized local configuration', async () => {
    const harness = createHarness({
        data: {
            [storageKey]: {
                isEnable: true,
                proxySetup: false,
                actualUrl: 'localhost:8080',
                liveServerUrl: '127.0.0.1:5500',
                unexpected: 'discard me'
            }
        }
    });
    const response = await harness.dispatch({ source: 'live-server-web-extension', req: 'get-live-server-config' });
    assert.equal(response.ok, true);
    assert.equal(response.config.enabled, true);
    assert.equal(response.config.actualUrl, 'http://localhost:8080/');
    assert.equal(response.config.liveServerUrl, 'http://127.0.0.1:5500/');
    assert.equal(response.enabled, true);
    assert.equal(response.isEnable, true);
    assert.equal(response.actualUrl, 'http://localhost:8080/');
    assert.equal(Object.hasOwn(response.config, 'unexpected'), false);
});

test('set validates before storage and broadcasts only the sanitized value', async () => {
    const harness = createHarness();
    const response = await harness.dispatch({
        source: 'live-server-web-extension',
        req: 'set-live-server-config',
        data: {
            enabled: true,
            proxySetup: false,
            actualUrl: 'localhost:8080',
            liveServerUrl: '127.0.0.1:5500',
            credentials: 'must not be stored'
        }
    });
    assert.equal(response.ok, true);
    assert.equal(harness.data[storageKey].actualUrl, 'http://localhost:8080/');
    assert.equal(Object.hasOwn(harness.data[storageKey], 'credentials'), false);

    await wait();
    assert.equal(harness.sentMessages.length, 2);
    for (const sent of harness.sentMessages) {
        assert.equal(sent.message.source, 'live-server-web-extension');
        assert.equal(sent.message.req, 'live-server-config-updated');
        assert.equal(sent.message.data.actualUrl, 'http://localhost:8080/');
        assert.equal(sent.message.data.isEnable, true);
        assert.equal(Object.hasOwn(sent.message.data, 'credentials'), false);
    }
});

test('messages from another extension id or with a foreign source are ignored', () => {
    const harness = createHarness();
    let called = false;
    const listener = harness.messageListeners[0];
    const returned = listener(
        { source: 'live-server-web-extension', req: 'get-live-server-config' },
        { id: 'another-extension' },
        () => { called = true; }
    );
    assert.equal(returned, false);
    assert.equal(called, false);

    const foreign = listener(
        { source: 'another-extension', req: 'get-live-server-config' },
        { id: extensionId },
        () => { called = true; }
    );
    assert.equal(foreign, false);
    assert.equal(called, false);
});

test('an absent optional sender id remains compatible with internal messages', async () => {
    const harness = createHarness();
    const response = await harness.dispatch(
        { source: 'live-server-web-extension', req: 'get-live-server-config' },
        { url: 'moz-extension://test-extension-id/popup/popup.html' }
    );
    assert.equal(response.ok, true);
    assert.equal(response.config.enabled, false);
});

test('a content script cannot replace or clear the saved configuration', () => {
    const harness = createHarness();
    let called = false;
    const returned = harness.messageListeners[0](
        { source: 'live-server-web-extension', req: 'set-live-server-config', data: { enabled: true } },
        { id: extensionId, tab: { id: 1 }, url: 'http://localhost:8080/' },
        () => { called = true; }
    );
    assert.equal(returned, false);
    assert.equal(called, false);
    assert.equal(Object.hasOwn(harness.data, storageKey), false);
});

test('clear removes the value and reports a disabled configuration', async () => {
    const harness = createHarness({ data: { [storageKey]: { enabled: true } } });
    const response = await harness.dispatch({
        source: 'live-server-web-extension', req: 'clear-live-server-config'
    });
    assert.equal(response.ok, true);
    assert.equal(response.config.enabled, false);
    assert.equal(Object.hasOwn(harness.data, storageKey), false);
    await wait();
    assert.equal(harness.sentMessages.length, 2);
    assert.equal(harness.sentMessages[0].message.data.enabled, false);
});

test('a failed clear is reported and does not broadcast a false success', async () => {
    const harness = createHarness({
        data: { [storageKey]: { enabled: true } },
        removeError: new Error('storage unavailable')
    });
    const response = await harness.dispatch({
        source: 'live-server-web-extension', req: 'clear-live-server-config'
    });
    assert.equal(response.ok, false);
    assert.equal(Object.hasOwn(harness.data, storageKey), true);
    await wait();
    assert.equal(harness.sentMessages.length, 0);
});

test('installation starts disabled in direct mode', async () => {
    const harness = createHarness();
    harness.installedListeners[0]({ reason: 'install' });
    await wait();
    assert.equal(harness.data[storageKey].enabled, false);
    assert.equal(harness.data[storageKey].proxySetup, false);
});

test('update migrates legacy settings and removes unknown properties', async () => {
    const harness = createHarness({
        data: {
            [storageKey]: {
                isEnable: true,
                proxySetup: false,
                actualUrl: 'localhost:8080',
                liveServerUrl: '127.0.0.1:5500',
                unknown: 'remove me'
            }
        }
    });
    harness.installedListeners[0]({ reason: 'update' });
    await wait(25);
    assert.equal(harness.data[storageKey].enabled, true);
    assert.equal(harness.data[storageKey].actualUrl, 'http://localhost:8080/');
    assert.equal(Object.hasOwn(harness.data[storageKey], 'unknown'), false);
});
