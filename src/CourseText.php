<?php

namespace Trainiq;

defined('ABSPATH') || exit;

/**
 * [trainiq_course course="slug"]: the course's text from Trainiq with its
 * dates below, so the opleider keeps the text in Trainiq instead of typing
 * it into every page again.
 *
 * The text is put into the page here, on the server, so a search engine reads
 * it with the page. It is kept for an hour per course; when Trainiq cannot be
 * reached, the last text that came is shown, and asked again after five
 * minutes rather than on every visit. "Fetch the course texts again" in
 * Settings → Trainiq drops the kept texts at once. Only the tags of ALLOWED
 * reach the page (a link keeps its address only), in the site's own
 * typography. Under the text come the facts Trainiq sends (Duur, KRT…), each
 * as a line with its label in bold, escaped here. The dates are the
 * [trainiq_dates] snippet as it is.
 */
class CourseText
{
    public const TAG = 'trainiq_course';

    /** How long a text is kept, and how long to wait before asking a Trainiq that did not answer again. */
    public const KEEP = 3600;
    public const RETRY = 300;

    /** Raised by "fetch again": every kept text has this number in its key, so all of them go at once. */
    public const GENERATION = 'trainiq_course_text_generation';

    /** The tags a course text may hold (wp_kses): none with attributes, except a link's address. */
    public const ALLOWED = [
        'p' => [], 'br' => [], 'strong' => [], 'b' => [], 'em' => [], 'i' => [], 'u' => [],
        'ul' => [], 'ol' => [], 'li' => [], 'h3' => [], 'a' => ['href' => true],
    ];

    /** The addresses a link may have (wp_kses drops any other, javascript: included). */
    public const PROTOCOLS = ['http', 'https', 'mailto'];

    public static function init(): void
    {
        add_shortcode(self::TAG, [self::class, 'render']);
        add_action('admin_post_trainiq_course_text_refresh', [self::class, 'refresh']);
    }

    /**
     * @param array<string, mixed>|string $atts
     * @param string|null $content unused: the shortcode encloses nothing
     */
    public static function render($atts, $content = null): string
    {
        $atts = shortcode_atts(['course' => '', 'show_price' => '', 'locale' => ''], is_array($atts) ? $atts : [], self::TAG);
        $instanceUrl = (string) get_option('trainiq_instance_url', '');
        $apiKey = (string) get_option('trainiq_api_key', '');
        if ($instanceUrl === '' || $apiKey === '') {
            return self::notice(__('Trainiq: the plugin is not connected. Go to Settings → Trainiq.', 'trainiq'));
        }
        $course = Snippets::slug((string) $atts['course']);
        if ($course === '') {
            // translators: %s is an example of the shortcode.
            return self::notice(sprintf(__('Trainiq: name the course whose text to show, like %s.', 'trainiq'), '[trainiq_course course="forklift-basic"]'));
        }

        $text = self::text($course, $instanceUrl, $apiKey);
        if ($text === false) {
            $top = self::notice(__('Trainiq: the course text could not be fetched just now. It is tried again in a few minutes.', 'trainiq'));
        } elseif ($text === null) {
            // Trainiq doesn't know the course: it has no dates either, and the dates would only show a load error.
            return self::notice(__('Trainiq: this course was not found. Check the course name in the shortcode.', 'trainiq'));
        } else {
            $top = $text['html'] === ''
                ? self::notice(__('Trainiq: this course has no description yet. Write it in Trainiq, on the course.', 'trainiq'))
                : '<div class="trainiq-course-text">' . wp_kses($text['html'], self::ALLOWED, self::PROTOCOLS) . '</div>';
            $top .= self::facts($text['facts']);
        }

        // The dates take the snippets' own settings, as [trainiq_dates] does.
        $dates = ['course' => $course, 'show_price' => (string) $atts['show_price'], 'locale' => (string) $atts['locale']];

        return $top . Snippets::render($dates, null, 'trainiq_dates');
    }

    /**
     * The course's text and facts: the kept ones, else fresh ones from Trainiq,
     * else the last ones that came. Null when Trainiq says there is no such
     * course, false when it could not be reached and nothing came before.
     *
     * @return array{html: string, facts: list<array{label: string, value: string}>}|false|null
     */
    public static function text(string $course, string $instanceUrl, string $apiKey)
    {
        // A copy belongs to the course AND the Trainiq it came from: after connecting to another
        // Trainiq, a course with the same slug must not show the earlier one's text (Astra A1 on #862).
        $source = self::source($course, $instanceUrl, $apiKey);
        $key = self::key($source);
        $kept = get_transient($key);
        if (is_array($kept) && array_key_exists('copy', $kept)) {
            return $kept['copy'] === false ? false : self::copy($kept['copy']);
        }

        $answer = self::fetch($course, $instanceUrl, $apiKey);
        if ($answer === 'missing') {
            // Renamed or removed in Trainiq: an old text must not stay on the page.
            delete_option(self::lastKey($source));
            set_transient($key, ['copy' => null], self::KEEP);

            return null;
        }
        if (is_array($answer)) {
            update_option(self::lastKey($source), $answer, false);
            set_transient($key, ['copy' => $answer], self::KEEP);

            return $answer;
        }

        $last = self::copy(get_option(self::lastKey($source), false));
        set_transient($key, ['copy' => $last ?? false], self::RETRY);

        return $last ?? false;
    }

    /**
     * A kept copy as text and facts; null for anything else.
     *
     * @param mixed $copy
     * @return array{html: string, facts: list<array{label: string, value: string}>}|null
     */
    private static function copy($copy): ?array
    {
        if (!is_array($copy) || !is_string($copy['html'] ?? null)) {
            return null;
        }
        $facts = [];
        foreach (is_array($copy['facts'] ?? null) ? $copy['facts'] : [] as $fact) {
            if (is_array($fact) && is_scalar($fact['label'] ?? null) && is_scalar($fact['value'] ?? null)
                && trim((string) $fact['label']) !== '' && trim((string) $fact['value']) !== '') {
                $facts[] = ['label' => trim((string) $fact['label']), 'value' => trim((string) $fact['value'])];
            }
        }

        return ['html' => $copy['html'], 'facts' => $facts];
    }

    /**
     * The facts as lines with the label in bold, like "Duur: 4 uur"; nothing when there are none.
     *
     * @param list<array{label: string, value: string}> $facts
     */
    private static function facts(array $facts): string
    {
        if ($facts === []) {
            return '';
        }
        $lines = '';
        foreach ($facts as $fact) {
            $lines .= '<p class="trainiq-course-fact"><strong>' . esc_html($fact['label']) . ':</strong> ' . esc_html($fact['value']) . '</p>';
        }

        return '<div class="trainiq-course-facts">' . $lines . '</div>';
    }

    /**
     * Trainiq's answer: the text and facts, 'missing' for a course it does not
     * know, or null when it could not be reached or answered something else.
     *
     * @return array{html: string, facts: list<array{label: string, value: string}>}|string|null
     */
    private static function fetch(string $course, string $instanceUrl, string $apiKey)
    {
        $response = wp_remote_get(rtrim($instanceUrl, '/') . '/api/courses/' . rawurlencode($course) . '/text', [
            'headers' => ['X-Api-Key' => $apiKey, 'Accept' => 'application/json'],
            'timeout' => 5,
        ]);
        if (is_wp_error($response)) {
            return null;
        }
        $status = (int) wp_remote_retrieve_response_code($response);
        if ($status === 404) {
            return 'missing';
        }
        if ($status !== 200) {
            return null;
        }
        return self::copy(json_decode((string) wp_remote_retrieve_body($response), true));
    }

    /** "Fetch the course texts again" in Settings → Trainiq. */
    public static function refresh(): void
    {
        if (!current_user_can('manage_options')) {
            wp_die(esc_html__('You are not allowed to do this.', 'trainiq'), '', ['response' => 403]);
        }
        check_admin_referer('trainiq_course_text_refresh');
        self::forget();
        wp_safe_redirect(add_query_arg('trainiq_course_texts', 'refreshed', admin_url('admin.php?page=trainiq-settings')));
        exit;
    }

    /** Drops every kept text; the last good copies stay for when Trainiq is down. */
    public static function forget(): void
    {
        update_option(self::GENERATION, self::generation() + 1, false);
    }

    private static function generation(): int
    {
        return (int) get_option(self::GENERATION, 0);
    }

    /** The course on this connection: the Trainiq's address and key with the slug. */
    private static function source(string $course, string $instanceUrl, string $apiKey): string
    {
        return md5(rtrim($instanceUrl, '/') . "\n" . $apiKey . "\n" . $course);
    }

    private static function key(string $source): string
    {
        return 'trainiq_ct_' . self::generation() . '_' . $source;
    }

    private static function lastKey(string $source): string
    {
        return 'trainiq_course_text_last_' . $source;
    }

    /** What is wrong, for someone who can fix it; a visitor sees nothing. */
    private static function notice(string $text): string
    {
        return current_user_can('edit_posts') ? '<p style="color: red;">' . esc_html($text) . '</p>' : '';
    }
}
