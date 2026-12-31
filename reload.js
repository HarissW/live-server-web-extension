/*
 * Live Server Web Extension - content script.
 *
 * The script is injected into HTTP(S) pages, but it does not read or transmit
 * page text and does not inject code into the page. It opens a WebSocket only after the
 * saved configuration has been validated and the current page matches the
 * configured server. Both setup modes use the explicitly configured Live
 * Server address. Its outgoing network traffic is limited to that WebSocket
 * handshake, reload commands from that server, and same-origin stylesheet
 * requests triggered by a CSS refresh.
 */
(function () {
    'use strict';

    if (typeof chrome === 'undefined' || !chrome.runtime || !chrome.runtime.id) return;
    if (!chrome.runtime.onMessage || !chrome.runtime.sendMessage) return;

    var lib = typeof window !== 'undefined' ? window.LiveServerWebExtension : null;
    if (!lib) {
        if (typeof console !== 'undefined' && console.error) {
            console.error('[Live Server] shared/config.js did not load.');
        }
        return;
    }

    var logWritten = false;
    var state = {
        enabled: false,
        config: null,
        endpoint: '',
        socket: null,
        connectTimer: null,
        reconnectTimer: null,
        retryTimer: null,
        reconnectAttempts: 0,
        generation: 0,
        requestSerial: 0
    };

    /* ------------------------------------------------------------------ *
     * Timers and sockets
     * ------------------------------------------------------------------ */

    function clearTimer(name) {
        if (state[name]) {
            clearTimeout(state[name]);
            state[name] = null;
        }
    }

    function closeSocket() {
        var socket = state.socket;
        state.socket = null;
        if (!socket) return;

        // Removing the handlers makes an intentional close different from a
        // network failure: it must not schedule a reconnect.
        try {
            socket.onopen = null;
            socket.onmessage = null;
            socket.onerror = null;
            socket.onclose = null;
        } catch (error) { /* ignore */ }

        try {
            socket.close();
        } catch (error) { /* ignore */ }
    }

    function shutdown() {
        state.enabled = false;
        clearTimer('connectTimer');
        clearTimer('reconnectTimer');
        clearTimer('retryTimer');
        closeSocket();
        state.endpoint = '';
        state.reconnectAttempts = 0;
    }

    function scheduleReconnect(endpoint) {
        if (!state.enabled || state.endpoint !== endpoint || state.reconnectTimer) return;

        var delay = Math.min(
            lib.RECONNECT_MAX_DELAY,
            lib.RECONNECT_BASE_DELAY * Math.pow(2, state.reconnectAttempts)
        );
        state.reconnectAttempts += 1;

        state.reconnectTimer = setTimeout(function () {
            state.reconnectTimer = null;
            if (state.enabled && state.endpoint === endpoint) connect(endpoint);
        }, delay);
    }

    function connect(endpoint) {
        if (!state.enabled || state.endpoint !== endpoint) return;

        clearTimer('connectTimer');
        clearTimer('reconnectTimer');
        closeSocket();

        var socket;
        try {
            socket = new WebSocket(endpoint);
        } catch (error) {
            scheduleReconnect(endpoint);
            return;
        }

        state.socket = socket;

        state.connectTimer = setTimeout(function () {
            state.connectTimer = null;
            if (state.socket !== socket) return;
            if (socket.readyState === 1) {
                // The open event may have been delayed; an open socket does
                // not need a reconnect timer.
                return;
            }
            // CONNECTING, CLOSING and CLOSED all need a fresh attempt. In
            // particular, do not wait forever for a close event that may
            // already have been queued before this timer ran.
            closeSocket();
            scheduleReconnect(endpoint);
        }, lib.WS_CONNECT_TIMEOUT);

        socket.onopen = function () {
            if (state.socket !== socket) return;
            clearTimer('connectTimer');
            state.reconnectAttempts = 0;
        };

        socket.onmessage = function (event) {
            if (state.socket !== socket) return;
            handleServerMessage(event && event.data);
        };

        socket.onclose = function () {
            if (state.socket !== socket) return;
            clearTimer('connectTimer');
            state.socket = null;
            // A close caused by closeSocket() has had its handlers removed.
            scheduleReconnect(endpoint);
        };

        socket.onerror = function () {
            // Browsers fire onclose after onerror. Reconnect there so a failed
            // connection cannot produce two competing sockets.
        };
    }

    /* ------------------------------------------------------------------ *
     * Configuration
     * ------------------------------------------------------------------ */

    function endpointFor(config) {
        // Both modes use the explicitly configured Live Server address. In
        // proxy mode the page must match that address before this is called;
        // this avoids opening a socket to an arbitrary visited website.
        return lib.buildWsEndpoint(config.liveServerUrl);
    }

    function clearConfigRetry() {
        clearTimer('retryTimer');
    }

    function applyConfig(rawConfig) {
        clearConfigRetry();
        var config = lib.sanitizeConfig(rawConfig);
        state.config = config;

        // In direct mode this check happens before opening a socket. This is
        // important: unrelated tabs must not reveal their origin to a live
        // server or open a connection to it.
        if (!config.enabled || !lib.isConfigUsable(config) || !lib.pageMatchesConfig(config, window.location)) {
            shutdown();
            return;
        }

        var endpoint = endpointFor(config);
        if (!endpoint) {
            shutdown();
            return;
        }

        if (state.enabled && state.endpoint === endpoint &&
            (state.socket || state.connectTimer || state.reconnectTimer)) {
            return; // keep the existing connection and its backoff state
        }

        state.enabled = true;
        state.endpoint = endpoint;
        state.reconnectAttempts = 0;
        connect(endpoint);
    }

    /* ------------------------------------------------------------------ *
     * Reload strategies
     * ------------------------------------------------------------------ */

    function logOnce() {
        if (logWritten) return;
        logWritten = true;
        if (typeof console !== 'undefined' && console.log) {
            console.log('Live reload active - Live Server Web Extension');
        }
    }

    /** Reload same-origin stylesheets without a full page reload when possible. */
    function refreshStylesheets() {
        if (typeof document === 'undefined' || !document.head || !document.createElement) return false;

        var links = document.querySelectorAll('link[rel~="stylesheet"]');
        if (!links || links.length === 0) return false;

        var pageUrl;
        try {
            pageUrl = new URL(window.location.href);
        } catch (error) {
            return false;
        }

        var pending = [];
        for (var i = 0; i < links.length; i++) {
            var link = links[i];
            var href = link.getAttribute('href');
            if (!href || link.disabled || !link.parentNode) continue;

            var stylesheetUrl;
            try {
                stylesheetUrl = new URL(href, pageUrl);
            } catch (error) {
                return false;
            }
            // Do not add a cache-busting parameter to a third-party CSS URL.
            // Validate every link before inserting anything, so a later
            // third-party link cannot cause a partial set of extra requests.
            if ((stylesheetUrl.protocol !== 'http:' && stylesheetUrl.protocol !== 'https:') ||
                stylesheetUrl.origin !== pageUrl.origin || stylesheetUrl.username ||
                stylesheetUrl.password) return false;
            stylesheetUrl.hash = '';
            pending.push({ link: link, url: stylesheetUrl });
        }

        if (pending.length === 0) return false;

        for (var j = 0; j < pending.length; j++) {
            var existing = pending[j].link;
            var baseHref = pending[j].url.href;
            var clone = document.createElement('link');
            clone.rel = 'stylesheet';
            if (existing.type) clone.type = existing.type;
            if (existing.media) clone.media = existing.media;
            clone.setAttribute('data-live-server-css', 'refresh');

            var separator = baseHref.indexOf('?') === -1 ? '?' : '&';
            clone.href = baseHref + separator + '_=' + Date.now().toString(36) + j;

            (function (original, newLink) {
                newLink.onerror = function () {
                    // Some routers reject query strings. A full reload is the
                    // safe fallback when the stylesheet cannot be refreshed.
                    window.location.reload();
                };
                newLink.onload = function () {
                    if (original.parentNode) original.parentNode.removeChild(original);
                };
            }(existing, clone));

            existing.parentNode.insertBefore(clone, existing.nextSibling);
        }

        return true;
    }

    function handleServerMessage(data) {
        if (!state.enabled || !state.config) return;
        if (typeof data !== 'string') return;

        var command = data.trim();
        if (command !== 'reload' && command !== 'refreshcss') return;
        if (!lib.pageMatchesConfig(state.config, window.location)) return;

        if (command === 'refreshcss') {
            try {
                if (refreshStylesheets()) {
                    logOnce();
                    return;
                }
            } catch (error) {
                // Fall through to a full reload.
            }
        }

        logOnce();
        window.location.reload();
    }

    /* ------------------------------------------------------------------ *
     * Messaging
     * ------------------------------------------------------------------ */

    function onMessage(message) {
        if (!lib.isPlainObject(message)) return;
        // Missing source is accepted only for messages from the previous
        // version of this extension during an in-place update.
        if (message.source && message.source !== lib.MESSAGE_SOURCE) return;
        if (message.req !== 'live-server-config-updated') return;

        state.generation += 1;
        applyConfig(message.data);
    }

    function scheduleConfigRetry(attempt, generation) {
        if (attempt >= 3 || generation !== state.generation) return;
        clearConfigRetry();
        state.retryTimer = setTimeout(function () {
            state.retryTimer = null;
            requestConfig(attempt + 1, generation);
        }, 400);
    }

    function requestConfig(attempt, generation) {
        if (generation !== state.generation) return;
        var serial = ++state.requestSerial;

        try {
            chrome.runtime.sendMessage({
                source: lib.MESSAGE_SOURCE,
                req: 'get-live-server-config'
            }, function (response) {
                try {
                    if (generation !== state.generation || serial !== state.requestSerial) return;
                    if (chrome.runtime.lastError) {
                        scheduleConfigRetry(attempt, generation);
                        return;
                    }

                    // Version 2.0.0 returned the configuration directly; 2.1.0
                    // wraps it in { ok: true, config: ... }.
                    if (response && response.ok === false) {
                        scheduleConfigRetry(attempt, generation);
                        return;
                    }
                    var config = response && response.ok === true ? response.config : response;
                    if (!lib.isPlainObject(config)) {
                        scheduleConfigRetry(attempt, generation);
                        return;
                    }
                    applyConfig(config);
                } catch (error) {
                    if (generation === state.generation && serial === state.requestSerial) {
                        scheduleConfigRetry(attempt, generation);
                    }
                }
            });
        } catch (error) {
            if (generation === state.generation && serial === state.requestSerial) {
                scheduleConfigRetry(attempt, generation);
            }
        }
    }

    try {
        chrome.runtime.onMessage.addListener(onMessage);
    } catch (error) {
        return;
    }

    requestConfig(0, state.generation);
}());
