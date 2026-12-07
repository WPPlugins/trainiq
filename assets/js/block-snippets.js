/*
 * The course snippets in the editor: "Trainiq courses", "Trainiq upcoming
 * dates" and "Trainiq course dates". Each block shows the real cards or
 * dates, drawn by the same script as on the page (snippets.js), and draws
 * them again when a setting in the side panel changes. Links inside the
 * preview do nothing, so a click while editing does not leave the editor.
 */
(function () {
    var registerBlockType = wp.blocks.registerBlockType;
    var el = wp.element.createElement;
    var Fragment = wp.element.Fragment;
    var SelectControl = wp.components.SelectControl;
    var TextControl = wp.components.TextControl;
    var ToggleControl = wp.components.ToggleControl;
    var Placeholder = wp.components.Placeholder;
    var PanelBody = wp.components.PanelBody;
    var InspectorControls = wp.blockEditor.InspectorControls;
    var useEffect = wp.element.useEffect;
    var useRef = wp.element.useRef;
    var __ = wp.i18n.__;

    var data = window.trainiqSnippetBlockData || {};
    var courses = data.courses || [];

    /** The saved value stays selectable when the school no longer lists it, so opening the page does not drop it silently. */
    function withSaved(list, saved) {
        return saved && !list.some(function (option) { return option.value === saved; }) ? list.concat([{ label: saved, value: saved }]) : list;
    }

    function courseOptions(first, saved) {
        return withSaved([{ label: first, value: '' }].concat(courses.map(function (c) { return { label: c.name, value: c.slug }; })), saved);
    }

    function categoryOptions(saved) {
        var names = [];
        courses.forEach(function (c) { if (c.category && names.indexOf(c.category) === -1) names.push(c.category); });
        return withSaved([{ label: __('All categories', 'trainiq'), value: '' }].concat(names.sort().map(function (name) { return { label: name, value: name }; })), saved);
    }

    var icon = el('svg', { viewBox: '0 0 24 24', width: 24, height: 24 },
        el('rect', { x: 3, y: 4, width: 8, height: 7, rx: 1.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
        el('rect', { x: 13, y: 4, width: 8, height: 7, rx: 1.5, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
        el('path', { d: 'M3 15h18M3 19h12', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round' })
    );

    // What every snippet can be told: how many to show, the prices, the language.
    function sharedControls(props, limitLabel) {
        var a = props.attributes;
        return [
            el(TextControl, {
                key: 'limit', label: limitLabel, type: 'number', min: 1, max: 100, value: a.limit || '',
                onChange: function (value) { props.setAttributes({ limit: value }); },
                help: __('Leave empty to show them all.', 'trainiq'),
            }),
            el(ToggleControl, {
                key: 'price', label: __('Show prices', 'trainiq'), checked: a.showPrice !== 'no',
                onChange: function (on) { props.setAttributes({ showPrice: on ? '' : 'no' }); },
            }),
            el(SelectControl, {
                key: 'locale', label: __('Language', 'trainiq'), value: a.locale || '',
                options: [
                    { label: __('Follow the school', 'trainiq'), value: '' },
                    { label: 'Nederlands', value: 'nl' },
                    { label: 'English', value: 'en' },
                    { label: 'Deutsch', value: 'de' },
                ],
                onChange: function (value) { props.setAttributes({ locale: value }); },
            }),
        ];
    }

    /** Block attribute => the attribute snippets.js reads on the element. */
    var DATA = { featured: 'data-featured', category: 'data-category', search: 'data-search', course: 'data-course', limit: 'data-limit', showPrice: 'data-show-price', locale: 'data-locale' };

    /**
     * The snippet itself, inside the editor. snippets.js fills the element; it is asked again whenever a
     * setting changes. The element has no children of React's own, so what the script draws is left alone.
     */
    function Preview(props) {
        var ref = useRef(null);
        var attrs = { ref: ref, className: props.kind, 'data-instance': data.instance, 'data-api-key': data.apiKey };
        // The school's language for the snippet's own words, as on the published page (Snippets::defaultLocale).
        if (data.defaultLocale) attrs['data-default-locale'] = data.defaultLocale;
        Object.keys(DATA).forEach(function (name) {
            if (props.attributes[name]) attrs[DATA[name]] = props.attributes[name];
        });
        // A card or a date is a link on the page; here it only shows.
        attrs.onClickCapture = function (event) {
            if (event.target.closest && event.target.closest('a')) event.preventDefault();
        };
        var settings = Object.keys(DATA).map(function (name) { return props.attributes[name] || ''; }).join('|');
        useEffect(function () {
            if (ref.current && window.trainiqSnippetsInit) window.trainiqSnippetsInit(ref.current);
        }, [settings]);
        return el('div', attrs);
    }

    /** What a block says when it has nothing to draw yet. */
    function hint(title, text) {
        return el(Placeholder, { label: title, instructions: text });
    }

    function notConnected() {
        return el(Placeholder, {
            icon: 'warning',
            label: __('Trainiq is not connected', 'trainiq'),
            instructions: __('Go to Settings → Trainiq to connect your platform.', 'trainiq'),
        });
    }

    function block(name, settings) {
        registerBlockType(name, {
            title: settings.title,
            description: settings.description,
            icon: icon,
            category: 'widgets',
            keywords: ['trainiq', 'course', 'cursus'].concat(settings.keywords),
            supports: { html: false },
            edit: function (props) {
                if (!data.isConnected) return notConnected();
                var missing = settings.needs ? settings.needs(props.attributes) : '';
                return el(Fragment, {},
                    el(InspectorControls, {}, el(PanelBody, { title: settings.title, initialOpen: true }, settings.controls(props))),
                    missing ? hint(settings.title, missing) : el(settings.preview || Preview, { kind: settings.kind, attributes: props.attributes })
                );
            },
            save: function () { return null; },
        });
    }

    block('trainiq/courses', {
        kind: 'trainiq-courses',
        title: __('Trainiq courses', 'trainiq'),
        description: __('Course cards with a picture, a short text, the price and the next date.', 'trainiq'),
        keywords: ['cards', 'catalogue', 'featured'],
        controls: function (props) {
            var a = props.attributes;
            return [
                el(SelectControl, {
                    key: 'featured', label: __('Featured courses', 'trainiq'), value: a.featured || '',
                    options: [
                        { label: __('First, then the others', 'trainiq'), value: '' },
                        { label: __('Only the featured ones', 'trainiq'), value: 'only' },
                        { label: __('No own place: all by name', 'trainiq'), value: 'off' },
                    ],
                    onChange: function (value) { props.setAttributes({ featured: value }); },
                    help: __('You mark a course as featured in Trainiq, on the course itself.', 'trainiq'),
                }),
                el(SelectControl, {
                    key: 'category', label: __('Category', 'trainiq'), value: a.category || '', options: categoryOptions(a.category || ''),
                    onChange: function (value) { props.setAttributes({ category: value }); },
                }),
                el(ToggleControl, {
                    key: 'search', label: __('Search field', 'trainiq'), checked: a.search !== 'no',
                    onChange: function (on) { props.setAttributes({ search: on ? '' : 'no' }); },
                }),
            ].concat(sharedControls(props, __('Number of courses', 'trainiq')));
        },
    });

    block('trainiq/upcoming', {
        kind: 'trainiq-upcoming',
        title: __('Trainiq upcoming dates', 'trainiq'),
        description: __('The next dates across your courses, each linking to its booking.', 'trainiq'),
        keywords: ['dates', 'upcoming', 'agenda'],
        controls: function (props) {
            var a = props.attributes;
            return [
                el(SelectControl, {
                    key: 'course', label: __('Course', 'trainiq'), value: a.course || '', options: courseOptions(__('All courses', 'trainiq'), a.course || ''),
                    onChange: function (value) { props.setAttributes({ course: value }); },
                }),
            ].concat(sharedControls(props, __('Number of dates (5 when empty)', 'trainiq')));
        },
    });

    block('trainiq/dates', {
        kind: 'trainiq-dates',
        needs: function (a) { return a.course ? '' : __('Choose a course in the block settings.', 'trainiq'); },
        title: __('Trainiq course dates', 'trainiq'),
        description: __('Every date of one course, with place, free places and price.', 'trainiq'),
        keywords: ['dates', 'calendar', 'data'],
        controls: function (props) {
            var a = props.attributes;
            return [
                el(SelectControl, {
                    key: 'course', label: __('Course', 'trainiq'), value: a.course || '', options: courseOptions(__('Choose a course', 'trainiq'), a.course || ''),
                    onChange: function (value) { props.setAttributes({ course: value }); },
                }),
            ].concat(sharedControls(props, __('Number of dates shown first', 'trainiq')));
        },
    });

    /**
     * The course's text as the page gets it, rendered by the server (the text is never fetched by the browser),
     * with its dates drawn into it by snippets.js once the server's answer is in.
     */
    function ServerPreview(props) {
        var ref = useRef(null);
        useEffect(function () {
            var root = ref.current;
            if (!root || !window.MutationObserver) return undefined;
            var draw = function () {
                Array.prototype.forEach.call(root.querySelectorAll('.trainiq-dates'), function (dates) {
                    if (!dates.tiqSnippet && window.trainiqSnippetsInit) window.trainiqSnippetsInit(dates);
                });
            };
            var watch = new MutationObserver(draw);
            watch.observe(root, { childList: true, subtree: true });
            draw();
            return function () { watch.disconnect(); };
        }, []);
        return el('div', {
            ref: ref,
            onClickCapture: function (event) {
                if (event.target.closest && event.target.closest('a')) event.preventDefault();
            },
        }, el(wp.serverSideRender, { block: 'trainiq/course', attributes: { course: props.attributes.course || '' } }));
    }

    block('trainiq/course', {
        kind: 'trainiq-course',
        preview: ServerPreview,
        needs: function (a) { return a.course ? '' : __('Choose a course in the block settings.', 'trainiq'); },
        title: __('Trainiq course', 'trainiq'),
        description: __('The course text from Trainiq with its dates below. You change the text in Trainiq.', 'trainiq'),
        keywords: ['text', 'description', 'beschrijving'],
        controls: function (props) {
            var a = props.attributes;
            return [
                el(SelectControl, {
                    key: 'course', label: __('Course', 'trainiq'), value: a.course || '', options: courseOptions(__('Choose a course', 'trainiq'), a.course || ''),
                    onChange: function (value) { props.setAttributes({ course: value }); },
                }),
            ];
        },
    });
})();
