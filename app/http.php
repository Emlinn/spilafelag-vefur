<?php
// Request/response helpers. They copy what server.js does, including its small
// JavaScript habits (String(x), .trim(), .slice()), so the answers are the same.

declare(strict_types=1);

require_once __DIR__ . '/config.php';

const COOKIE = 'spv_session';

const SECURITY_HEADERS = [
    'X-Content-Type-Options' => 'nosniff',
    'Referrer-Policy' => 'same-origin',
    'X-Frame-Options' => 'DENY',
    'Permissions-Policy' => 'camera=(), microphone=(), geolocation=(), payment=()',
    'Content-Security-Policy' =>
        "default-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; font-src 'self'; " .
        "img-src 'self' data: https://cards.scryfall.io; script-src 'self'; connect-src 'self' https://api.scryfall.com; form-action 'self'; frame-ancestors 'none'; base-uri 'self'",
];

const JSON_FLAGS = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_LINE_TERMINATORS | JSON_INVALID_UTF8_SUBSTITUTE;

/** Thrown to answer with a status and a short message, like Node's Object.assign(new Error(), {status}). */
final class HttpError extends Exception
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

/* ── JavaScript-flavoured helpers ─────────────────────────────────── */

/** JavaScript's String(v). */
function js_string(mixed $v): string
{
    return match (true) {
        $v === null => 'null',
        $v === true => 'true',
        $v === false => 'false',
        is_string($v) => $v,
        is_int($v) => (string) $v,
        is_float($v) => is_finite($v) && floor($v) === $v && abs($v) < 1e21 ? sprintf('%.0f', $v) : (string) $v,
        is_array($v) => implode(',', array_map(fn ($x) => $x === null ? '' : js_string($x), $v)),
        default => '[object Object]',
    };
}

/** JavaScript's .trim(): Unicode whitespace and the BOM, not just ASCII. */
function js_trim(string $s): string
{
    return preg_replace('/^[\s\p{Z}\x{FEFF}]+|[\s\p{Z}\x{FEFF}]+\z/u', '', $s) ?? trim($s);
}

/** clean(v, max) from server.js: String(v ?? '').trim().slice(0, max) */
function clean(mixed $v, int $max): string
{
    return mb_substr(js_trim(js_string($v ?? '')), 0, $max);
}

function esc(string $v): string
{
    return strtr($v, ['&' => '&amp;', '<' => '&lt;', '>' => '&gt;', '"' => '&quot;']);
}

/* ── request ──────────────────────────────────────────────────────── */

function header_in(string $name): ?string
{
    $key = 'HTTP_' . strtoupper(str_replace('-', '_', $name));
    if (isset($_SERVER[$key])) return (string) $_SERVER[$key];
    if ($name === 'content-type' && isset($_SERVER['CONTENT_TYPE'])) return (string) $_SERVER['CONTENT_TYPE'];
    return null;
}

function cookies(): array
{
    // Parsed by hand, as in Node: PHP's $_COOKIE mangles names with dots or spaces.
    $out = [];
    foreach (explode(';', header_in('cookie') ?? '') as $part) {
        $i = strpos($part, '=');
        if ($i === false || $i === 0) continue;
        $val = rawurldecode(trim(substr($part, $i + 1)));
        if (!mb_check_encoding($val, 'UTF-8')) continue; // a mangled cookie is just ignored
        $out[trim(substr($part, 0, $i))] = $val;
    }
    return $out;
}

function session_token(): ?string
{
    return cookies()[COOKIE] ?? null;
}

function client_ip(): string
{
    if (cfg('TRUST_PROXY') && ($ip = header_in('x-real-ip'))) return $ip;
    return (string) ($_SERVER['REMOTE_ADDR'] ?? '?');
}

/** The form's or the page's language: true for English. */
function english(): bool
{
    return header_in('x-lang') === 'en' || ($GLOBALS['req_lang'] ?? null) === 'en';
}

function t(string $is, string $en): string
{
    return english() ? $en : $is;
}

/**
 * The request body: JSON from site.js, or a plain form post when the script
 * didn't run (the forms use method="post" so a kennitala or password never ends
 * up in a URL). Sets $GLOBALS['req_is_form'] / ['req_lang'] like Node's req.isForm / req.lang.
 */
function read_body(): array
{
    $text = (string) file_get_contents('php://input', false, null, 0, 32_769);
    if (strlen($text) > 32_768) throw new HttpError(413, 'too large');
    $text = mb_scrub($text, 'UTF-8');
    if (str_starts_with(header_in('content-type') ?? '', 'application/x-www-form-urlencoded')) {
        $GLOBALS['req_is_form'] = true;
        // URLSearchParams + Object.fromEntries: the last value of a repeated name wins.
        $out = [];
        foreach ($text === '' ? [] : explode('&', $text) as $pair) {
            if ($pair === '') continue;
            [$k, $v] = array_pad(explode('=', $pair, 2), 2, '');
            $out[mb_scrub(urldecode($k), 'UTF-8')] = mb_scrub(urldecode($v), 'UTF-8');
        }
        if (($out['lang'] ?? null) === 'en') $GLOBALS['req_lang'] = 'en';
        return $out;
    }
    $body = json_decode($text === '' ? '{}' : $text, false, 512, JSON_BIGINT_AS_STRING);
    // Only a plain object is a valid request body; null, arrays and bare values are refused.
    if (json_last_error() !== JSON_ERROR_NONE || !($body instanceof stdClass)) throw new HttpError(400, 'bad json');
    return get_object_vars($body);
}

function same_origin(): bool
{
    $origin = header_in('origin');
    if ($origin === null || $origin === '') return true; // non-browser clients (curl) carry no ambient cookie risk
    $p = parse_url($origin);
    if (!$p || !isset($p['host'])) return false;
    $host = $p['host'] . (isset($p['port']) && !(($p['scheme'] ?? '') === 'https' && $p['port'] === 443) && !(($p['scheme'] ?? '') === 'http' && $p['port'] === 80) ? ':' . $p['port'] : '');
    return strtolower($host) === strtolower(header_in('host') ?? '');
}

/* ── response ─────────────────────────────────────────────────────── */

function send(int $status, string $body, array $headers = []): never
{
    http_response_code($status);
    ini_set('default_mimetype', ''); // no Content-Type unless we set one, as in Node
    header_remove('X-Powered-By');
    foreach (SECURITY_HEADERS + [] as $k => $v) header("$k: $v");
    foreach ($headers as $k => $v) {
        foreach ((array) $v as $one) header("$k: $one", false);
    }
    if ($body !== '' && ($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'HEAD') echo $body;
    exit;
}

function json_out(int $status, mixed $data, array $headers = []): never
{
    send($status, json_encode($data, JSON_FLAGS), $headers + [
        'Content-Type' => 'application/json; charset=utf-8',
        'Cache-Control' => 'no-store',
    ]);
}

/** Merge headers: later arrays win, like {...a, ...b} in JavaScript. */
function with_headers(array ...$sets): array
{
    $out = [];
    foreach ($sets as $s) foreach ($s as $k => $v) $out[$k] = $v;
    return $out;
}

function session_cookie(string $token, int $maxAge): string
{
    return COOKIE . "=$token; Path=" . cfg('BASE_PATH') . "/; HttpOnly; SameSite=Lax; Max-Age=$maxAge" . (cfg('PROD') ? '; Secure' : '');
}

/** CSS/JS version for ?v=…, from the files' modification times, so each deploy busts the browser cache. */
function asset_version(): string
{
    $v = '';
    foreach (['styles.css', 'site.js'] as $f) {
        $v .= base_convert((string) (filemtime(site_root() . "/public/$f") * 1000), 10, 36);
    }
    return $v;
}

/** What a script-less form post gets back: a plain page, in the form's language. */
function form_reply(int $status, string $title, array $lines, string $back): never
{
    $en = english();
    $base = cfg('BASE_PATH');
    $body = '<!doctype html><html lang="' . ($en ? 'en' : 'is') . '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' . "\n"
        . '<title>' . esc($title) . '</title><link rel="stylesheet" href="' . $base . '/styles.css?v=' . asset_version() . '"></head>' . "\n"
        . '<body><main class="page narrow"><div class="wrap"><div class="page-intro"><h1>' . esc($title) . '</h1>' . "\n"
        . implode('', array_map(fn ($l) => '<p class="sub">' . esc(js_string($l)) . '</p>', $lines)) . "\n"
        . '<p class="form-reply-back"><a class="btn" href="' . $base . '/' . $back . '">' . ($en ? 'Back' : 'Til baka') . '</a></p></div></div></main></body></html>';
    send($status, $body, ['Content-Type' => 'text/html; charset=utf-8', 'Cache-Control' => 'no-store']);
}
