<?php

namespace Trainiq;

defined('ABSPATH') || exit;

/**
 * The course snippets as blocks: "Trainiq courses", "Trainiq upcoming dates"
 * and "Trainiq course dates". Each is its shortcode with the settings in the
 * block's side panel; in the editor the block shows the real cards and dates.
 * "Trainiq course" is [trainiq_course]: the course's text with its dates.
 */
class SnippetBlocks
{
    /** Block name => its shortcode. */
    public const BLOCKS = [
        'trainiq/courses' => 'trainiq_courses',
        'trainiq/upcoming' => 'trainiq_upcoming',
        'trainiq/dates' => 'trainiq_dates',
    ];
    /** Block attribute => shortcode attribute. */
    private const ATTRIBUTES = [
        'featured' => 'featured', 'category' => 'category', 'search' => 'search', 'course' => 'course',
        'limit' => 'limit', 'showPrice' => 'show_price', 'locale' => 'locale',
    ];

    public static function init(): void
    {
        add_action('init', [self::class, 'register']);
        add_action('enqueue_block_editor_assets', [self::class, 'enqueueEditorAssets']);
    }

    public static function register(): void
    {
        $attributes = [];
        foreach (array_keys(self::ATTRIBUTES) as $name) {
            $attributes[$name] = ['type' => 'string', 'default' => ''];
        }
        // The snippets' own sheet, also inside the editor: there the block shows the real cards and dates.
        wp_register_style('trainiq-snippets', TRAINIQ_URL . 'assets/css/snippets.css', [], Snippets::assetVersion());
        foreach (self::BLOCKS as $block => $tag) {
            register_block_type($block, [
                'render_callback' => static fn (array $set): string => self::render($set, $tag),
                'attributes' => $attributes,
                'editor_style' => 'trainiq-snippets',
            ]);
        }
        // The course's text with its dates ([trainiq_course]): the text comes from the server, also in the editor.
        register_block_type('trainiq/course', [
            'render_callback' => static fn (array $set): string => CourseText::render(['course' => is_scalar($set['course'] ?? null) ? (string) $set['course'] : '']),
            'attributes' => ['course' => ['type' => 'string', 'default' => '']],
            'editor_style' => 'trainiq-snippets',
        ]);
    }

    public static function enqueueEditorAssets(): void
    {
        // The same script as on the page draws the block in the editor, so what an editor sees is what a visitor gets.
        wp_enqueue_script('trainiq-snippets', TRAINIQ_URL . 'assets/js/snippets.js', [], Snippets::assetVersion(), true);
        wp_enqueue_script(
            'trainiq-snippet-blocks',
            TRAINIQ_URL . 'assets/js/block-snippets.js',
            ['wp-blocks', 'wp-element', 'wp-components', 'wp-block-editor', 'wp-i18n', 'wp-server-side-render', 'trainiq-snippets'],
            Snippets::assetVersion(),
            true
        );
        // The block's own texts in the site's language, from the plugin's languages folder.
        wp_set_script_translations('trainiq-snippet-blocks', 'trainiq', TRAINIQ_PATH . 'languages');
        wp_localize_script('trainiq-snippet-blocks', 'trainiqSnippetBlockData', [
            'courses' => self::courses(Api::call('/api/cursussen')),
            'isConnected' => Connection::apiKey() !== '',
            // What the preview in the editor loads with: the same address and key the published page carries.
            'instance' => Connection::instanceUrl(),
            'apiKey' => Connection::apiKey(),
            // And the school's language, as the published page carries it (Snippets::defaultLocale).
            'defaultLocale' => Snippets::defaultLocale(),
        ]);
    }

    /** @param array<string, mixed> $set the block's attributes */
    public static function render(array $set, string $tag): string
    {
        $atts = [];
        foreach (self::ATTRIBUTES as $name => $shortcode) {
            $atts[$shortcode] = is_scalar($set[$name] ?? null) ? (string) $set[$name] : '';
        }

        return Snippets::render($atts, null, $tag);
    }

    /**
     * The school's courses for the dropdowns: slug, name and category.
     * Nothing when the answer is no list (the school could not be reached).
     *
     * @param mixed $answer
     * @return array<int, array{slug: string, name: string, category: string}>
     */
    private static function courses($answer): array
    {
        if (!is_array($answer) || isset($answer['error'])) {
            return [];
        }
        $rows = [];
        foreach ($answer as $row) {
            if (is_array($row) && is_string($row['slug'] ?? null) && $row['slug'] !== '') {
                $rows[] = [
                    'slug' => $row['slug'],
                    'name' => is_string($row['name'] ?? null) ? $row['name'] : $row['slug'],
                    'category' => is_string($row['category'] ?? null) ? $row['category'] : '',
                ];
            }
        }

        return $rows;
    }
}
