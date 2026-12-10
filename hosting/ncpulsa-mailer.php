<?php
declare(strict_types=1);

/*
 * NcPulsa HTTPS-to-SMTP bridge.
 * Keep ncpulsa-mail-config.php outside public_html. It must return an array
 * containing NCPULSA_MAIL_SECRET, NCPULSA_SMTP_USER and NCPULSA_SMTP_PASS.
 * SMTP uses STARTTLS on pinwheel.indowebsite.net:587. The certificate
 * is verified against the SMTP hostname, not the mailbox domain.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');
header('X-Content-Type-Options: nosniff');

function reply(int $status, array $data): never
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    reply(405, ['error' => 'Method not allowed']);
}

/*
 * The config is intentionally one directory above DOCUMENT_ROOT.
 * Never move this file into public_html.
 */
$documentRoot = rtrim((string)($_SERVER['DOCUMENT_ROOT'] ?? ''), DIRECTORY_SEPARATOR);
$configPath = $documentRoot !== ''
    ? dirname($documentRoot) . DIRECTORY_SEPARATOR . 'ncpulsa-mail-config.php'
    : '';

$config = [];
if ($configPath !== '' && is_file($configPath) && is_readable($configPath)) {
    $loaded = require $configPath;
    if (is_array($loaded)) {
        $config = $loaded;
    }
}

$expected = (string)($config['NCPULSA_MAIL_SECRET'] ?? getenv('NCPULSA_MAIL_SECRET') ?: '');
$provided = (string)($_SERVER['HTTP_X_NCPULSA_MAIL_SECRET'] ?? '');
if ($expected === '' || !hash_equals($expected, $provided)) {
    reply(403, ['error' => 'Forbidden']);
}

$user = (string)($config['NCPULSA_SMTP_USER'] ?? getenv('NCPULSA_SMTP_USER') ?: '');
$pass = (string)($config['NCPULSA_SMTP_PASS'] ?? getenv('NCPULSA_SMTP_PASS') ?: '');
if ($user !== 'noreply@ncpulsa.my.id' || $pass === '') {
    error_log('NcPulsa mail bridge: SMTP_CONFIG_INVALID');
    reply(503, ['error' => 'SMTP not configured']);
}

$input = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($input)) {
    reply(400, ['error' => 'Invalid message']);
}

$to = filter_var((string)($input['to'] ?? ''), FILTER_VALIDATE_EMAIL);
$subject = trim((string)($input['subject'] ?? ''));
$text = (string)($input['text'] ?? '');
if (!$to || $subject === '' || strlen($subject) > 180 || $text === '' || strlen($text) > 8000) {
    reply(400, ['error' => 'Invalid message']);
}

/** Write the complete SMTP command/data even if PHP performs a partial write. */
function smtpWrite($socket, string $data): void
{
    $length = strlen($data);
    $written = 0;

    while ($written < $length) {
        $result = @fwrite($socket, substr($data, $written));
        if ($result === false || $result === 0) {
            throw new RuntimeException('smtp_write_failed');
        }
        $written += $result;
    }
}

/** Read a complete SMTP reply without retaining or logging server text. */
function smtpReadCode($socket): int
{
    $replyCode = null;

    while (($line = @fgets($socket, 515)) !== false) {
        if (!preg_match('/^(\d{3})([ -])/', $line, $matches)) {
            throw new RuntimeException('smtp_invalid_reply');
        }

        $lineCode = (int)$matches[1];
        if ($replyCode === null) {
            $replyCode = $lineCode;
        } elseif ($lineCode !== $replyCode) {
            throw new RuntimeException('smtp_inconsistent_reply');
        }

        if ($matches[2] === ' ') {
            return $replyCode;
        }
    }

    $meta = stream_get_meta_data($socket);
    if (!empty($meta['timed_out'])) {
        throw new RuntimeException('smtp_read_timeout');
    }

    throw new RuntimeException('smtp_read_failed');
}

function smtpExpect($socket, array $codes): int
{
    $code = smtpReadCode($socket);
    if (!in_array($code, $codes, true)) {
        throw new RuntimeException('smtp_rejected_' . $code);
    }
    return $code;
}

$smtpStage = 'connect';
$socket = @stream_socket_client(
    'tcp://pinwheel.indowebsite.net:587',
    $errno,
    $errstr,
    20,
    STREAM_CLIENT_CONNECT,
    stream_context_create([
        'ssl' => [
            'verify_peer' => true,
            'verify_peer_name' => true,
            'peer_name' => 'pinwheel.indowebsite.net',
            'SNI_enabled' => true,
        ],
    ])
);

if (!$socket) {
    error_log('NcPulsa mail bridge: stage=connect reason=connection_failed errno=' . (int)$errno);
    reply(502, ['error' => 'SMTP connection failed']);
}

stream_set_timeout($socket, 20);

try {
    $smtpStage = 'greeting';
    smtpExpect($socket, [220]);

    $smtpStage = 'ehlo';
    smtpWrite($socket, "EHLO ncpulsa.my.id\r\n");
    smtpExpect($socket, [250]);

    $smtpStage = 'starttls_command';
    smtpWrite($socket, "STARTTLS\r\n");
    smtpExpect($socket, [220]);

    $smtpStage = 'tls_handshake';
    $tls = @stream_socket_enable_crypto(
        $socket,
        true,
        STREAM_CRYPTO_METHOD_TLS_CLIENT
    );
    if ($tls !== true) {
        throw new RuntimeException('smtp_tls_negotiation_failed');
    }

    // RFC 3207 requires a fresh EHLO after the TLS session is established.
    $smtpStage = 'ehlo_after_tls';
    smtpWrite($socket, "EHLO ncpulsa.my.id\r\n");
    smtpExpect($socket, [250]);

    $smtpStage = 'auth_start';
    smtpWrite($socket, "AUTH LOGIN\r\n");
    smtpExpect($socket, [334]);

    $smtpStage = 'auth_username';
    smtpWrite($socket, base64_encode($user) . "\r\n");
    smtpExpect($socket, [334]);

    $smtpStage = 'auth_password';
    smtpWrite($socket, base64_encode($pass) . "\r\n");
    smtpExpect($socket, [235]);

    $smtpStage = 'mail_from';
    smtpWrite($socket, "MAIL FROM:<noreply@ncpulsa.my.id>\r\n");
    smtpExpect($socket, [250]);

    $smtpStage = 'recipient';
    smtpWrite($socket, "RCPT TO:<" . $to . ">\r\n");
    smtpExpect($socket, [250, 251]);

    $smtpStage = 'data_start';
    smtpWrite($socket, "DATA\r\n");
    smtpExpect($socket, [354]);

    $safeSubject = '=?UTF-8?B?' . base64_encode($subject) . '?=';
    $body = str_replace(["\r\n", "\r"], "\n", $text);
    $body = preg_replace('/(^|\n)\./', '$1..', $body);

    $headers = "From: NcPulsa <noreply@ncpulsa.my.id>\r\n";
    $headers .= "To: <" . $to . ">\r\n";
    $headers .= "Subject: " . $safeSubject . "\r\n";
    $headers .= "Date: " . date(DATE_RFC2822) . "\r\n";
    $headers .= "MIME-Version: 1.0\r\n";
    $headers .= "Content-Type: text/plain; charset=UTF-8\r\n";
    $headers .= "Content-Transfer-Encoding: 8bit\r\n";

    $smtpStage = 'message_data';
    smtpWrite(
        $socket,
        $headers . "\r\n" . str_replace("\n", "\r\n", $body) . "\r\n.\r\n"
    );
    smtpExpect($socket, [250]);

    $smtpStage = 'quit';
    @smtpWrite($socket, "QUIT\r\n");
    fclose($socket);
    reply(200, ['ok' => true]);
} catch (Throwable $e) {
    if (is_resource($socket)) {
        fclose($socket);
    }

    // Log only a controlled stage and machine-readable reason. Never log credentials,
    // authentication payloads, message body, recipient, or raw SMTP server responses.
    $reason = preg_match('/^(smtp_[a-z0-9_]+)$/', $e->getMessage(), $matches)
        ? $matches[1]
        : 'unexpected_error';
    error_log('NcPulsa mail bridge: stage=' . $smtpStage . ' reason=' . $reason);
    reply(502, ['error' => 'SMTP delivery failed']);
}
