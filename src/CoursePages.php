<?php

namespace Trainiq;

defined('ABSPATH') || exit;

/**
 * Which page on this website is the page of a Trainiq course: a published
 * page that holds the booking calendar of that course, as the shortcode
 * [trainiq_kalender cursus="slug"], the Trainiq block or the Elementor widget.
 *
 * The course cards ([trainiq_courses]) open that page; a course without one
 * opens its page at Trainiq. Nobody keeps a list by hand: a course page
 * counts as soon as it is published, and the list is made again whenever a
 * page is saved, trashed or deleted. When two pages hold the same course,
 * the one changed last wins (Settings → Trainiq shows both).
 */
class CoursePages
{
    private const CACHE = 'trainiq_course_pages';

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
        delete_transient(self::CACHE);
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
     * The courses whose calendar this content holds: the shortcode (also inside
     * a shortcode block) and the Trainiq block. A calendar without a course
     * shows all courses, so it is the page of none.
     *
     * @return list<string>
     */
    public static function slugsIn(string $content): array
    {
        $slugs = [];
        // Read as WordPress reads it (do_shortcode): self-closing and enclosing
        // forms count; [[trainiq_kalender …]] is an escaped example that shows
        // as text, so it is the page of no course.
        if (preg_match_all('/' . get_shortcode_regex(['trainiq_kalender']) . '/', $content, $shortcodes, PREG_SET_ORDER)) {
            foreach ($shortcodes as $shortcode) {
                if ($shortcode[1] === '[' && ($shortcode[6] ?? '') === ']') {
                    continue;
                }
                $atts = shortcode_parse_atts($shortcode[3]);
                $slugs[] = is_array($atts) && is_string($atts['cursus'] ?? null) ? $atts['cursus'] : '';
            }
        }
        if (preg_match_all('/<!--\s*wp:trainiq\/kalender\s+(\{.*?\})\s*\/?-->/s', $content, $blocks)) {
            foreach ($blocks[1] as $json) {
                $attributes = json_decode($json, true);
                $slugs[] = is_array($attributes) && is_string($attributes['cursus'] ?? null) ? $attributes['cursus'] : '';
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
            if (is_string($value) && strpos($value, '[trainiq_kalender') !== false) {
                array_push($slugs, ...self::slugsIn($value));
            }
        });
        self::widgets($data, $slugs);

        return self::valid($slugs);
    }

    /** @param array<mixed> $elements @param list<string> $slugs */
    private static function widgets(array $elements, array &$slugs): void
    {
        if (($elements['widgetType'] ?? null) === 'trainiq_kalender' && is_string($elements['settings']['cursus'] ?? null)) {
            $slugs[] = $elements['settings']['cursus'];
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
        $block = '%' . $wpdb->esc_like('wp:trainiq/kalender') . '%';
        $in = implode(', ', array_fill(0, count($types), '%s'));
        $sql = "SELECT p.ID, p.post_content, p.post_password, m.meta_value AS elementor
            FROM {$wpdb->posts} p
            LEFT JOIN {$wpdb->postmeta} m ON m.post_id = p.ID AND m.meta_key = '_elementor_data'
            WHERE p.post_status = 'publish' AND p.post_type IN ($in)
              AND (p.post_content LIKE %s OR p.post_content LIKE %s OR m.meta_value LIKE %s)
            ORDER BY p.post_modified_gmt DESC, p.ID DESC";

        return $wpdb->get_results($wpdb->prepare($sql, ...array_merge($types, [$calendar, $block, $calendar])), ARRAY_A) ?: [];
    }
}
