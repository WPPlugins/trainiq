<?php
/**
 * Plugin Name: Trainiq
 * Description: Integreer het Trainiq boekingssysteem in je WordPress website.
 * Version: 2.3.0
 * Requires at least: 6.0
 * Requires PHP: 7.4
 * Author: Trainiq B.V.
 * Author URI: https://trainiq.nl
 * License: GPL v2 or later
 * License URI: https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain: trainiq
 * Domain Path: /languages
 */

if (!defined('ABSPATH')) exit;

define('TRAINIQ_PATH', plugin_dir_path(__FILE__));
define('TRAINIQ_URL', plugin_dir_url(__FILE__));

// Cache-bust assets automatically: derive the enqueue version from the
// widget.js mtime so editing the file is enough — no manual version bump
// needed for the asset URL. The plugin-header `Version:` above is still
// the value wp.org and plugin lists read; the two are intentionally
// decoupled. Falls back to a string when stat() fails.
$trainiqWidgetMtime = @filemtime(TRAINIQ_PATH . 'assets/js/widget.js');
define('TRAINIQ_VERSION', $trainiqWidgetMtime ? (string) $trainiqWidgetMtime : '1.0.0');

require_once TRAINIQ_PATH . 'src/Connection.php';
require_once TRAINIQ_PATH . 'src/Settings.php';
require_once TRAINIQ_PATH . 'src/Api.php';
require_once TRAINIQ_PATH . 'src/Shortcode.php';
require_once TRAINIQ_PATH . 'src/Block.php';
require_once TRAINIQ_PATH . 'src/Snippets.php';
require_once TRAINIQ_PATH . 'src/CourseText.php';
require_once TRAINIQ_PATH . 'src/CoursePages.php';
require_once TRAINIQ_PATH . 'src/SnippetBlocks.php';
require_once TRAINIQ_PATH . 'src/Elementor.php';

add_action('init', function () {
    // The texts of the newer shortcodes and blocks are English in the code; Dutch ships with the plugin.
    load_plugin_textdomain('trainiq', false, dirname(plugin_basename(__FILE__)) . '/languages');
    Trainiq\Settings::init();
    Trainiq\Shortcode::init();
    Trainiq\Snippets::init();
    Trainiq\CourseText::init();
});

Trainiq\Block::init();
Trainiq\CoursePages::init();
Trainiq\SnippetBlocks::init();
Trainiq\Elementor::init();

add_action('rest_api_init', function () {
    Trainiq\Api::register_routes();
});

// Redirect to settings on activation
register_activation_hook(__FILE__, function () {
    add_option('trainiq_do_activation_redirect', true);
});

add_action('admin_init', function () {
    if (!get_option('trainiq_do_activation_redirect', false)) {
        return;
    }
    delete_option('trainiq_do_activation_redirect');
    // Don't redirect during bulk activation — would break WP's flow.
    if (isset($_GET['activate-multi'])) {
        return;
    }
    wp_safe_redirect(admin_url('admin.php?page=trainiq-settings'));
    exit;
});
