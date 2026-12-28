<?php
declare(strict_types=1);

/**
 * NcPulsa Digiflazz-only Buyer API relay.
 * PHP 7.2+ and cURL extension required.
 * This is an API forwarder only; it does not use Otomax.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');

ini_set('display_errors', '0');
error_reporting(E_ALL);

function relay_json(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    relay_json(405, array('ok' => false, 'error' => 'Method not allowed. Use POST.'));
}

if (!extension_loaded('curl')) {
    relay_json(500, array('ok' => false, 'error' => 'PHP cURL extension is not enabled.'));
}

$configFile = __DIR__ . '/relay-config.php';
if (!is_file($configFile) || !is_readable($configFile)) {
    relay_json(500, array('ok' => false, 'error' => 'Relay config file is missing or unreadable.'));
}

define('NCPULSA_RELAY', true);
require_once $configFile;

$expectedSecret = isset($NCPULSA_RELAY_SECRET) ? (string)$NCPULSA_RELAY_SECRET : '';
$providedSecret = isset($_SERVER['HTTP_X_NCPULSA_RELAY_KEY']) ? (string)$_SERVER['HTTP_X_NCPULSA_RELAY_KEY'] : '';

if ($expectedSecret === '' || strlen($expectedSecret) < 32) {
    relay_json(500, array('ok' => false, 'error' => 'Relay secret is not configured correctly.'));
}
if ($providedSecret === '' || !hash_equals($expectedSecret, $providedSecret)) {
    relay_json(401, array('ok' => false, 'error' => 'Unauthorized relay request.'));
}

$rawInput = file_get_contents('php://input');
if ($rawInput === false || strlen($rawInput) > 1048576) {
    relay_json(413, array('ok' => false, 'error' => 'Request body is empty or too large.'));
}
$input = json_decode($rawInput, true);
if (!is_array($input)) {
    relay_json(400, array('ok' => false, 'error' => 'Invalid JSON request body.'));
}

$action = isset($input['action']) ? (string)$input['action'] : '';
$payload = isset($input['payload']) ? $input['payload'] : null;

if ($action === 'health') {
    relay_json(200, array('ok' => true, 'service' => 'ncpulsa-digiflazz-relay', 'version' => 1));
}

if ($action === 'ip_check') {
    $ch = curl_init('https://api.ipify.org');
    curl_setopt_array($ch, array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => 15,
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
        CURLOPT_FOLLOWLOCATION => false,
        CURLOPT_PROTOCOLS => CURLPROTO_HTTPS
    ));
    $ip = curl_exec($ch);
    $curlError = curl_error($ch);
    $httpStatus = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    if ($ip === false || $httpStatus < 200 || $httpStatus >= 300) {
        relay_json(502, array('ok' => false, 'error' => 'Unable to determine hosting outbound IP.', 'detail' => $curlError));
    }
    relay_json(200, array('ok' => true, 'outgoing_ip' => trim((string)$ip)));
}

if (!is_array($payload)) {
    relay_json(400, array('ok' => false, 'error' => 'Missing API payload.'));
}

if ($action === 'transaction') {
    $endpoint = 'https://api.digiflazz.com/v1/transaction';
} elseif ($action === 'balance') {
    $endpoint = 'https://api.digiflazz.com/v1/cek-saldo';
} elseif ($action === 'price_list') {
    $endpoint = 'https://api.digiflazz.com/v1/price-list';
} elseif ($action === 'inquiry_pln') {
    $endpoint = 'https://api.digiflazz.com/v1/inquiry-pln';
} elseif ($action === 'deposit') {
    $endpoint = 'https://api.digiflazz.com/v1/deposit';
} else {
    relay_json(400, array('ok' => false, 'error' => 'Unsupported relay action.'));
}

$requestBody = json_encode($payload, JSON_UNESCAPED_SLASHES);
if ($requestBody === false) {
    relay_json(400, array('ok' => false, 'error' => 'Unable to encode Digiflazz payload.'));
}

$ch = curl_init($endpoint);
curl_setopt_array($ch, array(
    CURLOPT_POST => true,
    CURLOPT_POSTFIELDS => $requestBody,
    CURLOPT_HTTPHEADER => array(
        'Content-Type: application/json',
        'Accept: application/json',
        'Content-Length: ' . strlen($requestBody)
    ),
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 10,
    // Balance and catalog requests use a 25-second cap; transaction requests retain 40 seconds.
    // Worker waits up to 50 seconds so it does not cut off the relay's transaction window.
    CURLOPT_TIMEOUT => ($action === 'transaction' ? 40 : 25),
    CURLOPT_SSL_VERIFYPEER => true,
    CURLOPT_SSL_VERIFYHOST => 2,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_PROTOCOLS => CURLPROTO_HTTPS
));

$responseBody = curl_exec($ch);
$curlError = curl_error($ch);
$httpStatus = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($responseBody === false || $httpStatus === 0) {
    error_log('NcPulsa Digiflazz relay transport error: ' . $curlError);
    relay_json(502, array(
        'ok' => false,
        'error' => 'Hosting could not receive a response from Digiflazz.',
        'detail' => $curlError
    ));
}

/*
 * Keep the provider response as a raw JSON string. Worker parses this exact
 * response and uses the real provider HTTP status for existing settlement logic.
 * A provider HTTP 4xx/5xx is still a received response, not a relay transport error.
 */
relay_json(200, array(
    'ok' => true,
    'http_status' => $httpStatus,
    'response' => (string)$responseBody
));
