<?php

namespace Trainiq;

class Shortcode
{
    public static function init(): void
    {
        add_shortcode('trainiq_kalender', [self::class, 'render']);
        // Full-width course overview with homepage-style cards. Click on
        // a card opens the existing course-detail (calendar + preferred
        // date + incompany) inside a modal so the visitor stays in
        // context. Filters (categorie, search, zoek, toon_prijs) work
        // identically to [trainiq_kalender].
        add_shortcode('trainiq_cursussen', [self::class, 'renderOverview']);
        // The opleidingen (diploma programmes) a school takes applications
        // for: one card each, with its next start dates and an "Aanmelden"
        // button that opens the application form on the school's Trainiq.
        // Shows nothing when the school has no opleidingen open.
        add_shortcode('trainiq_opleidingen', [self::class, 'renderProgrammes']);
    }

    public static function renderProgrammes($atts): string
    {
        $atts = shortcode_atts([
            'toon_prijs' => 'ja',
            // Force the interface language (nl|en); empty follows the school.
            //   [trainiq_opleidingen locale="en"]
            'locale' => '',
        ], is_array($atts) ? $atts : []);

        $instanceUrl = Connection::instanceUrl();
        $apiKey = Connection::apiKey();

        if (!$instanceUrl || !$apiKey) {
            return '<p style="color: red;">Trainiq: plugin is niet verbonden. Ga naar Instellingen → Trainiq.</p>';
        }

        wp_enqueue_style('trainiq-widget', TRAINIQ_URL . 'assets/css/widget.css', [], TRAINIQ_VERSION);
        wp_enqueue_script('trainiq-widget', TRAINIQ_URL . 'assets/js/widget.js', [], TRAINIQ_VERSION, true);

        return sprintf(
            '<div id="%s" class="trainiq-booking-widget trainiq-booking-widget--full" data-trajecten="1" data-instance="%s" data-api-key="%s" data-show-price="%s"%s></div>',
            esc_attr('trainiq-opleidingen-' . wp_rand(1000, 9999)),
            esc_attr($instanceUrl),
            esc_attr($apiKey),
            esc_attr($atts['toon_prijs']),
            self::localeAttr($atts['locale'])
        );
    }

    public static function render(array $atts): string
    {
        $atts = shortcode_atts([
            'cursus' => '',
            'categorie' => '',
            'locatie' => '',
            'toon_prijs' => 'ja',
            // Comma-separated keyword pre-filter. Example:
            //   [trainiq_kalender search="bhv,weerbaarheid,epilepsie"]
            // Courses whose name OR category contains ANY of the keywords
            // are shown; the rest are hidden. Case-insensitive. The
            // existing in-widget search box (live type-ahead) keeps
            // working on top of the pre-filter.
            'search' => '',
            'zoek' => '',  // Dutch alias for `search` so the shortcode reads naturally.
            // Comma-separated category display order. Example:
            //   [trainiq_kalender categorie_order="Veiligheid,Zorg,Code 95"]
            // Categories in this list render in the given order; everything
            // else falls below, alphabetically. Case-insensitive match
            // against Course.category names.
            'categorie_order' => '',
            // Force the widget's interface language (nl|en). Leave empty and
            // the widget asks the instance which language the opleider runs
            // in — that is almost always what you want, because the catalogue
            // data is in that language too. Set it only on a bilingual site
            // where each page has to pin its own language.
            //   [trainiq_kalender locale="en"]
            'locale' => '',
        ], $atts);

        $instanceUrl = Connection::instanceUrl();
        $apiKey = Connection::apiKey();

        if (!$instanceUrl || !$apiKey) {
            return '<p style="color: red;">Trainiq: plugin is niet verbonden. Ga naar Instellingen → Trainiq.</p>';
        }

        // Enqueue widget assets
        wp_enqueue_style('trainiq-widget', TRAINIQ_URL . 'assets/css/widget.css', [], TRAINIQ_VERSION);
        wp_enqueue_script('trainiq-widget', TRAINIQ_URL . 'assets/js/widget.js', [], TRAINIQ_VERSION, true);

        $containerId = 'trainiq-' . ($atts['cursus'] ? sanitize_title($atts['cursus']) : 'all') . '-' . wp_rand(1000, 9999);

        // Either `search` or `zoek` — first non-empty wins.
        $searchTerms = trim((string) ($atts['search'] !== '' ? $atts['search'] : $atts['zoek']));

        return sprintf(
            '<div id="%s" class="trainiq-booking-widget" data-instance="%s" data-api-key="%s" data-course="%s" data-category="%s" data-location="%s" data-show-price="%s" data-search-prefilter="%s" data-category-order="%s"%s></div>',
            esc_attr($containerId),
            esc_attr($instanceUrl),
            esc_attr($apiKey),
            esc_attr($atts['cursus']),
            esc_attr($atts['categorie']),
            esc_attr($atts['locatie']),
            esc_attr($atts['toon_prijs']),
            esc_attr($searchTerms),
            esc_attr($atts['categorie_order']),
            self::localeAttr($atts['locale'])
        );
    }

    /**
     * Renders data-tiq-locale, or nothing at all.
     *
     * Emitting it unconditionally would be worse than leaving it off: the only
     * value WordPress can offer is the HOST PAGE's language, and a reseller's
     * Dutch site fronting an English tenant would then pin Dutch chrome around
     * an English catalogue for good. Silence lets the widget ask the instance.
     */
    private static function localeAttr(string $locale): string
    {
        $code = strtolower(substr(trim($locale), 0, 2));
        // The languages Trainiq has catalogues for (LocaleResolver::PLATFORM_LOCALES in the app).
        $pinned = in_array($code, ['nl', 'en', 'de'], true)
            ? sprintf(' data-tiq-locale="%s"', esc_attr($code))
            : '';
        // The school's own language, as the plugin last heard it from Trainiq: not a pin, only what the widget says
        // before (or without) Trainiq's answer, a "could not load" among it, instead of the host page's language.
        $default = Snippets::defaultLocale();

        return $pinned . ($default !== '' ? sprintf(' data-default-locale="%s"', esc_attr($default)) : '');
    }

    /**
     * `[trainiq_cursussen]` — full-page course overview (homepage style).
     * Renders all courses grouped by category with up to 3 upcoming
     * session previews per card; click opens the existing calendar /
     * preferred-date / incompany flow inside a modal.
     */
    public static function renderOverview(array $atts): string
    {
        $atts = shortcode_atts([
            'categorie' => '',
            'toon_prijs' => 'ja',
            'search' => '',
            'zoek' => '',
            // Comma-separated category display order. Example:
            //   [trainiq_cursussen categorie_order="Veiligheid,Zorg,Code 95"]
            'categorie_order' => '',
            // Show the live-typeahead search bar at the top of the grid.
            // Set to "nee" if the page already has its own search/filter
            // UI and the duplicate bar would be redundant.
            'toon_zoekbalk' => 'ja',
            // Optional: pin the grid to a SINGLE course by its Trainiq
            // catalog slug. Renders just that one card (still inside the
            // grid layout — clicking opens the same modal flow). Use this
            // on single-course landing pages where you want the card
            // presentation but no other courses bleeding in.
            //   [trainiq_cursussen cursus="bhv-engels"]
            'cursus' => '',
            // Show the combi-courses section at the top of the grid.
            // Default 'ja'. Set 'nee' on single-course landing pages where
            // combis featuring other courses would be a distraction.
            //   [trainiq_cursussen cursus="bhv-engels" toon_combi_cursussen="nee"]
            'toon_combi_cursussen' => 'ja',
            // Show the per-category section header (e.g. "Veiligheid").
            // Default 'ja'. Set 'nee' on landing pages where the header
            // is redundant with the page H1 (cursus="..." → 1 card, category
            // title above it adds noise).
            //   [trainiq_cursussen cursus="bhv-engels" toon_categorie_titel="nee"]
            'toon_categorie_titel' => 'ja',
            // Force the widget's interface language (nl|en). Leave empty and
            // the widget asks the instance which language the opleider runs
            // in — that is almost always what you want, because the catalogue
            // data is in that language too. Set it only on a bilingual site
            // where each page has to pin its own language.
            //   [trainiq_cursussen locale="en"]
            'locale' => '',
        ], $atts);

        $instanceUrl = Connection::instanceUrl();
        $apiKey = Connection::apiKey();

        if (!$instanceUrl || !$apiKey) {
            return '<p style="color: red;">Trainiq: plugin is niet verbonden. Ga naar Instellingen → Trainiq.</p>';
        }

        wp_enqueue_style('trainiq-widget', TRAINIQ_URL . 'assets/css/widget.css', [], TRAINIQ_VERSION);
        wp_enqueue_script('trainiq-widget', TRAINIQ_URL . 'assets/js/widget.js', [], TRAINIQ_VERSION, true);

        $containerId = 'trainiq-overzicht-' . wp_rand(1000, 9999);
        $searchTerms = trim((string) ($atts['search'] !== '' ? $atts['search'] : $atts['zoek']));

        return sprintf(
            '<div id="%s" class="trainiq-booking-widget trainiq-booking-widget--full" data-mode="grid" data-instance="%s" data-api-key="%s" data-course="%s" data-category="%s" data-show-price="%s" data-search-prefilter="%s" data-category-order="%s" data-show-search="%s" data-show-combi="%s" data-show-cat-title="%s"%s></div>',
            esc_attr($containerId),
            esc_attr($instanceUrl),
            esc_attr($apiKey),
            esc_attr($atts['cursus']),
            esc_attr($atts['categorie']),
            esc_attr($atts['toon_prijs']),
            esc_attr($searchTerms),
            esc_attr($atts['categorie_order']),
            esc_attr($atts['toon_zoekbalk']),
            esc_attr($atts['toon_combi_cursussen']),
            esc_attr($atts['toon_categorie_titel']),
            self::localeAttr($atts['locale'])
        );
    }
}
