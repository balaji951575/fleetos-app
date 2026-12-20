<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function respond(int $status, array $body): never {
    http_response_code($status);
    echo json_encode($body);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    respond(405, ['error' => 'Method not allowed.']);
}

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
if ($origin !== '') {
    $host = strtolower((string) parse_url($origin, PHP_URL_HOST));
    $allowed = ['balusolutions.in', 'www.balusolutions.in'];
    if (!in_array($host, $allowed, true)) {
        respond(403, ['error' => 'Request origin not allowed.']);
    }
}

$raw = file_get_contents('php://input');
$body = json_decode($raw ?: '', true);
if (!is_array($body)) {
    respond(400, ['error' => 'Invalid request data.']);
}

$clean = static function ($value, int $max = 2000): string {
    if (!is_string($value)) return '';
    return mb_substr(trim($value), 0, $max, 'UTF-8');
};

// Honeypot: silently accept automated submissions without sending mail.
if ($clean($body['website'] ?? '', 200) !== '') {
    respond(200, ['ok' => true]);
}

$name = $clean($body['name'] ?? '', 120);
$company = $clean($body['company'] ?? '', 160);
$phone = $clean($body['phone'] ?? '', 40);
$email = $clean($body['email'] ?? '', 254);
$fleetSize = $clean($body['fleet_size'] ?? '', 60);
$plan = $clean($body['plan'] ?? '', 60);
$message = $clean($body['message'] ?? '', 3000);

if ($name === '' || $phone === '') {
    respond(400, ['error' => 'Please provide your name and mobile number.']);
}
if ($email !== '' && !filter_var($email, FILTER_VALIDATE_EMAIL)) {
    respond(400, ['error' => 'Please enter a valid email address.']);
}

$configPath = __DIR__ . '/config.php';
if (!is_file($configPath)) {
    respond(500, ['error' => 'Email service is not configured yet.']);
}
$config = require $configPath;
$apiKey = is_array($config) ? ($config['resend_api_key'] ?? '') : '';
if (!is_string($apiKey) || $apiKey === '') {
    respond(500, ['error' => 'Email service is not configured yet.']);
}

$rows = [
    ['Name', $name],
    ['Company', $company],
    ['Mobile', $phone],
    ['Work email', $email],
    ['Fleet size', $fleetSize],
    ['Interested plan', $plan],
    ['Message', $message],
];
$escape = static fn(string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
$tableRows = '';
$textRows = [];
foreach ($rows as [$label, $value]) {
    $display = $value !== '' ? $value : '—';
    $tableRows .= '<tr><td style="font-weight:bold;vertical-align:top;padding:8px">' . $escape($label) .
        '</td><td style="padding:8px">' . nl2br($escape($display)) . '</td></tr>';
    $textRows[] = $label . ': ' . $display;
}
$html = '<!doctype html><html><body style="font-family:Arial,sans-serif;color:#17211b">' .
    '<h2>New website enquiry</h2><table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse">' .
    $tableRows . '</table></body></html>';

$payload = [
    'from' => 'Balu Solutions Website <website@alerts.balusolutions.in>',
    'to' => ['care@balusolutions.in'],
    'subject' => 'New website enquiry' . ($company !== '' ? ' — ' . $company : ''),
    'html' => $html,
    'text' => "New website enquiry\n\n" . implode("\n", $textRows),
];
if ($email !== '') $payload['reply_to'] = $email;

if (!function_exists('curl_init')) {
    respond(500, ['error' => 'Email service is unavailable on this hosting account.']);
}
$ch = curl_init('https://api.resend.com/emails');
curl_setopt_array($ch, [
    CURLOPT_POST => true,
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_CONNECTTIMEOUT => 10,
    CURLOPT_TIMEOUT => 20,
    CURLOPT_HTTPHEADER => [
        'Authorization: Bearer ' . $apiKey,
        'Content-Type: application/json',
    ],
    CURLOPT_POSTFIELDS => json_encode($payload),
]);
$response = curl_exec($ch);
$status = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

if ($response === false || $status < 200 || $status >= 300) {
    error_log('FleetOS contact form: Resend request failed with HTTP ' . $status);
    respond(502, ['error' => 'We could not send your enquiry right now. Please email care@balusolutions.in.']);
}
respond(200, ['ok' => true]);
