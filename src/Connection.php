<?php

namespace Trainiq;

/**
 * The address and key everything in the plugin uses: the API calls, the course texts, the snippets, the shortcodes
 * and the editor blocks.
 *
 * A key belongs to the address it was issued for (trainiq_key_instance_url, recorded on connect). With another
 * address saved, the key is kept but not used: it would otherwise go to that other address, from the server and
 * from visitors' browsers (Astra A1/A3 on #1094). A key from before that record belongs to the address set now.
 */
final class Connection
{
    public static function instanceUrl(): string
    {
        return rtrim((string) get_option('trainiq_instance_url', ''), '/');
    }

    /** The stored key when it may be used with the address saved now, else ''. */
    public static function apiKey(): string
    {
        return self::keyFits(self::instanceUrl()) ? (string) get_option('trainiq_api_key', '') : '';
    }

    /** Whether the stored key may be sent to this address: the one it was issued for, or any when none is recorded. */
    public static function keyFits(string $instanceUrl): bool
    {
        $keyFor = rtrim((string) get_option('trainiq_key_instance_url', ''), '/');

        return $keyFor === '' || $keyFor === rtrim($instanceUrl, '/');
    }
}
