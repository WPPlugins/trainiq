(function () {
    var registerBlockType = wp.blocks.registerBlockType;
    var el = wp.element.createElement;
    var Fragment = wp.element.Fragment;
    var SelectControl = wp.components.SelectControl;
    var TextControl = wp.components.TextControl;
    var Placeholder = wp.components.Placeholder;
    var PanelBody = wp.components.PanelBody;
    var InspectorControls = wp.blockEditor.InspectorControls;
    var ServerSideRender = wp.serverSideRender;

    var courses = trainiqBlockData.courses || [];
    var isConnected = trainiqBlockData.isConnected;

    var categoryLabels = {
        safety: 'Veiligheid',
        logistics: 'Logistiek',
        healthcare: 'Zorg',
        code95: 'Code 95',
        inspection: 'Keuring',
    };

    // Build options grouped by category
    var courseOptions = [{ label: 'Alle cursussen (bezoeker kiest zelf)', value: '' }];
    var grouped = {};
    courses.forEach(function (c) {
        var cat = categoryLabels[c.category] || c.category;
        if (!grouped[cat]) grouped[cat] = [];
        grouped[cat].push(c);
    });
    var categoryOptions = [{ label: 'Geen categoriefilter', value: '' }];
    Object.keys(grouped).sort().forEach(function (cat) {
        // Categorie-options use the raw value (matches what the API
        // returns in `course.category` so the widget can compare
        // strings 1:1 without slug-mapping).
        var rawCat = grouped[cat][0].category;
        if (rawCat) {
            categoryOptions.push({ label: cat + ' (' + grouped[cat].length + ')', value: rawCat });
        }
        grouped[cat].forEach(function (c) {
            courseOptions.push({ label: c.name + ' (' + cat + ')', value: c.slug });
        });
    });

    registerBlockType('trainiq/kalender', {
        title: 'Trainiq Boekingskalender',
        description: 'Toon een boekingskalender voor een cursus.',
        icon: el('svg', { viewBox: '0 0 24 24', width: 24, height: 24 },
            el('rect', { x: 3, y: 4, width: 18, height: 16, rx: 2, fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
            el('path', { d: 'M7 4V2M17 4V2M3 9h18', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5 }),
            el('circle', { cx: 8, cy: 14, r: 1.5, fill: '#3B6D11' }),
            el('circle', { cx: 12, cy: 14, r: 1.5, fill: '#EF9F27' }),
            el('circle', { cx: 16, cy: 14, r: 1.5, fill: '#E24B4A' })
        ),
        category: 'widgets',
        keywords: ['trainiq', 'cursus', 'boeking', 'kalender', 'opleiding'],

        edit: function (props) {
            var cursus = props.attributes.cursus;
            var categorie = props.attributes.categorie || '';
            var search = props.attributes.search || '';

            if (!isConnected) {
                return el(Placeholder, {
                    icon: 'warning',
                    label: 'Trainiq niet verbonden',
                    instructions: 'Ga naar Instellingen → Trainiq om je platform te verbinden.',
                });
            }

            // The two filters are mutually exclusive — picking a specific
            // cursus wins; picking a categorie blanks the cursus and vice
            // versa. Keeps the OR semantics unambiguous in stored attrs.
            function inspectorPanel() {
                return el(InspectorControls, {},
                    el(PanelBody, { title: 'Cursus instellingen', initialOpen: true },
                        el(SelectControl, {
                            label: 'Cursus',
                            value: cursus,
                            options: courseOptions,
                            onChange: function (val) {
                                props.setAttributes({ cursus: val, categorie: val ? '' : categorie });
                            },
                            help: 'Filter op één specifieke cursus. Wint van categorie als beide gevuld zijn.',
                        }),
                        el(SelectControl, {
                            label: 'Categorie',
                            value: categorie,
                            options: categoryOptions,
                            onChange: function (val) {
                                props.setAttributes({ categorie: val, cursus: val ? '' : cursus });
                            },
                            help: 'Of toon álle cursussen binnen één categorie. Laat beide leeg om alles te tonen.',
                        }),
                        // Keyword pre-filter — accepts a comma-separated list
                        // of words. Matches against course name + category
                        // label + slug (case-insensitive, ANY of the words).
                        // Mutually exclusive with the cursus picker since
                        // a specific course renders the calendar directly.
                        el(TextControl, {
                            label: 'Zoekwoorden (optioneel)',
                            value: search,
                            placeholder: 'bv. bhv, weerbaarheid, epilepsie',
                            onChange: function (val) {
                                props.setAttributes({ search: val });
                            },
                            disabled: !!cursus,
                            help: cursus
                                ? 'Niet beschikbaar als er een specifieke cursus is gekozen.'
                                : 'Komma-gescheiden. Toont cursussen waarvan de naam, categorie of slug één van de woorden bevat.',
                        })
                    )
                );
            }

            // No course AND no category = "all courses" mode
            if (!cursus && !categorie) {
                return el(Fragment, {},
                    inspectorPanel(),
                    el('div', {
                        style: {
                            border: '1px solid #e0ddd6',
                            borderRadius: '12px',
                            overflow: 'hidden',
                            maxWidth: '480px',
                            fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
                        }
                    },
                        el('div', {
                            style: { padding: '14px 20px', borderBottom: '1px solid #e0ddd6', fontSize: '14px', fontWeight: 600 }
                        }, 'Cursus kiezen'),
                        el('div', {
                            style: { padding: '20px', textAlign: 'center', color: '#888', fontSize: '13px' }
                        },
                            el('div', { style: { marginBottom: '6px', fontSize: '24px', opacity: 0.3 } }, '📋'),
                            'Bezoekers zien hier een lijst van alle cursussen',
                            el('br'),
                            'en kiezen zelf welke cursus ze willen boeken.',
                            el('div', { style: { marginTop: '8px', fontSize: '11px', color: '#bbb' } }, courses.length + ' cursussen beschikbaar')
                        )
                    )
                );
            }

            // Categorie-only mode (no specific cursus): preview the filtered list
            if (!cursus && categorie) {
                var coursesInCat = courses.filter(function (c) { return c.category === categorie; });
                var catLabel = categoryLabels[categorie] || categorie;
                return el(Fragment, {},
                    inspectorPanel(),
                    el('div', { style: { maxWidth: '480px' } },
                        el('div', {
                            style: {
                                padding: '10px 16px', background: '#E6F1FB', borderRadius: '8px 8px 0 0',
                                fontSize: '12px', color: '#185FA5',
                                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            }
                        },
                            el('span', null, 'Trainiq Boekingskalender'),
                            el('strong', null, 'Categorie: ' + catLabel)
                        ),
                        el('div', {
                            style: {
                                border: '1px solid #e0ddd6', borderTop: 'none',
                                borderRadius: '0 0 12px 12px',
                                padding: '14px 18px', fontSize: '13px', color: '#333',
                                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
                            }
                        },
                            el('div', { style: { fontWeight: 600, marginBottom: '6px' } },
                                coursesInCat.length + ' cursus' + (coursesInCat.length === 1 ? '' : 'sen') + ' in deze categorie'
                            ),
                            coursesInCat.length === 0
                                ? el('div', { style: { color: '#A32D2D', fontSize: '12px' } }, 'Geen cursussen gevonden — categorie leeg of inmiddels verwijderd.')
                                : el('ul', { style: { margin: 0, paddingLeft: '18px', fontSize: '12px', color: '#666' } },
                                    coursesInCat.slice(0, 6).map(function (c) {
                                        return el('li', { key: c.slug, style: { marginBottom: '2px' } }, c.name);
                                    }).concat(coursesInCat.length > 6 ? [el('li', { key: '_more', style: { color: '#888' } }, '+ ' + (coursesInCat.length - 6) + ' meer…')] : [])
                                )
                        )
                    )
                );
            }

            // Specific course selected — server-rendered preview + sidebar controls
            var selectedCourse = courses.find(function (c) { return c.slug === cursus; });

            return el(Fragment, {},
                inspectorPanel(),
                el('div', { style: { maxWidth: '480px' } },
                    el('div', {
                        style: {
                            padding: '10px 16px', background: '#E6F1FB', borderRadius: '8px 8px 0 0',
                            fontSize: '12px', color: '#185FA5',
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                        }
                    },
                        el('span', null, 'Trainiq Boekingskalender'),
                        selectedCourse
                            ? el('strong', null, selectedCourse.name)
                            : el('span', null, cursus)
                    ),
                    el(ServerSideRender, {
                        block: 'trainiq/kalender',
                        attributes: props.attributes,
                    })
                )
            );
        },

        save: function () {
            return null;
        },
    });
})();
