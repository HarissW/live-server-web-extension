/*
 * Live Server Web Extension - shared helpers.
 *
 * This file is loaded in the popup, in content scripts and in the background
 * context. It is dependency free and deliberately uses only ES5 syntax plus
 * the standard URL constructor.
 *
 * Everything in here is about validation and normalisation: user input is
 * never trusted and is never used to build a network endpoint before it has
 * been checked.
 */
(function (global, factory) {
    'use strict';

    var api = factory();

    if (global) {
        global.LiveServerWebExtension = api;
    }

    // Node.js is used only by the tests. The browser build never needs CommonJS.
    if (typeof module === 'object' && module !== null && typeof module.exports === 'object') {
        module.exports = api;
    }
}(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : null, function () {
    'use strict';

    var STORAGE_KEY = 'live-reload-extension-new-setup-v2';
    var MESSAGE_SOURCE = 'live-server-web-extension';
    var SCHEMA_VERSION = 2;

    var URL_MAX_LENGTH = 2048;
    var HOST_MAX_LENGTH = 253;

    var ALLOWED_PROTOCOLS = { 'http:': true, 'https:': true };
    var BLOCKED_SCHEMES = {
        'about:': true,
        'blob:': true,
        'chrome:': true,
        'chrome-extension:': true,
        'data:': true,
        'file:': true,
        'filesystem:': true,
        'ftp:': true,
        'javascript:': true,
        'moz-extension:': true,
        'view-source:': true,
        'vbscript:': true,
        'ws:': true,
        'wss:': true
    };

    var WS_CONNECT_TIMEOUT = 8000;
    var RECONNECT_BASE_DELAY = 1000;
    var RECONNECT_MAX_DELAY = 15000;

    var hasOwn = Object.prototype.hasOwnProperty;

    function ownValue(object, key) {
        return hasOwn.call(object, key) ? object[key] : undefined;
    }

    function isPlainObject(value) {
        if (value === null || typeof value !== 'object') return false;
        try {
            var proto = Object.getPrototypeOf(value);
            if (proto === null || proto === Object.prototype) return true;

            // WebExtension messages can be structured-cloned between realms.
            // Accept another realm's Object.prototype, but still reject arrays,
            // dates, class instances and objects with a custom prototype.
            if (Object.prototype.toString.call(value) !== '[object Object]') return false;
            if (Object.getPrototypeOf(proto) !== null) return false;
            return hasOwn.call(proto, 'constructor') &&
                typeof proto.constructor === 'function' && proto.constructor.name === 'Object';
        } catch (error) {
            // A Proxy or a revoked object must never be able to break a message
            // handler. Treat it as untrusted input instead.
            return false;
        }
    }

    function hasUnsafeCharacters(value) {
        // Do not silently remove controls: doing so can turn an ambiguous value
        // into a different URL. Reject the complete value instead.
        return /[\u0000-\u001F\u007F-\u009F\u2028\u2029\uFEFF]/.test(value);
    }

    function stripUnsafeCharacters(value) {
        if (typeof value !== 'string') return '';
        return value.replace(/[\u0000-\u001F\u007F-\u009F\u2028\u2029\uFEFF]/g, '');
    }

    function toText(value, maxLength) {
        if (typeof value !== 'string') return '';
        // Silently truncating a URL can change its meaning. Reject it instead.
        if (value.length > maxLength) return '';
        return value;
    }

    function tryCreateUrl(value) {
        try {
            return new URL(value);
        } catch (error) {
            return null;
        }
    }

    function schemeOf(value) {
        var match = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(value);
        return match ? match[1].toLowerCase() + ':' : '';
    }

    function looksLikeHostAndPort(value) {
        // `localhost:8080`, `example.com:8080` and `[::1]:5500` are useful
        // shorthand, but `javascript:alert(1)` is not. The blocked-scheme
        // check below keeps the shorthand from hiding a dangerous scheme.
        return /^[^\/?#@]+:\d+(?:[\/?#]|$)/.test(value);
    }

    /**
     * Parse a user supplied URL.
     *
     * Only http: and https: are accepted. Credentials are refused. With
     * `lenient`, a missing scheme is assumed to be http://; an explicit
     * dangerous scheme is never reinterpreted as a host name.
     */
    function parseUrl(raw, options) {
        var lenient = !!(options && options.lenient);
        var text = toText(raw, URL_MAX_LENGTH);
        if (!text || hasUnsafeCharacters(text)) return null;
        var value = text.trim();
        if (!value) return null;

        var scheme = schemeOf(value);
        var candidate = value;

        if (value.indexOf('\\') !== -1 || value.charAt(0) === '/') return null;

        if (scheme === 'http:' || scheme === 'https:') {
            // Do not let the URL parser interpret forms such as `http:8080`
            // as an IPv4 address. Require the conventional `http(s)://` form.
            if (!/^https?:\/\/[^\/?#]/i.test(value)) return null;
        } else if (scheme) {
            // A host:port shorthand is allowed only in lenient mode and only
            // when it is not an explicitly blocked scheme.
            if (!lenient || BLOCKED_SCHEMES[scheme] || !looksLikeHostAndPort(value)) return null;
            candidate = 'http://' + value;
        } else if (lenient) {
            candidate = 'http://' + value;
        }

        var url = tryCreateUrl(candidate);
        if (!url) return null;
        if (!ALLOWED_PROTOCOLS[url.protocol]) return null;
        if (!url.hostname || url.hostname.length > HOST_MAX_LENGTH) return null;
        if (url.username !== '' || url.password !== '') return null;

        return url;
    }

    function formatHost(hostname) {
        // URL.hostname includes brackets for IPv6 in the standard URL
        // implementation. Do not add a second pair of brackets.
        if (hostname.charAt(0) === '[' && hostname.charAt(hostname.length - 1) === ']') {
            return hostname;
        }
        return hostname.indexOf(':') !== -1 ? '[' + hostname + ']' : hostname;
    }

    function formatPort(url) {
        if (!url.port) return '';
        var defaultPort = url.protocol === 'http:' ? '80' : '443';
        return url.port === defaultPort ? '' : ':' + url.port;
    }

    function withTrailingSlash(path) {
        if (!path) return '/';
        return path.charAt(path.length - 1) === '/' ? path : path + '/';
    }

    /** Return a safe http(s) URL without query, fragment or credentials. */
    function normalizeUrl(raw) {
        var url = parseUrl(raw, { lenient: true });
        if (!url) return '';

        var result = url.protocol + '//' + formatHost(url.hostname) + formatPort(url);
        return result + withTrailingSlash(url.pathname);
    }

    /** http://127.0.0.1:5500/ -> ws://127.0.0.1:5500/ws */
    function buildWsEndpoint(serverUrl) {
        var url = parseUrl(serverUrl, { lenient: true });
        if (!url) return '';

        var scheme = url.protocol === 'https:' ? 'wss:' : 'ws:';
        return scheme + '//' + formatHost(url.hostname) + formatPort(url) + withTrailingSlash(url.pathname) + 'ws';
    }

    /** Build a same-origin endpoint from a browser Location-like object. */
    function currentPageUrl(pageLocation) {
        if (!pageLocation) return '';
        var protocol = pageLocation.protocol;
        if (protocol !== 'http:' && protocol !== 'https:') return '';
        if (!pageLocation.host) return '';

        var candidate = protocol + '//' + pageLocation.host + (pageLocation.pathname || '/');
        var url = parseUrl(candidate);
        if (!url) return '';

        // url.host already contains IPv6 brackets and a non-default port.
        return url.protocol + '//' + url.host + url.pathname;
    }

    function buildWsEndpointFromPage(pageLocation) {
        var pageUrl = currentPageUrl(pageLocation);
        if (!pageUrl) return '';
        return buildWsEndpoint(pageUrl);
    }

    /* ------------------------------------------------------------------ *
     * Configuration
     * ------------------------------------------------------------------ */

    /**
     * Return a safe, normalised copy of a configuration object.
     *
     * `isEnable` is accepted as a read-only migration alias for the property
     * used by version 2.0.0. Unknown keys are dropped and every URL is
     * validated before anything is stored or used.
     */
    function sanitizeConfig(raw) {
        var input = isPlainObject(raw) ? raw : {};

        try {
            var enabled = ownValue(input, 'enabled') === true ||
                (!hasOwn.call(input, 'enabled') && ownValue(input, 'isEnable') === true);

            return {
                schema: SCHEMA_VERSION,
                enabled: enabled,
                proxySetup: ownValue(input, 'proxySetup') === true,
                actualUrl: normalizeUrl(ownValue(input, 'actualUrl')),
                liveServerUrl: normalizeUrl(ownValue(input, 'liveServerUrl'))
            };
        } catch (error) {
            // A getter or a hostile Proxy must fail closed, never partially
            // populate a configuration.
            return {
                schema: SCHEMA_VERSION,
                enabled: false,
                proxySetup: false,
                actualUrl: '',
                liveServerUrl: ''
            };
        }
    }

    function isConfigUsable(config) {
        if (!isPlainObject(config)) return false;
        var safe = sanitizeConfig(config);
        if (!safe.enabled) return false;
        if (safe.proxySetup) {
            // Fail closed: a proxy connection without an explicit Live Server
            // address could otherwise be opened from every visited site.
            return !!safe.liveServerUrl && !!buildWsEndpoint(safe.liveServerUrl);
        }
        return !!safe.actualUrl && !!safe.liveServerUrl && !!buildWsEndpoint(safe.liveServerUrl);
    }

    function isConfigComplete(config) {
        if (!isPlainObject(config)) return false;
        var safe = sanitizeConfig(config);
        return !!safe.actualUrl && !!safe.liveServerUrl;
    }

    /** True when a page is allowed to use the configured reload channel. */
    function pageMatchesConfig(config, pageLocation) {
        if (!isPlainObject(config)) return false;
        var safe = sanitizeConfig(config);
        if (!safe.enabled) return false;
        var current = currentPageUrl(pageLocation);
        if (!current) return false;

        if (safe.proxySetup === true) {
            // Proxy mode is restricted to the explicitly configured Live
            // Server address. With no address, it does not connect anywhere.
            if (!safe.liveServerUrl) return false;
            return withTrailingSlash(current).indexOf(safe.liveServerUrl) === 0;
        }

        if (!safe.actualUrl) return false;
        return withTrailingSlash(current).indexOf(safe.actualUrl) === 0;
    }

    return {
        STORAGE_KEY: STORAGE_KEY,
        MESSAGE_SOURCE: MESSAGE_SOURCE,
        SCHEMA_VERSION: SCHEMA_VERSION,
        URL_MAX_LENGTH: URL_MAX_LENGTH,
        WS_CONNECT_TIMEOUT: WS_CONNECT_TIMEOUT,
        RECONNECT_BASE_DELAY: RECONNECT_BASE_DELAY,
        RECONNECT_MAX_DELAY: RECONNECT_MAX_DELAY,

        isPlainObject: isPlainObject,
        hasUnsafeCharacters: hasUnsafeCharacters,
        stripUnsafeCharacters: stripUnsafeCharacters,
        parseUrl: parseUrl,
        normalizeUrl: normalizeUrl,
        buildWsEndpoint: buildWsEndpoint,
        buildWsEndpointFromPage: buildWsEndpointFromPage,
        currentPageUrl: currentPageUrl,
        withTrailingSlash: withTrailingSlash,
        sanitizeConfig: sanitizeConfig,
        isConfigUsable: isConfigUsable,
        isConfigComplete: isConfigComplete,
        pageMatchesConfig: pageMatchesConfig
    };
}));
