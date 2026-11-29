<?php
declare(strict_types=1);

/*
 * NcPulsa HTTPS-to-SMTP bridge for IndoWebsite hosting.
 *
 * Credentials are loaded from a PHP config file OUTSIDE public_html:
 *   dirname($_SERVER['DOCUMENT_ROOT']) . '/ncpulsa-mail-config.php'
 *
 * Environment variables remain supported as a fallback:
 * NCPULSA_MAIL_SECRET, NCPULSA_SMTP_USER, NCPULSA_SMTP_PASS
 *
 * SMTP: implicit SSL, mail.ncpulsa.my.id:465
 */
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

function reply(int $status, array $data): never {
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    reply(405, ['error' => 'Method not allowed']);
}

// Read private configuration from the directory immediately above public_html.
$documentRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), DIRECTORY_SEPARATOR);
$configPath = $documentRoot !== ''
    ? dirname($documentRoot) . DIRECTORY_SEPARATOR . 'ncpulsa-mail-config.php'
    : '';

$config = [];
if ($configPath !== '' && is_file($configPath) && is_readable($configPath)) {
    $loaded = require $configPath;
    if (is_array($loaded)) $config = $loaded;
}

$expected = (string)($config['NCPULSA_MAIL_SECRET'] ?? getenv('NCPULSA_MAIL_SECRET') ?: '');
$provided = (string)($_SERVER['HTTP_X_NCPULSA_MAIL_SECRET'] ?? '');
if ($expected === '' || !hash_equals($expected, $provided)) {
    reply(403, ['error' => 'Forbidden']);
}

$user = (string)($config['NCPULSA_SMTP_USER'] ?? getenv('NCPULSA_SMTP_USER') ?: '');
$pass = (string)($config['NCPULSA_SMTP_PASS'] ?? getenv('NCPULSA_SMTP_PASS') ?: '');
if ($user !== 'noreply@ncpulsa.my.id' || $pass === '') {
    error_log('NcPulsa SMTP bridge: private SMTP configuration is missing or invalid');
    reply(503, ['error' => 'SMTP not configured']);
}

$input = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($input)) reply(400, ['error' => 'Invalid message']);

$to = filter_var((string)($input['to'] ?? ''), FILTER_VALIDATE_EMAIL);
$subject = trim((string)($input['subject'] ?? ''));
$text = (string)($input['text'] ?? '');
if (!$to || $subject === '' || strlen($subject) > 180 || $text === '' || strlen($text) > 8000) {
    reply(400, ['error' => 'Invalid message']);
}

function smtpRead($socket): string {
    $response = '';
    while (($line = fgets($socket, 515)) !== false) {
        $response .= $line;
        if (isset($line[3]) && $line[3] === ' ') break;
    }
    return $response;
}

function smtpExpect($socket, array $codes): string {
    $response = smtpRead($socket);
    $code = (int)substr($response, 0, 3);
    if (!in_array($code, $codes, true)) {
        throw new RuntimeException('SMTP rejected command: ' . $code);
    }
    return $response;
}

$socket = @stream_socket_client(
    'ssl://mail.ncpulsa.my.id:465',
    $errno,
    $errstr,
    15,
    STREAM_CLIENT_CONNECT
);
if (!$socket) {
    error_log('NcPulsa SMTP bridge: connection failed (' . $errno . ')');
    reply(502, ['error' => 'SMTP connection failed']);
}

stream_set_timeout($socket, 15);

try {
    smtpExpect($socket, [220]);
    fwrite($socket, "EHLO ncpulsa.my.id\r\n");
    smtpExpect($socket, [250]);
    fwrite($socket, "AUTH LOGIN\r\n");
    smtpExpect($socket, [334]);
    fwrite($socket, base64_encode($user) . "\r\n");
    smtpExpect($socket, [334]);
    fwrite($socket, base64_encode($pass) . "\r\n");
    smtpExpect($socket, [235]);

    fwrite($socket, "MAIL FROM:<noreply@ncpulsa.my.id>\r\n");
    smtpExpect($socket, [250]);
    fwrite($socket, "RCPT TO:<" . $to . ">\r\n");
    smtpExpect($socket, [250, 251]);
    fwrite($socket, "DATA\r\n");
    smtpExpect($socket, [354]);

    $safeSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $body = str_replace(["\r\n", "\r"], "\n", $text);
    $body = preg_replace('/(^|\n)\./', '$1..', $body);
    $headers = "From: NcPulsa <noreply@ncpulsa.my.id>\r\n";
    $headers .= "To: <" . $to . ">\r\nSubject: " . $safeSubject . "\r\n";
    $headers .= "MIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\n";
    $headers .= "Content-Transfer-Encoding: 8bit\r\n";

    fwrite($socket, $headers . "\r\n" . str_replace("\n", "\r\n", $body) . "\r\n.\r\n");
    smtpExpect($socket, [250]);
    fwrite($socket, "QUIT\r\n");
    fclose($socket);
    reply(200, ['ok' => true]);
} catch (Throwable $e) {
    if (is_resource($socket)) fclose($socket);
    error_log('NcPulsa SMTP bridge: ' . $e->getMessage());
    reply(502, ['error' => 'SMTP delivery failed']);
}
