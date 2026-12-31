<?php
declare(strict_types=1);

/**
 * NcPulsa Otomax relay secret.
 * Edit the value below with a random secret of at least 32 characters.
 * Keep this file private. Prefer storing it outside public_html when possible.
 */
if (!defined('NCPULSA_OTOMAX_RELAY')) {
    http_response_code(404);
    exit;
}

define('NCPULSA_OTOMAX_RELAY_SECRET', 'GANTI_DENGAN_SECRET_ACAK_MINIMAL_32_KARAKTER');

if (
    strlen(NCPULSA_OTOMAX_RELAY_SECRET) < 32 ||
    NCPULSA_OTOMAX_RELAY_SECRET === 'GANTI_DENGAN_SECRET_ACAK_MINIMAL_32_KARAKTER'
) {
    http_response_code(503);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['ok' => false, 'error' => 'Otomax relay secret is not configured']);
    exit;
}
