<?php
// Membership (aðild): who counts as a member, and what a member sees about themselves.
// PHP twin of adild.js.
//
// With STJORNBORD_URL set (production), the board dashboard decides. It holds
// the applications, approves them onto players when the fee is paid, and has
// the attendance and tournament results. This site only keeps the login.
// The two talk with a shared key (INNRI_LYKILL) in the x-innri-lykill header;
// see "Membership and the board dashboard" in README.md for the endpoints.
//
// Without STJORNBORD_URL (local development, no dashboard to hand), this
// site's own members.status decides, and the members page shows made-up sample
// numbers so it can still be styled.

declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';

/** The dashboard did not answer. Callers turn this into a 503, never into "not a member". */
final class Unavailable extends Exception {}

function remote(): bool
{
    static $checked = false;
    $on = cfg('STJORNBORD_URL') !== '';
    if ($on && !$checked) {
        if (strlen((string) cfg('INNRI_LYKILL')) < 32) throw new RuntimeException('INNRI_LYKILL (32+ characters) must be set together with STJORNBORD_URL');
        $checked = true;
    }
    return $on;
}

/**
 * One request to the dashboard. Returns [status, data, rawBody, contentType].
 * $data is decoded with objects kept as objects, so passing it on re-encodes
 * exactly what the dashboard sent ({} stays {}, not []).
 */
function dashboard_call(string $path, string $method = 'GET', mixed $body = null, int $timeout = 5): array
{
    $ch = curl_init(cfg('STJORNBORD_URL') . $path);
    $type = '';
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_CONNECTTIMEOUT => $timeout,
        CURLOPT_HTTPHEADER => ['content-type: application/json', 'x-innri-lykill: ' . cfg('INNRI_LYKILL')],
        CURLOPT_HEADERFUNCTION => function ($ch, $line) use (&$type) {
            if (stripos($line, 'content-type:') === 0) $type = trim(substr($line, 13));
            return strlen($line);
        },
    ]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($body, JSON_FLAGS));
    $raw = curl_exec($ch);
    $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($raw === false || $status === 0) throw new Unavailable($err ?: 'no answer');
    $data = json_decode((string) $raw, false);
    if (json_last_error() !== JSON_ERROR_NONE) $data = new stdClass();
    return [$status, $data, (string) $raw, $type];
}

function checked_call(string $path, string $method = 'GET', mixed $body = null): array
{
    [$status, $data] = dashboard_call($path, $method, $body);
    if ($status >= 500) throw new Unavailable("stjórnborð $status");
    return [$status, $data];
}

function q_email(string $email): string
{
    return '?email=' . rawurlencode($email);
}

const LOCAL_STATUS = ['approved' => 'member', 'pending' => 'pending', 'rejected' => 'declined'];

/** Hand a new application to the board. Returns null, or the field that already exists ('email' | 'kennitala'). */
function send_application(array $app): ?string
{
    if (!remote()) return null;
    [$status, $data] = checked_call('/api/innri/umsokn', 'POST', $app);
    if ($status === 409) return is_object($data) && isset($data->field) && $data->field !== null ? js_string($data->field) : 'email';
    if ($status !== 201) throw new Unavailable("umsókn $status");
    return null;
}

/** {status: member|pending|declined|inactive|none, since?, …} */
function membership(string $email, ?string $localStatus): object
{
    if (!remote()) return (object) ['status' => LOCAL_STATUS[$localStatus] ?? 'none'];
    [$status, $data] = checked_call('/api/innri/adild' . q_email($email));
    if ($status !== 200) throw new Unavailable("aðild $status");
    return is_object($data) ? $data : new stdClass();
}

/** Everything the members page shows: membership, attendance, tournaments, totals, upcoming events. */
function overview(string $email, ?string $localStatus): object
{
    if (!remote()) return (LOCAL_STATUS[$localStatus] ?? null) === 'member' ? sample_overview() : (object) ['status' => LOCAL_STATUS[$localStatus] ?? 'none'];
    [$status, $data] = checked_call('/api/innri/yfirlit' . q_email($email));
    if ($status !== 200) throw new Unavailable("yfirlit $status");
    return is_object($data) ? $data : new stdClass();
}

/** Leave the club: off the roll at once, application data deleted, board notified. */
function leave(string $email): void
{
    if (!remote()) return;
    [$status] = checked_call('/api/innri/ursogn', 'POST', ['email' => $email]);
    if ($status !== 200 && $status !== 404) throw new Unavailable("úrsögn $status"); // 404: nothing on file there
}

/**
 * News and upcoming events written in the dashboard. Each list is kept for a
 * minute, so a busy page doesn't ask the dashboard on every view, and the last
 * good list is served if the dashboard stops answering. Node kept this in
 * memory; PHP keeps it in a small file next to the database.
 */
function cached_list(string $name, string $path): array
{
    if (!remote()) return [];
    $dbPath = cfg('DB_PATH') !== '' ? (string) cfg('DB_PATH') : site_root() . '/data/vefur.db';
    if ($dbPath[0] !== '/') $dbPath = site_root() . '/' . $dbPath;
    $file = dirname($dbPath) . "/cache-$name.json";
    $now = (int) floor(microtime(true) * 1000);
    $cache = is_file($file) ? json_decode((string) @file_get_contents($file), false) : null;
    if (!is_object($cache) || !isset($cache->at) || !is_array($cache->list ?? null)) $cache = (object) ['at' => 0, 'list' => []];
    if ($now - (int) $cache->at < 60_000) return $cache->list;
    try {
        [$status, $data] = dashboard_call($path);
        if ($status >= 500) throw new Unavailable("stjórnborð $status");
        if ($status === 200 && is_array($data)) $cache = (object) ['at' => $now, 'list' => $data];
        else $cache->at = $now;
    } catch (Throwable) {
        $cache->at = $now - 45_000; // try again in 15 s, not on every request
    }
    @file_put_contents($file, json_encode($cache, JSON_FLAGS), LOCK_EX);
    return $cache->list;
}

function news(): array
{
    return cached_list('frettir', '/api/innri/frettir');
}

function events(): array
{
    return cached_list('vidburdir', '/api/innri/vidburdir');
}

/** A news photo from the dashboard: [type, bytes] or null. Only photos a published post uses are served there. */
function news_image(int $id): ?array
{
    if (!remote()) return null;
    try {
        [$status, , $raw, $type] = dashboard_call("/api/innri/frettir/mynd/$id", 'GET', null, 10);
    } catch (Throwable) {
        return null;
    }
    if ($status < 200 || $status > 299) return null;
    if (!preg_match('#^image/(jpeg|png|webp)\z#', $type)) return null;
    return [$type, $raw];
}

/** Local development only. Never shown when the dashboard is connected. */
function sample_overview(): object
{
    return json_decode(<<<'JSON'
    {"status":"member","sample":true,
     "sets":[{"name":"Nauctis: The Sunken Realm","code":"","release_date":"2027-02-05"},
             {"name":"Kamigawa: Titanbreach","code":"","release_date":"2027-06-04"},
             {"name":"Zhalfir","code":"","release_date":"2027-10-01"}],
     "since":"2026-09-04",
     "attendance":{"total":14,"this_year":11,"recent":[
       {"name":"Commander-kvöld","event_date":"2026-11-19","format":"Commander","won":false},
       {"name":"Prerelease","event_date":"2026-11-14","format":"Sealed","won":true},
       {"name":"Commander-kvöld","event_date":"2026-11-05","format":"Commander","won":false},
       {"name":"Draft-kvöld","event_date":"2026-10-24","format":"Draft","won":false}]},
     "tournaments":[
       {"name":"Prerelease","date":"2026-11-14","format":"Sealed","finished":true,"place":1,"players":18,"wins":4,"losses":0,"draws":0},
       {"name":"Draft-kvöld","date":"2026-10-24","format":"Draft","finished":true,"place":5,"players":12,"wins":2,"losses":1,"draws":0},
       {"name":"Fyrsta mótið","date":"2026-09-27","format":"Sealed","finished":true,"place":9,"players":16,"wins":1,"losses":2,"draws":1}],
     "totals":{"wins":7,"losses":3,"draws":1,"tournaments":3,"tournament_wins":1,"events_won":1},
     "upcoming":[{"name":"Prerelease","event_date":"2027-01-16","format":"Sealed"}]}
    JSON, false);
}
