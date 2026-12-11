'use strict';

// ── The texts of the app (langs/en.js) ────────────────────────────────────────
// t('key')            → the text
// tf('key', a, b, …) → text with placeholders {0}, {1}, …
const t = (key) => LANG[key] ?? key;
const tf = (key, ...args) => {
    let s = LANG[key] ?? key;
    args.forEach((a, i) => {
        s = s.replaceAll(`{${i}}`, a);
    });
    return s;
};

// The language of the texts: names from OpenStreetMap and Nominatim are asked
// for in it, too
const TEXT_LANG = 'en';

// ── Fill in everything in the page that carries a text key ────────────────────
//   data-i18n="key"              the element's text
//   data-i18n-title="key"        its tooltip and its name for screen readers
//   data-i18n-placeholder="key"  the hint inside an input
function applyI18n() {
    document.querySelectorAll('[data-i18n]').forEach((el) => {
        el.textContent = t(el.dataset.i18n);
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
        const text = t(el.dataset.i18nTitle);
        el.title = text;
        el.setAttribute('aria-label', text);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
        el.placeholder = t(el.dataset.i18nPlaceholder);
    });
}
