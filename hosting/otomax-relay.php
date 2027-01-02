<?php
declare(strict_types=1);

/**
 * NcPulsa Otomax relay.
 * Upload as a NEW file (otomax-relay.php); do not replace digiflazz-relay.php.
 * Requires config-otomax.php beside this file (or update the require path
 * if the config is stored outside the public web directory).
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');

function respond(int $status, array $body): void {
    http_response_code($status);
    echo json_encode($body, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}
if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, ['ok' => false, 'error' => 'Method not allowed']);
}
define('NCPULSA_OTOMAX_RELAY', true);
$configFile = __DIR__ . '/config-otomax.php';
if (!is_file($configFile)) {
    respond(503, ['ok' => false, 'error' => 'Otomax relay config file is missing']);
}
require_once $configFile;
$secret = (string)NCPULSA_OTOMAX_RELAY_SECRET;
$provided = (string)($_SERVER['HTTP_X_NCPULSA_OTOMAX_KEY'] ?? '');
if (!hash_equals($secret, $provided)) {
    respond(401, ['ok' => false, 'error' => 'Unauthorized']);
}
$raw = file_get_contents('php://input');
if ($raw === false || strlen($raw) > 16384) respond(413, ['ok' => false, 'error' => 'Invalid request size']);
$input = json_decode($raw, true);
if (!is_array($input)) respond(400, ['ok' => false, 'error' => 'Invalid JSON']);

$action = (string)($input['action'] ?? '');
$payload = is_array($input['payload'] ?? null) ? $input['payload'] : [];
$apiCenter = trim((string)($payload['apiCenter'] ?? 'http://apirakan.com:9000/'));
$apiParts = parse_url($apiCenter);
$host = strtolower((string)($apiParts['host'] ?? ''));
$isProviderHost = $host === 'apirakan.com';
$isPublicIpv4 = filter_var($host, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4 | FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) !== false;
if (($apiParts['scheme'] ?? '') !== 'http' || (!$isProviderHost && !$isPublicIpv4) ||
    (int)($apiParts['port'] ?? 0) !== 9000 || isset($apiParts['user']) || isset($apiParts['pass']) ||
    isset($apiParts['query']) || isset($apiParts['fragment']) ||
    !in_array($apiParts['path'] ?? '/', ['', '/'], true)) {
    respond(400, ['ok' => false, 'error' => 'Invalid Otomax IP Center. Use provider hostname or public IPv4 on port 9000.']);
}
$api = 'http://' . $host . ':9000/';
$params = [];

$clean = static function (string $key, int $max = 128) use ($payload): string {
    $value = trim((string)($payload[$key] ?? ''));
    if ($value === '' || strlen($value) > $max || preg_match('/[\\r\\n\\x00]/', $value)) {
        respond(400, ['ok' => false, 'error' => 'Invalid field: ' . $key]);
    }
    return $value;
};

if ($action === 'transaction') {
    $authMode = (string)($payload['authMode'] ?? '');
    $params = [
        'product' => $clean('product', 100),
        'qty' => $clean('qty', 8),
        'dest' => $clean('dest', 80),
        'refID' => $clean('refID', 100),
        'memberID' => $clean('memberID', 100),
    ];
    if (!preg_match('/^[0-9]+$/', $params['qty'])) respond(400, ['ok' => false, 'error' => 'Invalid quantity']);
    if ($authMode === 'sign') {
        $params['sign'] = $clean('sign', 512);
    } elseif ($authMode === 'pin_password') {
        $params['pin'] = $clean('pin', 128);
        $params['password'] = $clean('password', 256);
    } else {
        respond(400, ['ok' => false, 'error' => 'Invalid auth mode']);
    }
    $path = 'trx';
} elseif ($action === 'balance') {
    $authMode = (string)($payload['authMode'] ?? '');
    $params = ['memberID' => $clean('memberID', 100)];
    if ($authMode === 'sign') {
        $params['sign'] = $clean('sign', 512);
    } elseif ($authMode === 'pin_password') {
        $params['pin'] = $clean('pin', 128);
        $params['password'] = $clean('password', 256);
    } else {
        respond(400, ['ok' => false, 'error' => 'Invalid auth mode']);
    }
    $path = 'balance';
} elseif ($action === 'status') {
    $authMode = (string)($payload['authMode'] ?? '');
    $params = [
        'refID' => $clean('refID', 100),
        'memberID' => $clean('memberID', 100),
        'check' => '1',
    ];
    if (!preg_match('/^[A-Za-z0-9._-]{3,100}$/', $params['refID'])) {
        respond(400, ['ok' => false, 'error' => 'Invalid REFID']);
    }
    if ($authMode === 'sign') {
        $params['sign'] = $clean('sign', 512);
    } elseif ($authMode === 'pin_password') {
        $params['pin'] = $clean('pin', 128);
        $params['password'] = $clean('password', 256);
    } else {
        respond(400, ['ok' => false, 'error' => 'Invalid auth mode']);
    }
    $path = 'trx';
} else {
    respond(400, ['ok' => false, 'error' => 'Unsupported action']);
}

if (!function_exists('curl_init')) respond(503, ['ok' => false, 'error' => 'PHP cURL extension is required']);
$url = $api . $path . '?' . http_build_query($params, '', '&', PHP_QUERY_RFC3986);
$curl = curl_init($url);
curl_setopt_array($curl, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_FOLLOWLOCATION => false,
    CURLOPT_CONNECTTIMEOUT => 8,
    CURLOPT_TIMEOUT => 25,
    CURLOPT_HTTPGET => true,
    CURLOPT_HTTPHEADER => ['Accept: text/plain, application/json'],
]);
$response = curl_exec($curl);
$status = (int)curl_getinfo($curl, CURLINFO_HTTP_CODE);
$curlErrno = (int)curl_errno($curl);
$curlError = (string)curl_error($curl);
$connectTime = (float)curl_getinfo($curl, CURLINFO_CONNECT_TIME);
$primaryIp = (string)curl_getinfo($curl, CURLINFO_PRIMARY_IP);
$localIp = (string)curl_getinfo($curl, CURLINFO_LOCAL_IP);
curl_close($curl);
$diagnostics = [
    'curl_errno' => $curlErrno,
    'curl_error' => $curlError,
    'connect_time_seconds' => $connectTime,
    'resolved_provider_ip' => $primaryIp,
    // This is the hosting interface address, NOT necessarily its public NAT/outbound IP.
    'hosting_local_interface_ip' => $localIp,
    'target_host' => $host,
    'target_port' => 9000,
];
if ($response === false) {
    $hint = 'Periksa koneksi outbound hosting ke apirakan.com:9000, firewall, DNS, dan apakah port TCP 9000 diizinkan.';
    if ($curlErrno === 6) $hint = 'DNS hosting gagal menerjemahkan apirakan.com. Periksa DNS resolver hosting.';
    elseif ($curlErrno === 7) $hint = 'Koneksi TCP ke IP Center ditolak/tidak dapat dibuka. Minta hosting mengizinkan koneksi outbound TCP port 9000.';
    elseif ($curlErrno === 28) $hint = 'Koneksi ke IP Center timeout. Minta hosting cek firewall/rute outbound TCP 9000 dan minta provider cek akses dari IPv4 outbound hosting.';
    respond(502, ['ok' => false, 'error' => 'Hosting relay gagal terhubung ke IP Center Otomax.', 'hint' => $hint, 'diagnostics' => $diagnostics]);
}
respond(200, [
    'ok' => true,
    'provider_http_status' => $status,
    'raw' => substr((string)$response, 0, 8000),
    'diagnostics' => $diagnostics,
]);
