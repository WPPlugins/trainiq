<?php
/**
 * Trainiq uninstall — runs when the plugin is deleted via the WordPress admin.
 * Removes every option this plugin stored, leaving no orphaned data behind.
 */

if (!defined('WP_UNINSTALL_PLUGIN')) {
    exit;
}

$trainiq_options = [
    'trainiq_instance_url',
    'trainiq_api_key',
    'trainiq_key_instance_url',
    'trainiq_platform_name',
    'trainiq_platform_locale',
    'trainiq_connect_nonce',
    'trainiq_connect_nonce_expiry',
];

foreach ($trainiq_options as $trainiq_option) {
    delete_option($trainiq_option);
    delete_site_option($trainiq_option);
}

// The course texts of [trainiq_course]: the last good copy per course (an option each) and the
// number that "fetch again" raises. The kept copies are transients and expire by themselves.
delete_option('trainiq_course_text_generation');
global $wpdb;
$wpdb->query($wpdb->prepare(
    "DELETE FROM {$wpdb->options} WHERE option_name LIKE %s",
    $wpdb->esc_like('trainiq_course_text_last_') . '%'
));
