<?php

namespace Trainiq;

defined('ABSPATH') || exit;

/**
 * Elementor integration — guarded by did_action('elementor/loaded') so the
 * plugin still loads cleanly on sites without Elementor installed.
 *
 * Widgets reuse Shortcode::render*() so the editor preview is pixel-identical
 * to the front-end output and there's no second renderer to keep in sync.
 */
class Elementor
{
    public static function init(): void
    {
        // No Elementor → silently skip. The block + shortcodes still work.
        if (!did_action('elementor/loaded')) {
            add_action('plugins_loaded', [self::class, 'maybeBoot'], 20);
            return;
        }
        self::boot();
    }

    public static function maybeBoot(): void
    {
        if (did_action('elementor/loaded')) {
            self::boot();
        }
    }

    private static function boot(): void
    {
        add_action('elementor/widgets/register', [self::class, 'registerWidgets']);

        // The preview iframe runs render() over AJAX, AFTER wp_head/wp_footer
        // have already fired — so wp_enqueue_script() inside the shortcode
        // never lands in the iframe HTML and widget.js is missing. Enqueue
        // proactively for the preview + editor contexts so the script + css
        // are always present when a Trainiq widget gets rendered.
        add_action('elementor/preview/enqueue_scripts', [self::class, 'enqueueWidgetAssets']);
        add_action('elementor/preview/enqueue_scripts', [self::class, 'enqueueSnippetAssets']);
        add_action('elementor/editor/before_enqueue_scripts', [self::class, 'enqueueWidgetAssets']);
        add_action('elementor/frontend/before_enqueue_scripts', [self::class, 'enqueueWidgetAssets']);
    }

    public static function registerWidgets($widgets_manager): void
    {
        require_once TRAINIQ_PATH . 'src/ElementorWidgets/CursussenWidget.php';
        require_once TRAINIQ_PATH . 'src/ElementorWidgets/KalenderWidget.php';
        require_once TRAINIQ_PATH . 'src/ElementorWidgets/CourseWidget.php';
        $widgets_manager->register(new ElementorWidgets\CursussenWidget());
        $widgets_manager->register(new ElementorWidgets\KalenderWidget());
        $widgets_manager->register(new ElementorWidgets\CourseWidget());
    }

    /**
     * The snippets' script and sheet in the preview iframe: a course widget
     * added while editing is rendered over AJAX, after the page's own
     * enqueues, so its dates would have no script to draw them. On the page
     * itself the shortcode enqueues them as it renders.
     */
    public static function enqueueSnippetAssets(): void
    {
        wp_enqueue_style('trainiq-snippets', TRAINIQ_URL . 'assets/css/snippets.css', [], Snippets::assetVersion());
        wp_enqueue_script('trainiq-snippets', TRAINIQ_URL . 'assets/js/snippets.js', [], Snippets::assetVersion(), true);
    }

    public static function enqueueWidgetAssets(): void
    {
        wp_enqueue_style('trainiq-widget', TRAINIQ_URL . 'assets/css/widget.css', [], TRAINIQ_VERSION);
        wp_enqueue_script('trainiq-widget', TRAINIQ_URL . 'assets/js/widget.js', [], TRAINIQ_VERSION, true);

        // Re-init the widget after Elementor swaps the preview iframe / renders
        // on the front-end. Depends on widget.js (uses its trainiqInitAllWidgets
        // global). Enqueued via wp_enqueue_script instead of an inline <script>
        // in each widget's render() (WP.org guideline: no raw inline JS).
        wp_enqueue_script('trainiq-elementor', TRAINIQ_URL . 'assets/js/elementor.js', ['trainiq-widget'], TRAINIQ_VERSION, true);
    }
}
