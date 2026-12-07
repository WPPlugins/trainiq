/*
 * Trainiq snippets: what a school's own website shows about its courses.
 * Three blocks that only inform: a card links to the course's page at
 * Trainiq (or the website's own page of it, data-pages), a date to the
 * school's booking page there.
 *
 *   <div class="trainiq-courses"></div>    a search field and the course cards
 *   <div class="trainiq-upcoming"></div>   the next dates, across the courses
 *   <div class="trainiq-dates"></div>      the dates of one course
 *
 * On each of them:
 *   data-instance="https://…"   the school's Trainiq address (required)
 *   data-api-key="…"            the widget key (required)
 *   data-locale="nl|en|de"      pin the language (default: the school's); the texts come from Trainiq
 *   data-show-price="no"        leave the prices out
 *   data-limit="6"              show at most this many cards or dates
 *
 * trainiq-courses:  data-featured="first|only|off"   featured courses first (default), only those, or by name
 *                   data-category="Name"             only the courses of this category
 *                   data-search="no"                 without the search field
 *                   data-pages='{"slug":"https://…"}'  the website's own page per course: its card opens
 *                                                    that page instead of the course's page at Trainiq
 * trainiq-upcoming: data-course="slug"               only the dates of this course
 * trainiq-dates:    data-course="slug"               the course (required)
 *
 * Every price shown here is indicative: the server prices the booking.
 */
(function () {
    'use strict';

    // The texts come from the school's Trainiq with the settings (/api/widget-config, `labels`), like the
    // booking flow's. Only what has to be said when that answer never comes lives here.
    var BOOT = {
        nl: { err_load: 'De cursussen zijn niet geladen.', retry: 'Probeer opnieuw' },
        en: { err_load: 'The courses did not load.', retry: 'Try again' },
        de: { err_load: 'Die Kurse wurden nicht geladen.', retry: 'Erneut versuchen' }
    };

    var ICON = {
        arrow: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
        clock: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        pin: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-6.2 7-11a7 7 0 10-14 0c0 4.8 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
        calendar: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>'
    };

    var KINDS = ['trainiq-courses', 'trainiq-upcoming', 'trainiq-dates'];
    // How many cities a course card names before it counts the rest.
    var CITIES_SHOWN = 2;
    var UPCOMING_DEFAULT = 5;

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
        });
    }

    function flag(el, name, fallback) {
        var raw = (el.getAttribute(name) || '').trim().toLowerCase();
        if (raw === '') return fallback;
        return ['nee', 'no', 'false', '0', 'off', 'uit'].indexOf(raw) === -1;
    }

    function localeOf(raw) {
        var code = String(raw || '').toLowerCase().slice(0, 2);
        return /^[a-z]{2}$/.test(code) ? code : null;
    }

    /** An address a link or picture may point at: this website's own path, or a web address. */
    function webAddress(raw) {
        var value = String(raw || '').trim();
        return /^(https?:\/\/|\/(?!\/))/i.test(value) ? value : '';
    }

    // A date from the API ("2026-11-17") as a local day: new Date("…") would read it as UTC and can land on the day before.
    function day(iso) {
        var p = String(iso).split('-');
        return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    }

    function today() {
        var now = new Date();
        return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    }

    function t(ctx, key, params) {
        var text = ctx.labels[key] || (BOOT[ctx.locale] || BOOT.nl)[key] || key;
        Object.keys(params || {}).forEach(function (name) {
            text = text.replace('%' + name + '%', params[name]);
        });
        return text;
    }

    function fmt(ctx, iso, options) {
        return new Intl.DateTimeFormat(ctx.locale, options).format(day(iso));
    }

    function money(ctx, amount) {
        var n = Number(amount) || 0;
        var digits = Math.round(n * 100) % 100 === 0 ? 0 : 2;
        var text = new Intl.NumberFormat(ctx.locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
        var symbol = ctx.config.currency_symbol;
        return esc(symbol) + (symbol.length > 1 ? ' ' : '') + text;
    }

    /** "3 dagen" for a course of several days, else its hours or minutes. */
    function duration(ctx, course) {
        if (Number(course.day_count) > 1) return t(ctx, 'days', { n: Number(course.day_count) });
        var m = Number(course.duration_minutes) || 0;
        if (m <= 0) return '';
        if (m < 60) return m + ' ' + t(ctx, 'min');
        return new Intl.NumberFormat(ctx.locale, { maximumFractionDigits: 1 }).format(m / 60) + ' ' + t(ctx, 'hour');
    }

    // Several snippets on one page ask the same things: each address is fetched once per key and language.
    var fetched = {};

    function get(ctx, path) {
        var id = [ctx.instance, ctx.apiKey, ctx.pinned || '', path].join('|');
        if (!fetched[id]) {
            var headers = { 'X-Api-Key': ctx.apiKey, 'Accept': 'application/json' };
            // Only a language the embed pinned is sent along; without one the school's own language answers.
            if (ctx.pinned) headers['X-Trainiq-Locale'] = ctx.pinned;
            fetched[id] = fetch(ctx.instance + path, { headers: headers }).then(function (response) {
                if (!response.ok) throw new Error(String(response.status));
                return response.json();
            });
            // A failed answer is not kept: "try again" asks again.
            fetched[id].catch(function () { delete fetched[id]; });
        }
        return fetched[id];
    }

    /**
     * Where a card or a date leads. The website shows; the course's page and the booking are the school's
     * own, at Trainiq: a course goes to its page there, a date to the booking page on that date (which
     * needs the school's own key; without it the date goes to the course's page too).
     */
    function link(ctx, slug, sessionId) {
        var page = sessionId ? webAddress(ctx.config.booking_page) : '';
        if (page) return page.replace(/\/+$/, '') + '/' + encodeURIComponent(slug) + '?session=' + encodeURIComponent(sessionId) + lang(ctx, '&');
        return ctx.instance + '/course/' + encodeURIComponent(slug) + lang(ctx, '?');
    }

    /**
     * A snippet the website pinned to a language (data-locale, the WordPress shortcode) carries the language it shows
     * to the school's pages at Trainiq, so the visitor reads on in it there (item 90 point 6: an English visitor landed
     * on a Dutch form). Unpinned, the snippet shows the school's own language and the pages do too: no parameter.
     */
    function lang(ctx, joiner) {
        return ctx.pinned && ctx.locale ? joiner + 'locale=' + encodeURIComponent(ctx.locale) : '';
    }

    /**
     * Where a visitor asks for a date of the course: this Trainiq's booking page opened on the date request when it
     * has one (?request=date), else the course's page at Trainiq, which has the request, as link() does for a date.
     */
    function requestLink(ctx, slug) {
        var page = webAddress(ctx.config.booking_page);
        if (page) return page.replace(/\/+$/, '') + '/' + encodeURIComponent(slug) + '?request=date' + lang(ctx, '&');
        return link(ctx, slug);
    }

    /** A card opens the website's own page of the course when it has one (data-pages), else the course's page at Trainiq. */
    function cardLink(ctx, slug) {
        var own = Object.prototype.hasOwnProperty.call(ctx.pages, slug) ? webAddress(ctx.pages[slug]) : '';
        return own || link(ctx, slug);
    }

    /** data-pages as {slug: address}; anything unreadable counts as no pages. */
    function pagesOf(raw) {
        try {
            var pages = JSON.parse(raw || '{}');
            return pages && typeof pages === 'object' && !Array.isArray(pages) ? pages : {};
        } catch (e) {
            return {};
        }
    }

    function pill(ctx, availability) {
        var kind = { full: 'full', few: 'few' }[availability] || 'available';
        return '<span class="tiq-s-pill tiq-s-pill--' + kind + '">' + esc(t(ctx, 'pill_' + kind)) + '</span>';
    }

    /** "09:00 – 17:00", or "17 – 19 november · 3 dagen" for a date of several days. */
    function when(ctx, s) {
        if (s.is_multi_day && s.end_date && s.end_date !== s.date) {
            var range = fmt(ctx, s.date, { day: 'numeric', month: 'short' }) + ' – ' + fmt(ctx, s.end_date, { day: 'numeric', month: 'short' });
            return range + ' · ' + t(ctx, 'days', { n: Number(s.day_count) || 2 });
        }
        return s.end_time ? s.start_time + ' – ' + s.end_time : s.start_time;
    }

    /**
     * One date as a row: the day, what it is, where and when, how full it is. A link when it can be
     * booked (or waited for), plain when it is full and the school keeps no waitlist.
     */
    function dateRow(ctx, s, row) {
        var full = s.availability === 'full';
        var linked = !full || ctx.config.waitlist;
        var action = full ? t(ctx, 'waitlist_open') : t(ctx, 'snippet_book');
        var body = '<span class="tiq-s-day" aria-hidden="true"><b>' + esc(fmt(ctx, s.date, { day: 'numeric' })) + '</b>' + esc(fmt(ctx, s.date, { month: 'short' })) + '</span>'
            + '<span class="tiq-s-row-main"><span class="tiq-s-row-title">' + esc(row.title) + '</span>'
            + '<span class="tiq-s-muted">' + esc(row.sub.filter(Boolean).join(' · ')) + '</span></span>'
            + '<span class="tiq-s-row-side">' + (row.price || '') + pill(ctx, s.availability)
            + (linked ? '<span class="tiq-s-btn tiq-s-btn--small">' + esc(action) + '</span>' : '') + '</span>';
        return linked
            ? '<a class="tiq-s-row" data-date="' + esc(s.id) + '" href="' + esc(link(ctx, row.slug, s.id)) + '">' + body + '</a>'
            : '<div class="tiq-s-row is-full" data-date="' + esc(s.id) + '">' + body + '</div>';
    }

    // ── The course cards ──────────────────────────────────────────────────

    /** Featured courses first, in the order of their place; the ones without a place after those. */
    function byFeatured(a, b) {
        var fa = a.featured === true, fb = b.featured === true;
        if (fa !== fb) return fa ? -1 : 1;
        if (!fa) return 0;
        var oa = a.featured_order == null ? Infinity : Number(a.featured_order);
        var ob = b.featured_order == null ? Infinity : Number(b.featured_order);
        return oa === ob ? 0 : (oa < ob ? -1 : 1);
    }

    /** The courses this block lists, in its order: the API hands them by name, and the sort keeps that within a group. */
    function listedCourses(ctx) {
        var category = ctx.category.toLowerCase();
        var needle = ctx.search.trim().toLowerCase();
        var list = ctx.courses.filter(function (c) {
            if (ctx.featured === 'only' && c.featured !== true) return false;
            if (category && String(c.category || '').toLowerCase() !== category) return false;
            return needle === '' || (c.name + ' ' + (c.category || '') + ' ' + (c.excerpt || '')).toLowerCase().indexOf(needle) !== -1;
        });
        if (ctx.featured !== 'off') list.sort(byFeatured);
        return ctx.limit ? list.slice(0, ctx.limit) : list;
    }

    function cities(dates) {
        var seen = [];
        dates.forEach(function (d) { if (d.city && seen.indexOf(d.city) === -1) seen.push(d.city); });
        return seen;
    }

    function cardMeta(ctx, c, dates) {
        var meta = [];
        var length = duration(ctx, c);
        if (length) meta.push(ICON.clock + esc(length));
        var places = cities(dates);
        if (c.is_elearning) meta.push(ICON.pin + esc(t(ctx, 'online')));
        else if (places.length) meta.push(ICON.pin + esc(places.slice(0, CITIES_SHOWN).join(', ') + (places.length > CITIES_SHOWN ? ' +' + (places.length - CITIES_SHOWN) : '')));
        var next = c.is_elearning ? t(ctx, 'elearning_when')
            : (dates.length ? t(ctx, 'snippet_next', { date: fmt(ctx, dates[0].date, { day: 'numeric', month: 'long' }) }) : t(ctx, 'snippet_no_date'));
        meta.push(ICON.calendar + esc(next));
        return '<ul class="tiq-s-meta">' + meta.map(function (line) { return '<li>' + line + '</li>'; }).join('') + '</ul>';
    }

    function cardPrice(ctx, c) {
        if (c.price_on_request) return '<span class="tiq-s-price tiq-s-price--text">' + esc(t(ctx, 'on_request')) + '</span>';
        if (!ctx.showPrice) return '';
        return '<span class="tiq-s-price">' + money(ctx, c.price_excl_vat) + ' <small>' + esc(t(ctx, 'per_person')) + '</small></span>';
    }

    /**
     * The coming dates of a course a visitor can book. The overview also lists a date without a location
     * (given at a company): the booking page does not offer that one, so no card or row points at it.
     */
    function openDates(ctx, slug) {
        return (ctx.overview[slug] || []).filter(function (s) { return s.is_incompany !== true; });
    }

    function card(ctx, c) {
        var dates = openDates(ctx, c.slug);
        var picture = webAddress(c.image_url);
        // Only a course that has a picture shows one: there is no placeholder for the others.
        var top = picture ? '<span class="tiq-s-card-img"><img src="' + esc(picture) + '" alt="" loading="lazy"></span>' : '';
        var eyebrow = [c.featured === true ? '<b>' + esc(t(ctx, 'snippet_featured')) + '</b>' : '', esc(c.category || '')].filter(Boolean).join(' · ');
        return '<a class="tiq-s-card" data-course="' + esc(c.slug) + '" href="' + esc(cardLink(ctx, c.slug)) + '">' + top
            + '<span class="tiq-s-card-body">'
            + (eyebrow ? '<span class="tiq-s-eyebrow">' + eyebrow + '</span>' : '')
            + '<span class="tiq-s-card-title">' + esc(c.name) + '</span>'
            + (c.excerpt ? '<span class="tiq-s-card-text">' + esc(c.excerpt) + '</span>' : '')
            + cardMeta(ctx, c, dates)
            + '<span class="tiq-s-card-foot">' + cardPrice(ctx, c)
            + '<span class="tiq-s-more">' + esc(t(ctx, 'snippet_view')) + ICON.arrow + '</span></span>'
            + '</span></a>';
    }

    function cards(ctx) {
        var list = listedCourses(ctx);
        if (!list.length) return '<p class="tiq-s-muted">' + esc(t(ctx, 'no_courses')) + '</p>';
        return '<div class="tiq-s-grid">' + list.map(function (c) { return card(ctx, c); }).join('') + '</div>';
    }

    function drawCourses(ctx) {
        var search = ctx.withSearch
            ? '<input type="search" class="tiq-s-input" data-search placeholder="' + esc(t(ctx, 'search')) + '" aria-label="' + esc(t(ctx, 'search')) + '">'
            : '';
        ctx.el.innerHTML = search + '<div data-list>' + cards(ctx) + '</div>';
    }

    // ── The next dates, across the courses ────────────────────────────────

    /** Every coming date with the course it is booked for, soonest first. */
    function upcoming(ctx) {
        var rows = [];
        ctx.courses.forEach(function (c) {
            if (ctx.course && c.slug !== ctx.course) return;
            openDates(ctx, c.slug).forEach(function (s) { rows.push({ course: c, session: s }); });
        });
        rows.sort(function (a, b) {
            var x = a.session.date + ' ' + a.session.start_time, y = b.session.date + ' ' + b.session.start_time;
            if (x !== y) return x < y ? -1 : 1;
            return a.course.name < b.course.name ? -1 : (a.course.name > b.course.name ? 1 : 0);
        });
        return rows.slice(0, ctx.limit || UPCOMING_DEFAULT);
    }

    function drawUpcoming(ctx) {
        var rows = upcoming(ctx);
        ctx.el.innerHTML = rows.length
            ? '<div class="tiq-s-rows">' + rows.map(function (row) {
                var s = row.session;
                return dateRow(ctx, s, { slug: row.course.slug, title: row.course.name, sub: [fmt(ctx, s.date, { weekday: 'long' }), when(ctx, s), s.city] });
            }).join('') + '</div>'
            : '<p class="tiq-s-muted">' + esc(t(ctx, 'snippet_none_upcoming')) + '</p>';
    }

    // ── The dates of one course ───────────────────────────────────────────

    function drawDates(ctx) {
        var course = ctx.dates.course || {};
        if (ctx.dates.price_on_request) {
            ctx.el.innerHTML = '<a class="tiq-s-btn" href="' + esc(link(ctx, ctx.course)) + '">' + esc(t(ctx, 'price_open')) + '</a>';
            return;
        }
        var sessions = Array.isArray(ctx.dates.sessions) ? ctx.dates.sessions : [];
        // A course that takes a date request offers one, with dates or without, by the platform's own rule (booking.js
        // otherDate()): the course's setting, and not an e-learning course, which has no date to ask for.
        var asks = course.allow_preferred_date_request === true && course.delivery_mode !== 'elearning';
        if (!sessions.length) {
            ctx.el.innerHTML = '<p class="tiq-s-muted">' + esc(t(ctx, 'no_dates')) + '</p>'
                + (asks ? '<a class="tiq-s-btn" data-request-date href="' + esc(requestLink(ctx, ctx.course)) + '">' + esc(t(ctx, 'snippet_request_date')) + '</a>' : '');
            return;
        }
        var shown = ctx.limit && !ctx.all ? sessions.slice(0, ctx.limit) : sessions;
        // Said with what the amount is (per person, without VAT), like on the cards.
        var price = ctx.showPrice ? '<span class="tiq-s-price">' + money(ctx, course.price_excl_vat) + ' <small>' + esc(t(ctx, 'per_person')) + '</small></span>' : '';
        ctx.el.innerHTML = '<div class="tiq-s-rows">' + shown.map(function (s) {
            var city = s.location && s.location.city;
            return dateRow(ctx, s, { slug: ctx.course, title: fmt(ctx, s.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), sub: [when(ctx, s), city], price: price });
        }).join('') + '</div>'
            + (shown.length < sessions.length ? '<button type="button" class="tiq-s-btn tiq-s-btn--outline" data-act="more">' + esc(t(ctx, 'more_dates')) + '</button>' : '')
            + (asks ? '<p class="tiq-s-other-date"><a class="tiq-s-link" data-request-date href="' + esc(requestLink(ctx, ctx.course)) + '">' + esc(t(ctx, 'snippet_request_other_date')) + '</a></p>' : '');
    }

    // ── Loading ───────────────────────────────────────────────────────────

    function failed(ctx) {
        ctx.el.innerHTML = '<p class="tiq-s-error">' + esc(t(ctx, 'err_load')) + ' <button type="button" class="tiq-s-link" data-act="reload">' + esc(t(ctx, 'retry')) + '</button></p>';
    }

    /** The settings answer as this script uses it; throws on one it cannot show prices or texts with. */
    function applyConfig(ctx, c) {
        var symbolOk = c && typeof c.currency_symbol === 'string' && c.currency_symbol.length >= 1 && c.currency_symbol.length <= 4;
        if (!symbolOk || !c.labels || typeof c.labels !== 'object' || !localeOf(c.labels_locale)) throw new Error('config');
        ctx.config = { currency_symbol: c.currency_symbol, waitlist: c.waitlist === true, booking_page: c.booking_page };
        ctx.labels = c.labels;
        ctx.locale = localeOf(c.labels_locale);
        if (/^#[0-9a-f]{6}$/i.test(c.primary_color || '')) ctx.el.style.setProperty('--tiq-primary', c.primary_color);
    }

    function bind(el) {
        el.addEventListener('input', function (event) {
            var ctx = el.tiqSnippet;
            if (!event.target.hasAttribute('data-search')) return;
            ctx.search = event.target.value;
            // Only the list is drawn again: the field keeps its focus and what is typed.
            el.querySelector('[data-list]').innerHTML = cards(ctx);
        });
        el.addEventListener('click', function (event) {
            var target = event.target.closest('[data-act]');
            if (!target || !el.contains(target)) return;
            if (target.getAttribute('data-act') === 'reload') { init(el); return; }
            el.tiqSnippet.all = true;
            drawDates(el.tiqSnippet);
        });
    }

    function init(el) {
        var kind = KINDS.filter(function (name) { return el.classList.contains(name); })[0];
        if (!kind) return;
        var featured = (el.getAttribute('data-featured') || '').trim().toLowerCase();
        var ctx = {
            el: el, kind: kind,
            instance: (el.getAttribute('data-instance') || '').replace(/\/+$/, ''),
            apiKey: el.getAttribute('data-api-key') || '',
            pinned: localeOf(el.getAttribute('data-locale')),
            // Before Trainiq's texts arrive (or when they can't): the school's language as the plugin knows it
            // (data-default-locale, not a pin), then the page's. A Dutch school on an English site said "did not load".
            locale: localeOf(el.getAttribute('data-locale')) || localeOf(el.getAttribute('data-default-locale')) || localeOf(document.documentElement.lang) || 'nl',
            showPrice: flag(el, 'data-show-price', true),
            withSearch: flag(el, 'data-search', true),
            limit: Math.max(0, parseInt(el.getAttribute('data-limit'), 10) || 0),
            featured: ['only', 'off'].indexOf(featured) === -1 ? 'first' : featured,
            category: (el.getAttribute('data-category') || '').trim(),
            course: (el.getAttribute('data-course') || '').trim(),
            pages: pagesOf(el.getAttribute('data-pages')),
            labels: {}, config: { currency_symbol: '' }, courses: [], overview: {}, dates: {}, search: '', all: false
        };
        el.classList.add('tiq-s');
        // One set of listeners per element; a second init (a page builder redrawing the block) only swaps what they read.
        if (!el.tiqSnippet) bind(el);
        el.tiqSnippet = ctx;
        el.setAttribute('aria-busy', 'true');
        if (!ctx.instance || !ctx.apiKey || (kind === 'trainiq-dates' && !ctx.course)) { el.removeAttribute('aria-busy'); failed(ctx); return; }

        var one = kind === 'trainiq-dates';
        var asks = one
            ? [get(ctx, '/api/courses/' + encodeURIComponent(ctx.course) + '/availability?from=' + today())]
            : [get(ctx, '/api/courses'), get(ctx, '/api/sessions-overview')];
        // A second init of the same element (the block editor, as its settings change) takes over: what an
        // earlier one still had on its way is dropped when it arrives, whichever answers last.
        var current = function () { return el.tiqSnippet === ctx; };
        Promise.all([get(ctx, '/api/widget-config')].concat(asks)).then(function (answers) {
            if (!current()) return;
            applyConfig(ctx, answers[0]);
            if (one) {
                if (!answers[1] || typeof answers[1] !== 'object') throw new Error('dates');
                ctx.dates = answers[1];
                drawDates(ctx);
            } else {
                if (!Array.isArray(answers[1])) throw new Error('courses');
                ctx.courses = answers[1];
                // Without a single date the API answers with an empty list instead of an empty object.
                ctx.overview = answers[2] && typeof answers[2] === 'object' && !Array.isArray(answers[2]) ? answers[2] : {};
                (kind === 'trainiq-courses' ? drawCourses : drawUpcoming)(ctx);
            }
        }).catch(function () {
            if (current()) failed(ctx);
        }).then(function () {
            if (current()) el.removeAttribute('aria-busy');
        });
    }

    function initAll(root) {
        Array.prototype.forEach.call((root || document).querySelectorAll('.' + KINDS.join(', .')), init);
    }

    window.trainiqSnippetsInit = init;
    window.trainiqSnippetsInitAll = initAll;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { initAll(document); });
    else initAll(document);
})();
