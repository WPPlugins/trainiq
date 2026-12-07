<?php

namespace Trainiq;

defined('ABSPATH') || exit;

/**
 * The course snippets (assets/js/snippets.js): what a page shows about the
 * school's courses, in the look of the booking flow. They only inform: a
 * card opens the course's page on this website when one holds its booking
 * calendar (CoursePages), else the course's page at Trainiq; a date opens
 * the school's booking page there.
 *
 *   [trainiq_courses]                          a search field and the course cards
 *   [trainiq_courses featured="only" limit="3" search="no"]   three featured courses, for a home page
 *   [trainiq_courses category="Safety"]        the courses of one category
 *   [trainiq_upcoming limit="5"]               the next dates, across the courses
 *   [trainiq_dates course="forklift-basic"]    the dates of one course
 *
 * On each: show_price="no" and locale="en". Booking is not done by these
 * snippets: their links open the course's page here or the school's own
 * pages at Trainiq.
 */
class Snippets
{
    /** Shortcode => the class snippets.js looks for. */
    public const TAGS = [
        'trainiq_courses' => 'trainiq-courses',
        'trainiq_upcoming' => 'trainiq-upcoming',
        'trainiq_dates' => 'trainiq-dates',
    ];
    private const DEFAULTS = [
        'featured' => '', 'category' => '', 'search' => '', 'course' => '',
        'limit' => '', 'show_price' => '', 'locale' => '',
    ];

    public static function init(): void
    {
        foreach (array_keys(self::TAGS) as $tag) {
            add_shortcode($tag, [self::class, 'render']);
        }
    }

    /**
     * @param array<string, mixed>|string $atts
     * @param string|null $content unused: the shortcodes enclose nothing
     */
    public static function render($atts, $content = null, string $tag = 'trainiq_courses'): string
    {
        $class = self::TAGS[$tag] ?? null;
        if ($class === null) {
            return '';
        }
        $atts = shortcode_atts(self::DEFAULTS, is_array($atts) ? $atts : [], $tag);

        $instanceUrl = Connection::instanceUrl();
        $apiKey = Connection::apiKey();
        if (!$instanceUrl || !$apiKey) {
            return self::notice(__('Trainiq: the plugin is not connected. Go to Settings → Trainiq.', 'trainiq'));
        }
        $course = self::slug((string) $atts['course']);
        if ($tag === 'trainiq_dates' && $course === '') {
            // translators: %s is an example of the shortcode.
            return self::notice(sprintf(__('Trainiq: name the course whose dates to show, like %s.', 'trainiq'), '[trainiq_dates course="forklift-basic"]'));
        }

        $version = self::assetVersion();
        wp_enqueue_style('trainiq-snippets', TRAINIQ_URL . 'assets/css/snippets.css', [], $version);
        wp_enqueue_script('trainiq-snippets', TRAINIQ_URL . 'assets/js/snippets.js', [], $version, true);

        return sprintf(
            '<div class="%s" data-instance="%s" data-api-key="%s"%s></div>',
            esc_attr($class),
            esc_attr(rtrim((string) $instanceUrl, '/')),
            esc_attr((string) $apiKey),
            self::attr('data-course', $tag === 'trainiq_courses' ? '' : $course)
            . self::attr('data-featured', $tag === 'trainiq_courses' ? self::oneOf((string) $atts['featured'], ['only', 'off']) : '')
            . self::attr('data-category', $tag === 'trainiq_courses' ? trim((string) $atts['category']) : '')
            . self::attr('data-search', $tag === 'trainiq_courses' && self::isNo((string) $atts['search']) ? 'no' : '')
            . self::attr('data-limit', self::limit((string) $atts['limit']))
            . self::attr('data-show-price', self::isNo((string) $atts['show_price']) ? 'no' : '')
            . self::attr('data-locale', self::locale((string) $atts['locale']))
            . self::attr('data-default-locale', self::defaultLocale())
            . self::attr('data-pages', $tag === 'trainiq_courses' ? self::pages() : '')
        );
    }

    /** The course pages on this website (CoursePages), for the cards to open; nothing when there are none. */
    private static function pages(): string
    {
        $pages = CoursePages::map();

        return $pages === [] ? '' : (string) wp_json_encode($pages, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    }

    /** The script's own change time, so an updated plugin is not served from a visitor's cache. */
    public static function assetVersion(): string
    {
        $changed = @filemtime(TRAINIQ_PATH . 'assets/js/snippets.js');

        return $changed ? (string) $changed : TRAINIQ_VERSION;
    }

    /** What is wrong with the shortcode, for someone who can fix it; a visitor sees nothing. */
    private static function notice(string $text): string
    {
        return current_user_can('edit_posts') ? '<p style="color: red;">' . esc_html($text) . '</p>' : '';
    }

    /** A course slug as Trainiq writes them; anything else is left out. */
    public static function slug(string $value): string
    {
        $value = strtolower(trim($value));

        return preg_match('/^[a-z0-9][a-z0-9-]{0,190}$/', $value) ? $value : '';
    }

    /** @param string[] $allowed */
    private static function oneOf(string $value, array $allowed): string
    {
        $value = strtolower(trim($value));

        return in_array($value, $allowed, true) ? $value : '';
    }

    private static function isNo(string $value): bool
    {
        return in_array(strtolower(trim($value)), ['no', 'nee', 'false', '0', 'off'], true);
    }

    /** A number of cards or dates from 1 to 100; anything else shows them all. */
    private static function limit(string $value): string
    {
        $limit = (int) $value;

        return $limit >= 1 && $limit <= 100 ? (string) $limit : '';
    }

    /** One of the languages Trainiq has texts for; anything else lets the snippet follow the school. */
    private static function locale(string $value): string
    {
        $code = strtolower(substr(trim($value), 0, 2));

        return in_array($code, ['nl', 'en', 'de'], true) ? $code : '';
    }

    /**
     * The school's language as the settings page last heard it from Trainiq (/api/ping), or ''. The snippets say
     * their own words in it while Trainiq's texts are not (yet) there, a "did not load" among them, instead of the
     * host page's language (a Dutch school on an English WordPress showed English failures beside Dutch courses).
     */
    public static function defaultLocale(): string
    {
        $code = strtolower((string) get_option('trainiq_platform_locale', ''));

        return in_array($code, ['nl', 'en', 'de'], true) ? $code : '';
    }

    private static function attr(string $name, string $value): string
    {
        return $value === '' ? '' : sprintf(' %s="%s"', $name, esc_attr($value));
    }
}
