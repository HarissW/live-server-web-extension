/*
 * Live Server Web Extension - background script.
 *
 * Chrome/Edge/Brave/Opera run this file as a classic MV3 service worker;
 * Firefox runs the same file as an event page. The manifest loads
 * shared/config.js before this file in Firefox. In the service worker,
 * importScripts() loads it here instead.
 *
 * The background context only stores the user's configuration locally and
 * relays configuration messages. It never makes a network request and never
 * reads page content.
 */
(function (global) {
    'use strict';

    if (!global.LiveServerWebExtension && typeof importScripts === 'function') {
        try {
            importScripts('shared/config.js');
        } catch (error) {
            // The popup will report an unavailable extension if the package is
            // incomplete. Do not leave an unhandled exception in the worker.
        }
    }

    var lib = global.LiveServerWebExtension;
    if (!lib || typeof chrome === 'undefined' || !chrome.runtime || !chrome.storage) {
        if (typeof console !== 'undefined' && console.error) {
            console.error('[Live Server] The background script could not be initialized.');
        }
        return;
    }

    function emptyConfig() {
        return lib.sanitizeConfig(null);
    }

    function lastError() {
        // Reading lastError inside an API callback consumes Chrome's warning.
        return chrome.runtime.lastError;
    }

    function getStoredConfig() {
        return new Promise(function (resolve) {
            if (!chrome.storage.local) {
                resolve(null);
                return;
            }
            try {
                chrome.storage.local.get([lib.STORAGE_KEY], function (result) {
                    try {
                        if (lastError()) {
                            resolve(null);
                            return;
                        }
                        resolve(lib.sanitizeConfig(result ? result[lib.STORAGE_KEY] : null));
                    } catch (error) {
                        resolve(null);
                    }
                });
            } catch (error) {
                resolve(null);
            }
        });
    }

    function setStoredConfig(config) {
        return new Promise(function (resolve) {
            if (!chrome.storage.local) {
                resolve(false);
                return;
            }
            var payload = {};
            payload[lib.STORAGE_KEY] = lib.sanitizeConfig(config);
            try {
                chrome.storage.local.set(payload, function () {
                    resolve(!lastError());
                });
            } catch (error) {
                resolve(false);
            }
        });
    }

    function clearStoredConfig() {
        return new Promise(function (resolve) {
            if (!chrome.storage.local) {
                resolve(false);
                return;
            }
            try {
                chrome.storage.local.remove([lib.STORAGE_KEY], function () {
                    resolve(!lastError());
                });
            } catch (error) {
                resolve(false);
            }
        });
    }

    function respond(sendResponse, response) {
        try {
            sendResponse(response);
        } catch (error) {
            // The popup may have closed while an asynchronous storage operation
            // was in flight. There is no useful recovery in that case.
        }
    }

    function isExtensionPageSender(sender) {
        var url = sender && sender.url;
        return typeof url === 'string' && /^(chrome|moz)-extension:\/\//i.test(url);
    }

    function isTabSender(sender) {
        if (isExtensionPageSender(sender)) return false;
        if (sender && sender.tab && typeof sender.tab.id === 'number') return true;
        return !!(sender && typeof sender.url === 'string' && /^https?:\/\//i.test(sender.url));
    }

    function responseWithConfig(config) {
        // Version 2.0.0 expected these fields at the top level. Keeping them
        // in the response lets an old popup/content script survive an update
        // until its page is reloaded, without storing the legacy alias.
        return {
            ok: true,
            config: config,
            schema: config.schema,
            enabled: config.enabled,
            isEnable: config.enabled,
            proxySetup: config.proxySetup,
            actualUrl: config.actualUrl,
            liveServerUrl: config.liveServerUrl
        };
    }

    function messageData(config) {
        return {
            schema: config.schema,
            enabled: config.enabled,
            isEnable: config.enabled,
            proxySetup: config.proxySetup,
            actualUrl: config.actualUrl,
            liveServerUrl: config.liveServerUrl
        };
    }

    function broadcast(config) {
        if (!chrome.tabs || !chrome.tabs.query || !chrome.tabs.sendMessage) return;

        var message = {
            source: lib.MESSAGE_SOURCE,
            req: 'live-server-config-updated',
            data: messageData(config)
        };

        try {
            chrome.tabs.query({}, function (tabs) {
                if (lastError()) return;
                var list = Array.isArray(tabs) ? tabs : [];
                for (var i = 0; i < list.length; i++) {
                    var tab = list[i];
                    if (!tab || typeof tab.id !== 'number' || tab.id < 0) continue;
                    try {
                        chrome.tabs.sendMessage(tab.id, message, function () {
                            // A tab without a content script (chrome://, the
                            // store, a PDF, ...) reports an expected error.
                            void lastError();
                        });
                    } catch (error) {
                        // The tab may have closed between query and send.
                    }
                }
            });
        } catch (error) {
            // Broadcasting is best-effort; storage has already succeeded.
        }
    }

    function storageFailure(sendResponse) {
        respond(sendResponse, { ok: false, error: 'storage-unavailable' });
    }

    chrome.runtime.onMessage.addListener(function (message, sender, sendResponse) {
        if (!lib.isPlainObject(message)) return false;

        // onMessage is not onMessageExternal, but check the sender anyway:
        // this prevents a confused deputy if another context is ever added.
        if (!chrome.runtime.id || !sender) return false;
        // MessageSender.id is optional in some WebExtension implementations.
        // onMessage is not onMessageExternal, so an absent id is acceptable;
        // a present foreign id is always rejected.
        if (sender.id && sender.id !== chrome.runtime.id) return false;
        if (message.source && message.source !== lib.MESSAGE_SOURCE) return false;
        if ((message.req === 'set-live-server-config' || message.req === 'clear-live-server-config') &&
            isTabSender(sender)) return false;

        if (message.req === 'get-live-server-config') {
            getStoredConfig().then(function (config) {
                if (!config) {
                    storageFailure(sendResponse);
                    return;
                }
                respond(sendResponse, responseWithConfig(config));
            }).catch(function () {
                storageFailure(sendResponse);
            });
            return true;
        }

        if (message.req === 'set-live-server-config') {
            setStoredConfig(message.data).then(function (stored) {
                if (!stored) {
                    storageFailure(sendResponse);
                    return null;
                }
                return getStoredConfig().then(function (config) {
                    if (!config) {
                        storageFailure(sendResponse);
                        return;
                    }
                    broadcast(config);
                    respond(sendResponse, responseWithConfig(config));
                });
            }).catch(function () {
                storageFailure(sendResponse);
            });
            return true;
        }

        if (message.req === 'clear-live-server-config') {
            clearStoredConfig().then(function (cleared) {
                if (!cleared) {
                    storageFailure(sendResponse);
                    return;
                }
                var config = emptyConfig();
                broadcast(config);
                respond(sendResponse, responseWithConfig(config));
            }).catch(function () {
                storageFailure(sendResponse);
            });
            return true;
        }

        return false;
    });

    chrome.runtime.onInstalled.addListener(function (details) {
        if (details && details.reason === 'install') {
            // Start disabled. The default is the direct setup, just as in the
            // original popup when no saved configuration exists.
            setStoredConfig({
                enabled: false,
                proxySetup: false,
                actualUrl: '',
                liveServerUrl: ''
            }).catch(function () {
                // Installation defaults are best-effort; reads still fail closed.
            });
        } else if (details && details.reason === 'update') {
            // Migrate legacy `isEnable` and remove unknown stored properties.
            // A failed migration leaves the existing value untouched.
            getStoredConfig().then(function (config) {
                if (config) return setStoredConfig(config);
                return false;
            }).catch(function () {
                // onInstalled is best-effort; the next read still sanitizes.
            });
        }
    });
}(typeof globalThis !== 'undefined' ? globalThis : this));
