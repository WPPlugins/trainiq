<?php

namespace Trainiq;

defined('ABSPATH') || exit;

/**
 * Which page on this website is the page of a Trainiq course: a published
 * page that holds the booking calendar of that course, as the shortcode
 * [trainiq_kalender cursus="slug"], the Trainiq block or the Elementor widget,
 * or the dates of that course, as [trainiq_dates course="slug"] or the
 * "Trainiq course dates" block (2.1.1), or the course's text with its dates,
 * as [trainiq_course course="slug"], the "Trainiq course" block or its
 * Elementor widget (2.2.0).
 *
 * The course cards ([trainiq_courses]) open that page; a course without one
 * opens its page at Trainiq. Nobody keeps a list by hand: a course page
 * counts as soon as it is published, and the list is made again whenever a
 * page is saved, trashed or deleted. When two pages hold the same course,
 * the one changed last wins (Settings → Trainiq shows both).
 */
class CoursePages
{
    /**
     * The cached map. Its key names what it was found with: a map 2.1.0 cached knows only the calendar, so
     * after the update to 2.1.1 a card would point to Trainiq for up to a day while a dates page exists
     * (and a map 2.1.x cached knows no [trainiq_course] page).
     */
    public const CACHE = 'trainiq_course_pages_v3';

    /** Keys of earlier versions, removed so they don't linger in the options table. */
    private const OLD_CACHES = ['trainiq_course_pages', 'trainiq_course_pages_v2'];

    /** The shortcodes that make a page a course's page, with the attribute that names the course. */
    private const SHORTCODES = ['trainiq_kalender' => 'cursus', 'trainiq_dates' => 'course', 'trainiq_course' => 'course'];

    /** The same for the blocks. */
    private const BLOCKS = ['trainiq/kalender' => 'cursus', 'trainiq/dates' => 'course', 'trainiq/course' => 'course'];

    /** The same for the Elementor widgets. */
    private const WIDGETS = ['trainiq_kalender' => 'cursus', 'trainiq_course' => 'course'];

    public static function init(): void
    {
        foreach (['save_post', 'deleted_post', 'trashed_post', 'untrashed_post', 'elementor/editor/after_save'] as $hook) {
            add_action($hook, [self::class, 'forget']);
        }
        // Elementor keeps a page's content in a meta field it may write after the post itself.
        foreach (['added_post_meta', 'updated_post_meta', 'deleted_post_meta'] as $hook) {
            add_action($hook, [self::class, 'forgetOnElementorData'], 10, 3);
        }
    }

    public static function forget(): void
    {
        foreach ([self::CACHE, ...self::OLD_CACHES] as $key) {
            delete_transient($key);
        }
    }

    /** @param mixed $metaId @param mixed $postId */
    public static function forgetOnElementorData($metaId, $postId, $key): void
    {
        if ($key === '_elementor_data') {
            self::forget();
        }
    }

    /** @return array<string, string> course slug => the address of its page on this website */
    public static function map(): array
    {
        $cached = get_transient(self::CACHE);
        if (is_array($cached)) {
            return $cached;
        }
        $map = [];
        foreach (self::found() as $slug => $ids) {
            $url = get_permalink($ids[0]);
            if (is_string($url) && $url !== '') {
                $map[$slug] = $url;
            }
        }
        foreach (self::OLD_CACHES as $key) {
            delete_transient($key);
        }
        set_transient(self::CACHE, $map, DAY_IN_SECONDS);

        return $map;
    }

    /** @return array<string, list<int>> course slug => the pages that hold its calendar, changed last first */
    public static function found(): array
    {
        return self::fromPages(self::pages());
    }

    /**
     * @param iterable<array{ID: int|string, post_content?: string|null, post_password?: string|null, elementor?: string|null}> $pages changed last first
     * @return array<string, list<int>>
     */
    public static function fromPages(iterable $pages): array
    {
        $found = [];
        foreach ($pages as $page) {
            // A page behind a password is no page a visitor can book on.
            if ((string) ($page['post_password'] ?? '') !== '') {
                continue;
            }
            $slugs = array_merge(self::slugsIn((string) ($page['post_content'] ?? '')), self::slugsInElementor((string) ($page['elementor'] ?? '')));
            foreach (array_unique($slugs) as $slug) {
                if (!in_array((int) $page['ID'], $found[$slug] ?? [], true)) {
                    $found[$slug][] = (int) $page['ID'];
                }
            }
        }

        return $found;
    }

    /**
     * The courses whose calendar or dates this content holds: the shortcodes
     * (also inside a shortcode block) and the Trainiq blocks. A calendar
     * without a course shows all courses, so it is the page of none.
     *
     * @return list<string>
     */
    public static function slugsIn(string $content): array
    {
        $slugs = [];
        // Read as WordPress reads it (do_shortcode): self-closing and enclosing
        // forms count; [[trainiq_kalender …]] is an escaped example that shows
        // as text, so it is the page of no course.
        if (preg_match_all('/' . get_shortcode_regex(array_keys(self::SHORTCODES)) . '/', $content, $shortcodes, PREG_SET_ORDER)) {
            foreach ($shortcodes as $shortcode) {
                if ($shortcode[1] === '[' && ($shortcode[6] ?? '') === ']') {
                    continue;
                }
                $atts = shortcode_parse_atts($shortcode[3]);
                $name = self::SHORTCODES[$shortcode[2]];
                $slugs[] = is_array($atts) && is_string($atts[$name] ?? null) ? $atts[$name] : '';
            }
        }
        foreach (self::BLOCKS as $block => $name) {
            if (preg_match_all('/<!--\s*wp:' . preg_quote($block, '/') . '\s+(\{.*?\})\s*\/?-->/s', $content, $blocks)) {
                foreach ($blocks[1] as $json) {
                    $attributes = json_decode($json, true);
                    $slugs[] = is_array($attributes) && is_string($attributes[$name] ?? null) ? $attributes[$name] : '';
                }
            }
        }

        return self::valid($slugs);
    }

    /**
     * The same in an Elementor page: the Trainiq widget, and the shortcode in
     * any text of any widget (Elementor's own shortcode widget, a text field).
     *
     * @return list<string>
     */
    public static function slugsInElementor(string $json): array
    {
        $data = $json === '' ? null : json_decode($json, true);
        if (!is_array($data)) {
            return [];
        }
        $slugs = [];
        array_walk_recursive($data, static function ($value) use (&$slugs): void {
            if (is_string($value) && (strpos($value, '[trainiq_kalender') !== false || strpos($value, '[trainiq_dates') !== false || strpos($value, '[trainiq_course') !== false)) {
                array_push($slugs, ...self::slugsIn($value));
            }
        });
        self::widgets($data, $slugs);

        return self::valid($slugs);
    }

    /** @param array<mixed> $elements @param list<string> $slugs */
    private static function widgets(array $elements, array &$slugs): void
    {
        $name = self::WIDGETS[$elements['widgetType'] ?? ''] ?? null;
        if ($name !== null && is_string($elements['settings'][$name] ?? null)) {
            $slugs[] = $elements['settings'][$name];
        }
        foreach ($elements as $child) {
            if (is_array($child)) {
                self::widgets($child, $slugs);
            }
        }
    }

    /** @param list<string> $slugs @return list<string> */
    private static function valid(array $slugs): array
    {
        return array_values(array_unique(array_filter(array_map([Snippets::class, 'slug'], $slugs))));
    }

    /** @return list<array{ID: string, post_content: string, post_password: string, elementor: string|null}> the published pages and posts that mention the calendar */
    private static function pages(): array
    {
        global $wpdb;
        $types = array_values(array_diff(get_post_types(['public' => true]), ['attachment']));
        if ($types === []) {
            return [];
        }
        $calendar = '%' . $wpdb->esc_like('trainiq_kalender') . '%';
        $dates = '%' . $wpdb->esc_like('trainiq_dates') . '%';
        $block = '%' . $wpdb->esc_like('wp:trainiq/kalender') . '%';
        $datesBlock = '%' . $wpdb->esc_like('wp:trainiq/dates') . '%';
        // Also finds [trainiq_courses] and wp:trainiq/courses; slugsIn() reads only the exact names.
        $text = '%' . $wpdb->esc_like('trainiq_course') . '%';
        $textBlock = '%' . $wpdb->esc_like('wp:trainiq/course') . '%';
        $in = implode(', ', array_fill(0, count($types), '%s'));
        $sql = "SELECT p.ID, p.post_content, p.post_password, m.meta_value AS elementor
            FROM {$wpdb->posts} p
            LEFT JOIN {$wpdb->postmeta} m ON m.post_id = p.ID AND m.meta_key = '_elementor_data'
            WHERE p.post_status = 'publish' AND p.post_type IN ($in)
              AND (p.post_content LIKE %s OR p.post_content LIKE %s OR p.post_content LIKE %s OR p.post_content LIKE %s
                OR p.post_content LIKE %s OR p.post_content LIKE %s
                OR m.meta_value LIKE %s OR m.meta_value LIKE %s OR m.meta_value LIKE %s)
            ORDER BY p.post_modified_gmt DESC, p.ID DESC";

        return $wpdb->get_results($wpdb->prepare($sql, ...array_merge($types, [$calendar, $dates, $block, $datesBlock, $text, $textBlock, $calendar, $dates, $text])), ARRAY_A) ?: [];
    }
}
