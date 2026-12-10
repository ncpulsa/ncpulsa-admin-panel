<?php
declare(strict_types=1);

/**
 * NcPulsa Digiflazz relay configuration template.
 *
 * INSTALLATION:
 * 1. Copy this file to relay-config.php on your hosting.
 * 2. Set a unique random secret of at least 32 characters.
 * 3. Use the same secret in the NcPulsa Worker configuration.
 *
 * IMPORTANT:
 * Never commit the real relay-config.php or expose its secret.
 */

if (!defined('NCPULSA_RELAY')) {
    http_response_code(403);
    exit('Forbidden');
}

// Replace this placeholder on the hosting server.
// Generate a long, random secret (at least 32 characters).
$NCPULSA_RELAY_SECRET = 'CHANGE_THIS_TO_A_RANDOM_SECRET_OF_AT_LEAST_32_CHARACTERS';
