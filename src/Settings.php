<?php

namespace Trainiq;

defined('ABSPATH') || exit;

class Settings
{
    public const CONNECTED = 'connected';
    public const REVOKED = 'revoked';
    public const NOT_CONNECTED = 'not_connected';

    /**
     * Whether the stored key still works: Trainiq refusing it (401) is "revoked"; no answer or another error leaves
     * it connected, as before. The key itself is never deleted here: a refusal that passes (a key restored in
     * Trainiq) brings every snippet page back without a new connection. Only the admin's own disconnect removes it.
     *
     * A key belongs to the address it was issued for (trainiq_key_instance_url, recorded on connect): with another
     * address saved it is "not connected" here, so the connect form shows, and it is never sent there (Astra A1 on
     * #1094). A key from before that record belongs to the address set now, as before.
     */
    public static function connectionState(string $instanceUrl, string $apiKey): string
    {
        if ($instanceUrl === '' || $apiKey === '') {
            return self::NOT_CONNECTED;
        }
        if (!Connection::keyFits($instanceUrl)) {
            return self::NOT_CONNECTED;
        }
        $response = wp_remote_get(rtrim($instanceUrl, '/') . '/api/cursussen', [
            'timeout' => 5,
            'headers' => ['X-Api-Key' => $apiKey],
        ]);

        return !is_wp_error($response) && wp_remote_retrieve_response_code($response) === 401 ? self::REVOKED : self::CONNECTED;
    }

    public static function init(): void
    {
        add_action('admin_menu', [self::class, 'add_menu']);
        add_action('wp_ajax_trainiq_generate_nonce', [self::class, 'generate_connect_nonce']);
        add_action('admin_enqueue_scripts', [self::class, 'enqueue_admin_scripts']);
        // The page's forms are handled before WordPress prints the admin header: a redirect from inside the page came
        // too late and left a blank page after disconnecting (evaluator on #1094).
        add_action('load-toplevel_page_trainiq-settings', [self::class, 'on_load']);
    }

    public static function on_load(): void
    {
        if (self::handle_post()) {
            exit;
        }
    }

    /**
     * The settings page's forms. Disconnecting removes the key and redirects back to the page (a redirect, not an
     * inline reload: WP.org plugin review asks every reload to go through a redirect or an enqueued script). Saving the
     * address stores it and lets the page show what it leads to.
     *
     * @return bool whether it redirected, so the request ends there
     */
    public static function handle_post(): bool
    {
        if (!current_user_can('manage_options')) {
            return false;
        }
        if (isset($_POST['trainiq_disconnect']) && check_admin_referer('trainiq_disconnect')) {
            delete_option('trainiq_api_key');
            delete_option('trainiq_key_instance_url');
            delete_option('trainiq_platform_name');
            wp_safe_redirect(admin_url('admin.php?page=trainiq-settings'));

            return true;
        }
        if (isset($_POST['trainiq_instance_url']) && check_admin_referer('trainiq_save_settings')) {
            $url = rtrim(sanitize_text_field(wp_unslash($_POST['trainiq_instance_url'])), '/');
            $previous = rtrim((string) get_option('trainiq_instance_url', ''), '/');
            // A key from before its address was recorded belongs to the address it was used with: recorded now, before
            // another address replaces it, so the key is not sent there (Astra A1 on #1094).
            if ($url !== $previous && $previous !== '' && (string) get_option('trainiq_api_key', '') !== ''
                && (string) get_option('trainiq_key_instance_url', '') === '') {
                update_option('trainiq_key_instance_url', $previous);
            }
            update_option('trainiq_instance_url', $url);
        }

        return false;
    }

    public static function add_menu(): void
    {
        add_menu_page(
            'Trainiq',
            'Trainiq',
            'manage_options',
            'trainiq-settings',
            [self::class, 'render_settings_page'],
            'data:image/svg+xml;base64,' . base64_encode('<svg viewBox="0 0 20 20" fill="white" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="4" width="16" height="12" rx="2" fill="none" stroke="white" stroke-width="1.5"/><path d="M6 4V2.5M14 4V2.5M2 8h16" fill="none" stroke="white" stroke-width="1.5"/><circle cx="7" cy="12" r="1.2" fill="white"/><circle cx="10" cy="12" r="1.2" fill="white" opacity="0.5"/><circle cx="13" cy="12" r="1.2" fill="white" opacity="0.3"/></svg>'),
            30
        );
    }

    public static function enqueue_admin_scripts(string $hook): void
    {
        if ($hook !== 'toplevel_page_trainiq-settings') return;
        wp_enqueue_script('trainiq-connect', TRAINIQ_URL . 'assets/js/connect.js', [], TRAINIQ_VERSION, true);
        wp_localize_script('trainiq-connect', 'trainiq_admin', [
            'ajax_url' => admin_url('admin-ajax.php'),
            'nonce' => wp_create_nonce('trainiq_connect'),
            // The button's and the alerts' words, in the site's language like the rest of the page.
            'i18n' => [
                'connecting' => __('Connecting…', 'trainiq'),
                'no_nonce' => __('Could not start the connection. Try again.', 'trainiq'),
                'failed' => __('The connection failed. Try again.', 'trainiq'),
            ],
        ]);
    }

    /**
     * Whether the address answers as a Trainiq (its public /api/ping). Its name is kept for the page, and its language
     * for the snippets' own texts when they cannot reach it (Snippets::defaultLocale): a refused key showed an English
     * "did not load" on a Dutch school's page.
     */
    public static function ping(string $instanceUrl): bool
    {
        $response = wp_remote_get(rtrim($instanceUrl, '/') . '/api/ping', ['timeout' => 5]);
        if (is_wp_error($response) || wp_remote_retrieve_response_code($response) !== 200) {
            return false;
        }
        $body = json_decode(wp_remote_retrieve_body($response), true);
        if (!is_array($body) || ($body['platform'] ?? null) !== 'trainiq') {
            return false;
        }
        update_option('trainiq_platform_name', (string) ($body['name'] ?? ''));
        $locale = strtolower((string) ($body['locale'] ?? ''));
        if (in_array($locale, ['nl', 'en', 'de'], true)) {
            update_option('trainiq_platform_locale', $locale);
        }

        return true;
    }

    public static function render_settings_page(): void
    {
        if (!current_user_can('manage_options')) return;

        // The forms were handled on the load- hook (handle_post), before any output: this only prints.
        $instanceUrl = get_option('trainiq_instance_url', '');
        $apiKey = get_option('trainiq_api_key', '');
        $platformName = get_option('trainiq_platform_name', '');
        $state = self::connectionState((string) $instanceUrl, (string) $apiKey);
        $connectionRevoked = $state === self::REVOKED;
        $isConnected = $state === self::CONNECTED;

        // Whether the address is a Trainiq; its name, and its language for the snippets' own texts (Snippets::defaultLocale).
        $isValid = $instanceUrl ? self::ping((string) $instanceUrl) : false;
        if ($isValid) {
            $platformName = (string) get_option('trainiq_platform_name', '');
        }

        ?>
        <div class="wrap">
            <h1><?php esc_html_e('Trainiq settings', 'trainiq'); ?></h1>

            <?php if ($connectionRevoked): ?>
                <div style="background: #FCEBEB; border: 1px solid #f09595; border-radius: 8px; padding: 16px; margin: 20px 0;">
                    <strong style="color: #A32D2D;"><?php esc_html_e('Connection withdrawn', 'trainiq'); ?></strong>
                    <p style="color: #666; margin-top: 4px;">
                        <?php esc_html_e('Trainiq refuses the stored key. Connect again below. The key is kept: once Trainiq accepts it again, the pages of this website work again at once.', 'trainiq'); ?>
                    </p>
                    <form method="post" style="margin-top: 10px;">
                        <?php wp_nonce_field('trainiq_disconnect'); ?>
                        <input type="hidden" name="trainiq_disconnect" value="1">
                        <button type="submit" class="button" style="color: #A32D2D;"><?php esc_html_e('Remove key', 'trainiq'); ?></button>
                    </form>
                </div>
            <?php endif; ?>

            <?php if ($isConnected): ?>
                <div style="background: #EAF3DE; border: 1px solid #97C459; border-radius: 8px; padding: 16px; margin: 20px 0;">
                    <strong style="color: #3B6D11;">✓ <?php
                        /* translators: %s: the name of the training provider's Trainiq. */
                        echo esc_html(sprintf(__('Connected to %s', 'trainiq'), $platformName ?: 'Trainiq'));
                    ?></strong>
                    <p style="color: #666; margin-top: 4px;">
                        <?php esc_html_e('Platform:', 'trainiq'); ?> <a href="<?php echo esc_url($instanceUrl); ?>" target="_blank" style="color: #185FA5;"><?php echo esc_html($instanceUrl); ?> ↗</a><br>
                        <?php esc_html_e('API key:', 'trainiq'); ?> <code><?php echo esc_html(substr($apiKey, 0, 8) . '...'); ?></code>
                    </p>
                    <form method="post" style="margin-top: 10px;">
                        <?php wp_nonce_field('trainiq_disconnect'); ?>
                        <input type="hidden" name="trainiq_disconnect" value="1">
                        <button type="submit" class="button" style="color: #A32D2D;"><?php esc_html_e('Disconnect', 'trainiq'); ?></button>
                    </form>
                </div>
            <?php else: ?>

                <form method="post" style="margin: 20px 0;">
                    <?php wp_nonce_field('trainiq_save_settings'); ?>
                    <table class="form-table">
                        <tr>
                            <th><label for="trainiq_instance_url"><?php esc_html_e('Trainiq URL', 'trainiq'); ?></label></th>
                            <td>
                                <input type="url" id="trainiq_instance_url" name="trainiq_instance_url"
                                       value="<?php echo esc_attr($instanceUrl); ?>"
                                       placeholder="https://jouwopleiding.trainiq.nl"
                                       class="regular-text" required>
                                <p class="description"><?php esc_html_e('The address of your Trainiq platform.', 'trainiq'); ?></p>
                            </td>
                        </tr>
                    </table>
                    <p class="submit">
                        <input type="submit" class="button-primary" value="<?php esc_attr_e('Save URL', 'trainiq'); ?>">
                    </p>
                </form>

                <?php if ($instanceUrl && $isValid): ?>
                    <div style="background: #E6F1FB; border: 1px solid #B5D4F4; border-radius: 8px; padding: 16px; margin: 20px 0;">
                        <strong style="color: #185FA5;"><?php
                            /* translators: %s: the name of the training provider's Trainiq. */
                            echo esc_html(sprintf(__('Platform found: %s', 'trainiq'), $platformName));
                        ?></strong>
                        <p style="color: #666; margin: 8px 0;"><?php esc_html_e('Click the button to authorise the connection.', 'trainiq'); ?></p>
                        <button type="button" id="trainiq-connect-btn" class="button button-primary"
                                data-instance-url="<?php echo esc_attr($instanceUrl); ?>">
                            <?php
                            /* translators: %s: the name of the training provider's Trainiq. */
                            echo esc_html(sprintf(__('Connect to %s', 'trainiq'), $platformName ?: 'Trainiq'));
                            ?>
                        </button>
                    </div>
                <?php elseif ($instanceUrl && !$isValid): ?>
                    <div style="background: #FCEBEB; border: 1px solid #f09595; border-radius: 8px; padding: 16px; margin: 20px 0;">
                        <strong style="color: #A32D2D;"><?php esc_html_e('Platform not reachable', 'trainiq'); ?></strong>
                        <p style="color: #666;"><?php esc_html_e('Check the address and try again. It must lead to an active Trainiq platform.', 'trainiq'); ?></p>
                    </div>
                <?php endif; ?>

            <?php endif; ?>

            <hr>
            <h2><?php esc_html_e('Shortcode', 'trainiq'); ?></h2>
            <p><?php esc_html_e('Use this shortcode on your course pages:', 'trainiq'); ?></p>
            <code>[trainiq_kalender cursus="bhv-basis"]</code>
            <p class="description"><?php
                echo wp_kses(sprintf(
                    /* translators: %s: an example course slug. */
                    __('Replace %s with the course\'s slug in Trainiq.', 'trainiq'),
                    '<code>bhv-basis</code>'
                ), ['code' => []]);
            ?></p>

            <?php self::render_course_pages(); ?>
            <?php self::render_course_texts(); ?>
        </div>
        <?php
    }

    /**
     * [trainiq_course]: the course texts come from Trainiq and are kept for an
     * hour; this fetches them again at once, after a change in Trainiq.
     */
    private static function render_course_texts(): void
    {
        ?>
        <h2><?php esc_html_e('Course texts from Trainiq', 'trainiq'); ?></h2>
        <p><?php
            echo wp_kses(sprintf(
                /* translators: %s: the course text shortcode. */
                __('%s shows the course text you write in Trainiq, with the course dates below it. A page with it is that course\'s page. The text is kept on this website for an hour, so a change in Trainiq shows within the hour.', 'trainiq'),
                '<code>[trainiq_course course="…"]</code>'
            ), ['code' => []]);
        ?></p>
        <?php if (isset($_GET['trainiq_course_texts']) && $_GET['trainiq_course_texts'] === 'refreshed'): ?>
            <div class="notice notice-success inline"><p><?php esc_html_e('The course texts are fetched again on the next visit of each page.', 'trainiq'); ?></p></div>
        <?php endif; ?>
        <form method="post" action="<?php echo esc_url(admin_url('admin-post.php')); ?>">
            <?php wp_nonce_field('trainiq_course_text_refresh'); ?>
            <input type="hidden" name="action" value="trainiq_course_text_refresh">
            <button type="submit" class="button"><?php esc_html_e('Fetch the course texts again', 'trainiq'); ?></button>
        </form>
        <?php
    }

    /**
     * The course pages the plugin found (CoursePages): a page with the
     * calendar of a course is that course's page, and the course cards open
     * it. Only shown, nothing to fill in.
     */
    private static function render_course_pages(): void
    {
        $found = CoursePages::found();
        ksort($found);
        ?>
        <h2><?php esc_html_e('Course pages on this website', 'trainiq'); ?></h2>
        <p><?php
            echo wp_kses(sprintf(
                /* translators: 1: the calendar shortcode, 2: the course cards shortcode, 3: the course dates shortcode, 4: the course text shortcode. */
                __('A published page with the booking calendar of a course (%1$s, the Trainiq block or the Elementor widget), the dates of a course (%3$s or the Trainiq course dates block) or the text of a course (%4$s, the Trainiq course block or its Elementor widget) is that course\'s page. The course cards of %2$s open that page. A course without its own page opens its page on Trainiq.', 'trainiq'),
                '<code>[trainiq_kalender cursus="…"]</code>',
                '<code>[trainiq_courses]</code>',
                '<code>[trainiq_dates course="…"]</code>',
                '<code>[trainiq_course course="…"]</code>'
            ), ['code' => []]);
        ?></p>
        <?php if ($found === []): ?>
            <p class="description"><?php esc_html_e('No course pages found yet.', 'trainiq'); ?></p>
        <?php else: ?>
            <table class="widefat striped" style="max-width: 900px;">
                <thead><tr><th><?php esc_html_e('Course (slug)', 'trainiq'); ?></th><th><?php esc_html_e('Page', 'trainiq'); ?></th></tr></thead>
                <tbody>
                <?php foreach ($found as $slug => $ids): ?>
                    <tr>
                        <td><code><?php echo esc_html($slug); ?></code></td>
                        <td>
                            <a href="<?php echo esc_url((string) get_permalink($ids[0])); ?>"><?php echo esc_html(get_the_title($ids[0]) ?: '#' . $ids[0]); ?></a>
                            <?php if (count($ids) > 1): ?>
                                <p class="description" style="color: #A32D2D;">
                                    <?php esc_html_e('This course is on more than one page. The card opens the page that was updated last. Also on:', 'trainiq'); ?>
                                    <?php echo implode(', ', array_map(static fn (int $id): string => '<a href="' . esc_url((string) get_permalink($id)) . '">' . esc_html(get_the_title($id) ?: '#' . $id) . '</a>', array_slice($ids, 1))); ?>
                                </p>
                            <?php endif; ?>
                        </td>
                    </tr>
                <?php endforeach; ?>
                </tbody>
            </table>
        <?php endif; ?>
        <?php
    }

    public static function generate_connect_nonce(): void
    {
        check_ajax_referer('trainiq_connect');

        if (!current_user_can('manage_options')) {
            wp_send_json_error('Unauthorized', 403);
        }

        $nonce = wp_generate_password(64, false);
        update_option('trainiq_connect_nonce', $nonce);
        update_option('trainiq_connect_nonce_expiry', time() + 600); // 10 minutes

        wp_send_json_success(['nonce' => $nonce]);
    }

    public static function validate_and_consume_nonce(string $nonce): bool
    {
        $stored = get_option('trainiq_connect_nonce', '');
        $expiry = (int) get_option('trainiq_connect_nonce_expiry', 0);

        if (!$stored || !$expiry || time() > $expiry) {
            return false;
        }

        if (!hash_equals($stored, $nonce)) {
            return false;
        }

        // One-time use
        delete_option('trainiq_connect_nonce');
        delete_option('trainiq_connect_nonce_expiry');

        return true;
    }
}
