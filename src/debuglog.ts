/* eslint-disable */
// TEMPORARY DIAGNOSTIC BUILD - not for commit. Records what the app does and ships it to the server log.
// On screen: a small "LOG" tab on the left edge. Tap it to see the last lines, send them, or clear them.
import { HTTP } from '@awesome-cordova-plugins/http/ngx';

const ENDPOINT = 'https://app.evidyapith.com/local/appdebuglog.php';
const KEY = '0b82ebc26f9e76bf409379d0';
const MAX_LINES = 1200;

const w: any = window;
if (!w.__diagLogInstalled) {
    w.__diagLogInstalled = true;

    const dev = (() => {
        try {
            let id = localStorage.getItem('__diag_id');
            if (!id) { id = Math.random().toString(36).slice(2, 8); localStorage.setItem('__diag_id', id); }
            return id;
        } catch (e) { return 'noid'; }
    })();
    const t0 = Date.now();
    const lines: string[] = [];
    let unsent: string[] = [];
    let panel: HTMLElement | null = null;
    let tab: HTMLElement | null = null;
    const nativeLog = console.log.bind(console);

    const redact = (s: string): string => String(s)
        .replace(/(tokenpluginfile\.php\/)[0-9a-f]{16,}/gi, '$1[token]')
        .replace(/([?&](?:wstoken|token|privatetoken|sesskey|key)=)[^&\s"']+/gi, '$1[x]');
    const short = (v: any, n = 220): string => {
        let s: string;
        try { s = typeof v === 'string' ? v : (v instanceof Error ? (v.name + ': ' + v.message + (v.stack ? '\n' + v.stack : '')) : JSON.stringify(v)); }
        catch (e) { s = String(v); }
        s = redact(s || '');
        return s.length > n ? s.slice(0, n) + '…' : s;
    };
    const stamp = (): string => {
        const d = Date.now() - t0;
        return String(Math.floor(d / 1000)).padStart(4, '0') + '.' + String(d % 1000).padStart(3, '0');
    };
    const log = (kind: string, msg: string): void => {
        if (/assets\/fonts\/|tokenpluginfile|overviewfiles|\/assets\/img/.test(msg)) { return; }
        const line = stamp() + ' ' + kind.padEnd(5) + ' ' + msg;
        lines.push(line); unsent.push(line);
        if (lines.length > MAX_LINES) { lines.shift(); }
        if (tab) { tab.textContent = 'LOG ' + lines.length; }
        if (panel && panel.style.display !== 'none') { render(); }
    };

    // ---- upload ----
    const send = (force = false): void => {
        if (!unsent.length && !force) { return; }
        const batch = unsent.splice(0, unsent.length);
        const body = batch.join('\n').slice(-60000);
        try {
            fetch(ENDPOINT + '?k=' + KEY + '&d=' + dev, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body })
                .catch(() => { unsent = batch.concat(unsent).slice(-MAX_LINES); });
        } catch (e) { /* ignore */ }
    };
    setInterval(() => send(), 5000);

    // ---- UI ----
    const render = (): void => {
        if (!panel) { return; }
        const pre = panel.querySelector('pre') as HTMLElement;
        pre.textContent = lines.slice(-120).join('\n');
        pre.scrollTop = pre.scrollHeight;
    };
    const buildUi = (): void => {
        if (!document.body || tab) { return; }
        tab = document.createElement('div');
        tab.textContent = 'LOG';
        tab.setAttribute('style', 'position:fixed;left:0;top:45%;z-index:2147483647;background:#c00;color:#fff;font:bold 11px sans-serif;padding:6px 5px;border-radius:0 6px 6px 0;opacity:.85');
        panel = document.createElement('div');
        panel.setAttribute('style', 'display:none;position:fixed;left:0;right:0;top:0;bottom:0;z-index:2147483647;background:#111;color:#cfc;font:10px monospace;padding:30px 4px 4px');
        panel.innerHTML = '<div style="position:absolute;top:2px;right:4px;font:bold 13px sans-serif;color:#fff"><span id="dl_send" style="padding:4px 8px;background:#06c;margin-right:6px">SEND</span><span id="dl_clear" style="padding:4px 8px;background:#555;margin-right:6px">CLEAR</span><span id="dl_close" style="padding:4px 8px;background:#c00">CLOSE</span></div><pre style="margin:0;height:100%;overflow:auto;white-space:pre-wrap;word-break:break-all"></pre>';
        document.body.appendChild(tab);
        document.body.appendChild(panel);
        tab.addEventListener('click', (e) => { e.stopPropagation(); panel!.style.display = 'block'; render(); }, true);
        (panel.querySelector('#dl_close') as HTMLElement).addEventListener('click', () => { panel!.style.display = 'none'; });
        (panel.querySelector('#dl_clear') as HTMLElement).addEventListener('click', () => { lines.length = 0; render(); });
        (panel.querySelector('#dl_send') as HTMLElement).addEventListener('click', () => { unsent = lines.slice(); send(true); log('diag', 'sent ' + lines.length + ' lines'); });
    };
    const ready = (): void => { try { buildUi(); } catch (e) { /* ignore */ } };
    if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', ready); } else { ready(); }
    setTimeout(ready, 3000);

    log('diag', 'logger start dev=' + dev + ' ua=' + navigator.userAgent.slice(-70));

    // ---- errors ----
    window.addEventListener('error', (e: any) => {
        if (e && e.target && e.target !== window && (e.target.src || e.target.href)) {
            log('RES', 'resource failed: ' + short(e.target.src || e.target.href));
        } else {
            log('ERR', short(e.message) + ' @' + short(e.filename) + ':' + e.lineno + (e.error && e.error.stack ? '\n' + short(e.error.stack, 600) : ''));
        }
    }, true);
    window.addEventListener('unhandledrejection', (e: any) => {
        log('REJ', short(e.reason && (e.reason.stack || e.reason.message) ? (e.reason.name + ': ' + e.reason.message + '\n' + e.reason.stack) : e.reason, 700));
    });
    document.addEventListener('deviceready', () => log('diag', 'deviceready'));

    // ---- console ----
    (['log', 'info', 'warn', 'error', 'debug'] as const).forEach((lvl) => {
        const orig = (console as any)[lvl].bind(console);
        (console as any)[lvl] = (...args: any[]) => {
            try { log('C:' + lvl[0], args.map((a) => short(a, 300)).join(' ').slice(0, 700)); } catch (e) { /* ignore */ }
            orig(...args);
        };
    });

    // ---- XHR / fetch (browser stack; own uploads are excluded) ----
    const xo = XMLHttpRequest.prototype.open;
    const xs = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (m: string, u: string, ...r: any[]): any {
        (this as any).__d = { m, u: String(u), n: 0 };
        return (xo as any).call(this, m, u, ...r);
    };
    XMLHttpRequest.prototype.send = function (b?: any): any {
        const d = (this as any).__d;
        if (d && d.u.indexOf('appdebuglog') < 0) {
            const t = Date.now();
            let fn = '';
            try { if (typeof b === 'string') { fn = (/wsfunction=([\w_]+)/.exec(b) || [])[1] || ''; } } catch (e) { /* ignore */ }
            log('XHR>', d.m + ' ' + short(d.u, 160) + (fn ? ' fn=' + fn : ''));
            this.addEventListener('loadend', () => log('XHR<', this.status + ' ' + (Date.now() - t) + 'ms ' + short(d.u, 90)));
            this.addEventListener('error', () => log('XHR!', 'error ' + short(d.u, 90)));
            this.addEventListener('timeout', () => log('XHR!', 'timeout ' + short(d.u, 90)));
        }
        return (xs as any).call(this, b);
    };
    const f0 = w.fetch ? w.fetch.bind(window) : null;
    if (f0) {
        w.fetch = (input: any, init?: any): Promise<Response> => {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (url.indexOf('appdebuglog') >= 0) { return f0(input, init); }
            const t = Date.now();
            log('FET>', short(url, 160));
            return f0(input, init).then((r: Response) => { log('FET<', r.status + ' ' + (Date.now() - t) + 'ms ' + short(url, 90)); return r; },
                (err: any) => { log('FET!', short(err, 200) + ' ' + short(url, 90)); throw err; });
        };
    }

    // ---- native HTTP plugin (what the app really uses for Moodle web services) ----
    try {
        const proto: any = (HTTP as any).prototype;
        ['sendRequest', 'post', 'get', 'put', 'patch', 'delete', 'head', 'downloadFile', 'uploadFile'].forEach((name) => {
            const orig = proto[name];
            if (typeof orig !== 'function') { return; }
            proto[name] = function (...a: any[]): any {
                const t = Date.now();
                let fn = '';
                try { const p = a[1] || {}; fn = p.wsfunction || (name === 'sendRequest' && a[1] && a[1].params && a[1].params.wsfunction) || ''; } catch (e) { /* ignore */ }
                log('NAT>', name + ' ' + short(a[0], 150) + (fn ? ' fn=' + fn : ''));
                const res = orig.apply(this, a);
                if (res && typeof res.then === 'function') {
                    res.then((r: any) => log('NAT<', (r && r.status) + ' ' + (Date.now() - t) + 'ms ' + short(a[0], 80)),
                        (e: any) => log('NAT!', short(e, 220) + ' ' + (Date.now() - t) + 'ms ' + short(a[0], 80)));
                }
                return res;
            };
        });
        log('diag', 'native http hooked');
    } catch (e) { log('diag', 'native http hook failed ' + short(e)); }

    // ---- taps, navigation, dialogs ----
    document.addEventListener('click', (e: any) => {
        try {
            const el = e.target && (e.target.closest ? (e.target.closest('ion-button,button,a,ion-item,ion-tab-button,ion-back-button,[role=button]') || e.target) : e.target);
            const txt = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('title') || '').trim().replace(/\s+/g, ' ').slice(0, 40);
            log('TAP', el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ' "' + txt + '"');
        } catch (err) { /* ignore */ }
    }, true);
    ['pushState', 'replaceState'].forEach((fnName) => {
        const o = (history as any)[fnName];
        (history as any)[fnName] = function (...a: any[]): any { log('NAV', fnName + ' ' + short(a[2], 150)); return o.apply(this, a); };
    });
    window.addEventListener('popstate', () => log('NAV', 'popstate ' + short(location.href, 150)));
    try {
        new MutationObserver((muts) => {
            muts.forEach((m) => {
                m.addedNodes.forEach((n: any) => {
                    const tag = n.tagName ? n.tagName.toLowerCase() : '';
                    if (/^ion-(modal|alert|loading|popover|action-sheet|toast)$/.test(tag)) {
                        log('DLG+', tag + ' ' + short((n.innerText || '').trim().replace(/\s+/g, ' '), 100));
                        if (tag === 'ion-modal') {
                            [400, 1500, 4000, 9000, 20000].forEach((ms) => setTimeout(() => {
                                try {
                                    const q = (sel: string): any => n.querySelector(sel);
                                    log('DOM', '+' + ms + 'ms modal text="' + short((n.innerText || '').replace(/\s+/g, ' ').trim(), 170) +
                                        '" spinner=' + !!q('ion-spinner') + ' form=' + !!q('form') + ' btn=' + !!q('ion-button[type=submit]') +
                                        ' inDoc=' + document.body.contains(n) + ' zone=' + (w.Zone ? w.Zone.current.name : 'none'));
                                } catch (err) { log('DOM', 'snapshot failed ' + short(err)); }
                            }, ms));
                        }
                    }
                });
                m.removedNodes.forEach((n: any) => {
                    const tag = n.tagName ? n.tagName.toLowerCase() : '';
                    if (/^ion-(modal|alert|loading|popover|action-sheet|toast)$/.test(tag)) { log('DLG-', tag); }
                });
            });
        }).observe(document.documentElement, { childList: true, subtree: true });
    } catch (e) { /* ignore */ }

    // ---- main-thread stall detector ----
    let last = Date.now();
    setInterval(() => {
        const now = Date.now();
        if (now - last > 2500) { log('STALL', 'main thread blocked ~' + (now - last) + 'ms'); }
        last = now;
    }, 500);
    document.addEventListener('visibilitychange', () => log('diag', 'visibility=' + document.visibilityState));
    window.addEventListener('online', () => log('diag', 'online'));
    window.addEventListener('offline', () => log('diag', 'offline'));
    void nativeLog;
}
