/*
 * Live Server Web Extension - popup logic.
 *
 * Values are validated and normalised by shared/config.js before they are
 * sent to the background script. The popup never persists raw input and never
 * inserts user input as HTML.
 */
(function () {
    'use strict';

    var lib = window.LiveServerWebExtension;
    if (!lib) {
        console.error('[Live Server] shared/config.js did not load.');
        return;
    }

    var liveReloadCheck = document.getElementById('liveReloadCheck');
    var noProxyCheckBox = document.getElementById('noProxyCheckBox');
    var actualServerAddress = document.getElementById('actualServer');
    var liveServerAddress = document.getElementById('liveServer');
    var submitBtn = document.getElementById('submitBtn');
    var clearBtn = document.getElementById('clearBtn');
    var serverSetupDiv = document.getElementById('serverSetup');
    var actualServerRow = document.getElementById('actualServerRow');
    var statusEl = document.getElementById('status');

    var savedSnapshot = null;
    var statusTimer = null;
    var requestInFlight = false;

    /* ------------------------------------------------------------------ *
     * UI helpers
     * ------------------------------------------------------------------ */

    function setStatus(message, isError) {
        if (!statusEl) return;

        statusEl.textContent = message || '';
        statusEl.className = 'status' + (message ? (isError ? ' status-error' : ' status-ok') : '');

        if (statusTimer) clearTimeout(statusTimer);
        if (message) {
            statusTimer = setTimeout(function () {
                statusEl.textContent = '';
                statusEl.className = 'status';
            }, 6000);
        }
    }

    function isDirectSetup() {
        // The checkbox says "I don't want proxy setup"; checking it selects
        // the direct setup, which needs both addresses.
        return noProxyCheckBox.checked;
    }

    function refreshSetupVisibility() {
        // The Live Server address is required in both modes. Only the Actual
        // Server address is specific to direct mode.
        serverSetupDiv.className = 'show';
        if (actualServerRow) actualServerRow.className = isDirectSetup() ? 'show' : 'hide';
    }

    function readForm() {
        return {
            enabled: liveReloadCheck.checked,
            proxySetup: !noProxyCheckBox.checked,
            actualUrl: actualServerAddress.value.trim(),
            liveServerUrl: liveServerAddress.value.trim()
        };
    }

    function snapshot() {
        return JSON.stringify(readForm());
    }

    function refreshDirtyState() {
        var dirty = savedSnapshot !== null && snapshot() !== savedSnapshot;
        submitBtn.classList.toggle('btn-highlight', dirty);
    }

    function setControlsDisabled(disabled) {
        var controls = [
            liveReloadCheck, noProxyCheckBox, actualServerAddress,
            liveServerAddress, submitBtn, clearBtn
        ];
        for (var i = 0; i < controls.length; i++) {
            if (controls[i]) controls[i].disabled = disabled;
        }
    }

    function applyConfigToForm(config) {
        if (!lib.isPlainObject(config)) return;
        var safe = lib.sanitizeConfig(config);

        liveReloadCheck.checked = safe.enabled;
        noProxyCheckBox.checked = !safe.proxySetup;
        actualServerAddress.value = safe.actualUrl;
        liveServerAddress.value = safe.liveServerUrl;
        refreshSetupVisibility();
    }

    function restoreSavedForm() {
        if (savedSnapshot === null) return;
        try {
            applyConfigToForm(JSON.parse(savedSnapshot));
        } catch (error) {
            // The snapshot is created by this file; this is only a safeguard.
        }
        refreshDirtyState();
    }

    /* ------------------------------------------------------------------ *
     * Validation
     * ------------------------------------------------------------------ */

    function validate(form) {
        var errors = [];

        // A disabled extension must be allowed to be switched off even when
        // the settings are incomplete.
        if (!form.enabled) return errors;

        // Both modes need an explicit Live Server address. This is also the
        // privacy boundary: the content script never chooses a socket target
        // from an arbitrary visited page.
        if (!form.liveServerUrl) {
            errors.push('Live Server Address is required.');
        } else if (!lib.parseUrl(form.liveServerUrl, { lenient: true })) {
            errors.push('Live Server Address must be a valid http:// or https:// URL.');
        } else if (!lib.buildWsEndpoint(form.liveServerUrl)) {
            errors.push('Live Server Address cannot be used as a WebSocket endpoint.');
        }

        if (form.proxySetup === false) {
            if (!form.actualUrl) {
                errors.push('Actual Server Address is required.');
            } else if (!lib.parseUrl(form.actualUrl, { lenient: true })) {
                errors.push('Actual Server Address must be a valid http:// or https:// URL.');
            }
        }

        return errors;
    }

    /* ------------------------------------------------------------------ *
     * Communication with the background script
     * ------------------------------------------------------------------ */

    function sendMessage(message, handler) {
        var completed = false;
        var timeout = setTimeout(function () {
            if (completed) return;
            completed = true;
            requestInFlight = false;
            setControlsDisabled(false);
            setStatus('The extension did not respond. Reopen the popup and try again.', true);
        }, 5000);

        function finish(response, isError) {
            if (completed) return;
            completed = true;
            clearTimeout(timeout);
            requestInFlight = false;
            setControlsDisabled(false);
            if (isError) {
                setStatus('The extension is busy. Reopen the popup and try again.', true);
                return;
            }
            handler(response);
        }

        try {
            chrome.runtime.sendMessage(message, function (response) {
                if (chrome.runtime.lastError) {
                    finish(null, true);
                    return;
                }
                finish(response, false);
            });
        } catch (error) {
            finish(null, true);
        }
    }

    function responseConfig(response) {
        if (!response || response.ok === false) return null;
        if (response.ok === true) return response.config;
        // Compatibility with the response shape used by version 2.0.0.
        return response;
    }

    function save(options) {
        options = options || {};
        if (requestInFlight) return;

        var form = readForm();
        var errors = validate(form);
        if (errors.length) {
            if (options.restore) restoreSavedForm();
            setStatus(errors.join(' '), true);
            return;
        }

        requestInFlight = true;
        setControlsDisabled(true);

        // Only a normalised copy is sent and stored.
        var payload = lib.sanitizeConfig(form);
        sendMessage({ source: lib.MESSAGE_SOURCE, req: 'set-live-server-config', data: payload }, function (response) {
            if (!response || response.ok !== true || !lib.isPlainObject(response.config)) {
                setStatus('The settings could not be saved.', true);
                return;
            }

            applyConfigToForm(response.config);
            savedSnapshot = snapshot();
            refreshDirtyState();
            setStatus('Settings saved on this browser only.', false);
        });
    }

    function loadConfig() {
        requestInFlight = true;
        setControlsDisabled(true);
        sendMessage({ source: lib.MESSAGE_SOURCE, req: 'get-live-server-config' }, function (response) {
            var config = responseConfig(response);
            if (!lib.isPlainObject(config)) {
                setStatus('The saved settings could not be read.', true);
                return;
            }

            applyConfigToForm(config);
            savedSnapshot = snapshot();
            refreshDirtyState();
        });
    }

    function clearSettings() {
        if (requestInFlight) return;
        requestInFlight = true;
        setControlsDisabled(true);

        sendMessage({ source: lib.MESSAGE_SOURCE, req: 'clear-live-server-config' }, function (response) {
            if (!response || response.ok !== true || !lib.isPlainObject(response.config)) {
                setStatus('The saved settings could not be cleared.', true);
                return;
            }

            applyConfigToForm(response.config);
            savedSnapshot = snapshot();
            refreshDirtyState();
            setStatus('Saved settings cleared.', false);
        });
    }

    /* ------------------------------------------------------------------ *
     * Events
     * ------------------------------------------------------------------ */

    liveReloadCheck.addEventListener('change', function () {
        save({ restore: true });
    });

    noProxyCheckBox.addEventListener('change', function () {
        refreshSetupVisibility();
        save({ restore: true });
    });

    submitBtn.addEventListener('click', function () {
        save();
    });

    clearBtn.addEventListener('click', clearSettings);

    actualServerAddress.addEventListener('input', refreshDirtyState);
    liveServerAddress.addEventListener('input', refreshDirtyState);

    // The script is loaded at the end of <body>: the DOM is already parsed.
    loadConfig();
}());
