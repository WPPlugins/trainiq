<?php

namespace Trainiq;

defined('ABSPATH') || exit;

class Block
{
    public static function init(): void
    {
        add_action('init', [self::class, 'register_block']);
        add_action('enqueue_block_editor_assets', [self::class, 'enqueue_editor_assets']);
    }

    public static function register_block(): void
    {
        register_block_type('trainiq/kalender', [
            'render_callback' => [self::class, 'render'],
            'attributes' => [
                'cursus' => ['type' => 'string', 'default' => ''],
                'categorie' => ['type' => 'string', 'default' => ''],
                'locatie' => ['type' => 'string', 'default' => ''],
                'search' => ['type' => 'string', 'default' => ''],
            ],
        ]);
    }

    public static function enqueue_editor_assets(): void
    {
        // Fetch courses for the dropdown
        $courses = Api::call('/api/cursussen');

        wp_enqueue_script(
            'trainiq-block-editor',
            TRAINIQ_URL . 'assets/js/block-editor.js',
            ['wp-blocks', 'wp-element', 'wp-components', 'wp-block-editor'],
            TRAINIQ_VERSION,
            true
        );

        wp_localize_script('trainiq-block-editor', 'trainiqBlockData', [
            'courses' => $courses ?: [],
            'instanceUrl' => get_option('trainiq_instance_url', ''),
            'isConnected' => !empty(get_option('trainiq_api_key', '')),
        ]);
    }

    public static function render(array $attributes): string
    {
        // Reuse the shortcode renderer
        return Shortcode::render([
            'cursus' => $attributes['cursus'] ?? '',
            'categorie' => $attributes['categorie'] ?? '',
            'locatie' => $attributes['locatie'] ?? '',
            'search' => $attributes['search'] ?? '',
            'toon_prijs' => 'ja',
        ]);
    }
}
