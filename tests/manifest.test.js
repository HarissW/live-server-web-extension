'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const packageJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

function extensionPath(relativePath) {
    return path.resolve(root, relativePath.replace(/^\.\//, ''));
}

test('the manifest is a valid MV3 cross-browser declaration', () => {
    assert.equal(manifest.manifest_version, 3);
    assert.equal(manifest.version, packageJson.version);
    assert.equal(manifest.background.service_worker, 'background.js');
    assert.deepEqual(manifest.background.scripts, ['shared/config.js', 'background.js']);
    assert.ok(!manifest.background.type || manifest.background.type === 'classic');
    assert.equal(manifest.minimum_chrome_version, '121');
    assert.ok(manifest.browser_specific_settings.gecko.id);
    assert.deepEqual(
        manifest.browser_specific_settings.gecko.data_collection_permissions.required,
        ['browsingActivity']
    );
});

test('the content script loads shared validation before reload logic', () => {
    assert.equal(manifest.content_scripts.length, 1);
    const contentScript = manifest.content_scripts[0];
    assert.deepEqual(contentScript.js, ['shared/config.js', 'reload.js']);
    assert.deepEqual(contentScript.matches, ['http://*/*', 'https://*/*']);
    assert.equal(contentScript.all_frames, false);
    assert.equal(contentScript.run_at, 'document_idle');
});

test('permissions are limited to local storage and no broad host grant is duplicated', () => {
    assert.deepEqual(manifest.permissions, ['storage']);
    assert.equal(Object.hasOwn(manifest, 'host_permissions'), false);
    assert.equal(Object.hasOwn(manifest, 'optional_host_permissions'), false);
});

test('the extension page CSP does not allow inline or remote code', () => {
    const policy = manifest.content_security_policy.extension_pages;
    assert.equal(typeof policy, 'string');
    assert.match(policy, /script-src 'self'/);
    assert.match(policy, /object-src 'none'/);
    assert.match(policy, /base-uri 'none'/);
    assert.match(policy, /form-action 'none'/);
    // Firefox applies the extension CSP to content scripts. The application
    // still permits only the explicitly configured WebSocket endpoint.
    assert.match(policy, /connect-src 'self' ws: wss:/);
    assert.doesNotMatch(policy, /unsafe-inline|unsafe-eval|https?:/);
});

test('all manifest resource paths exist and stay inside the extension', () => {
    const resources = [
        manifest.action.default_popup,
        manifest.background.service_worker,
        ...manifest.background.scripts,
        ...manifest.content_scripts.flatMap((entry) => entry.js),
        ...Object.values(manifest.icons),
        ...Object.values(manifest.action.default_icon)
    ];
    for (const resource of resources) {
        const resolved = extensionPath(resource);
        assert.ok(resolved.startsWith(root + path.sep), resource);
        assert.ok(fs.existsSync(resolved), resource);
    }
});

test('all declared icons are readable PNG files with their declared dimensions', () => {
    for (const [size, relativePath] of Object.entries(manifest.icons)) {
        const data = fs.readFileSync(extensionPath(relativePath));
        assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', relativePath);
        assert.equal(data.readUInt32BE(16), Number(size), relativePath + ' width');
        assert.equal(data.readUInt32BE(20), Number(size), relativePath + ' height');
    }
});

test('the popup uses external scripts, safe links and accessible status markup', () => {
    const html = fs.readFileSync(path.join(root, 'popup/popup.html'), 'utf8');
    assert.ok(html.indexOf('../shared/config.js') < html.indexOf('./popup.js'));
    assert.doesNotMatch(html, /X-UA-Compatible|<div><\/div>|<script(?![^>]*\bsrc=)/i);
    assert.match(html, /role="status"/);
    assert.match(html, /aria-live="polite"/);
    for (const match of html.matchAll(/<a\b[^>]*>/gi)) {
        assert.match(match[0], /rel="[^"]*noopener[^"]*"/i, match[0]);
        assert.match(match[0], /rel="[^"]*noreferrer[^"]*"/i, match[0]);
    }
});

test('the popup stylesheet includes keyboard, dark-mode and OS accessibility support', () => {
    const css = fs.readFileSync(path.join(root, 'popup/css/style.css'), 'utf8') +
        fs.readFileSync(path.join(root, 'popup/css/button.css'), 'utf8');
    assert.match(css, /:focus-visible/);
    assert.match(css, /prefers-color-scheme: dark/);
    assert.match(css, /prefers-reduced-motion: reduce/);
    assert.match(css, /forced-colors: active/);
    assert.doesNotMatch(css, /outline:\s*none/);
});
