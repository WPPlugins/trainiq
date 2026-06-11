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
    'trainiq_platform_name',
    'trainiq_connect_nonce',
    'trainiq_connect_nonce_expiry',
];

foreach ($trainiq_options as $trainiq_option) {
    delete_option($trainiq_option);
    delete_site_option($trainiq_option);
}
