<?php

namespace Trainiq;

class Api
{
    public static function register_routes(): void
    {
        // Server-to-server callback of an OAuth-style handshake — called
        // by the Trainiq instance, NOT by a logged-in WP user. Auth is a
        // one-time 64-char nonce that the WP admin generated via the
        // wp_ajax_trainiq_generate_nonce endpoint (gated by
        // current_user_can('manage_options')). check_permission()
        // validates + consumes that nonce so a missing/expired nonce
        // returns 4xx before handle_connect runs.
        register_rest_route('trainiq/v1', '/connect', [
            'methods' => 'POST',
            'callback' => [self::class, 'handle_connect'],
            'permission_callback' => [self::class, 'check_permission'],
        ]);
    }

    /**
     * REST permission_callback — validates + consumes the single-use
     * nonce that the WordPress admin just generated. Returning a WP_Error
     * makes the route respond with the correct status before the main
     * callback ever runs.
     *
     * @return true|\WP_Error
     */
    public static function check_permission(\WP_REST_Request $request)
    {
        $body = $request->get_json_params();
        $nonce = isset($body['nonce']) ? (string) $body['nonce'] : '';
        if ($nonce === '') {
            return new \WP_Error('trainiq_missing_nonce', 'Missing nonce', ['status' => 400]);
        }
        if (!Settings::validate_and_consume_nonce($nonce)) {
            return new \WP_Error('trainiq_invalid_nonce', 'Invalid or expired nonce', ['status' => 403]);
        }
        return true;
    }

    public static function handle_connect(\WP_REST_Request $request): \WP_REST_Response
    {
        $body = $request->get_json_params();
        $uuid = isset($body['uuid']) ? (string) $body['uuid'] : '';

        if ($uuid === '') {
            return new \WP_REST_Response(['success' => false, 'message' => 'Missing uuid'], 400);
        }
        if (!preg_match('/^[a-f0-9]{36}$/', $uuid)) {
            return new \WP_REST_Response(['success' => false, 'message' => 'Invalid UUID format'], 400);
        }

        // Nonce was already validated + consumed in check_permission().
        update_option('trainiq_api_key', $uuid);
        // The address this key was issued for: with another address saved it does not count there (Settings::connectionState).
        update_option('trainiq_key_instance_url', rtrim((string) get_option('trainiq_instance_url', ''), '/'));

        return new \WP_REST_Response(['success' => true, 'message' => 'Connected successfully'], 200);
    }

    /**
     * Make an authenticated API call to the Trainiq instance.
     */
    public static function call(string $endpoint, string $method = 'GET', array $body = []): ?array
    {
        // A key kept for another address is not sent here (Connection).
        $instanceUrl = Connection::instanceUrl();
        $apiKey = Connection::apiKey();

        if (!$instanceUrl || !$apiKey) {
            return null;
        }

        $args = [
            'method' => $method,
            'headers' => [
                'X-Api-Key' => $apiKey,
                'Content-Type' => 'application/json',
            ],
            'timeout' => 15,
        ];

        if ($method === 'POST' && !empty($body)) {
            $args['body'] = json_encode($body);
        }

        $url = rtrim($instanceUrl, '/') . $endpoint;
        $response = wp_remote_request($url, $args);

        if (is_wp_error($response)) {
            return null;
        }

        return json_decode(wp_remote_retrieve_body($response), true);
    }
}
