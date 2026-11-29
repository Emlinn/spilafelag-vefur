<?php
// Database, passwords and sessions. PHP twin of db.js: same file, same tables,
// same hash and session formats, so the Node and PHP versions can open the same
// vefur.db.

declare(strict_types=1);

require_once __DIR__ . '/config.php';
require_once __DIR__ . '/scrypt.php';

const SESSION_DAYS = 30;

function site_root(): string
{
    return dirname(__DIR__);
}

function db(): SQLite3
{
    static $db = null;
    if ($db !== null) return $db;

    $path = cfg('DB_PATH') !== '' ? (string) cfg('DB_PATH') : site_root() . '/data/vefur.db';
    if ($path[0] !== '/') $path = site_root() . '/' . $path;
    $dir = dirname($path);
    if (!is_dir($dir)) mkdir($dir, 0770, true);
    // On the web host data/ sits inside the web folder: make sure it can never be downloaded.
    if (!is_file("$dir/.htaccess")) @file_put_contents("$dir/.htaccess", "Require all denied\n");

    $db = new SQLite3($path);
    $db->enableExceptions(true);
    $db->busyTimeout(5000);
    $db->exec('PRAGMA journal_mode = WAL');
    $db->exec('PRAGMA foreign_keys = ON');
    $db->exec(<<<SQL
      -- One row per person who has applied. Login works only once status = 'approved'.
      CREATE TABLE IF NOT EXISTS members (
        id            INTEGER PRIMARY KEY,
        name          TEXT NOT NULL,
        kennitala     TEXT,
        email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
        phone         TEXT,
        interests     TEXT NOT NULL DEFAULT '[]',
        message       TEXT,
        guardian_name    TEXT,   -- only for applicants under 18
        guardian_contact TEXT,
        password_hash TEXT NOT NULL,
        status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
        is_admin      INTEGER NOT NULL DEFAULT 0,
        created_at    TEXT NOT NULL DEFAULT (datetime('now')),
        approved_at   TEXT
      );

      -- The cookie holds a random token; only its SHA-256 is stored.
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        member_id  INTEGER NOT NULL REFERENCES members(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL
      );

      -- Login/application throttling. Node kept this in memory; PHP starts fresh on
      -- every request, so the attempts are counted here instead.
      CREATE TABLE IF NOT EXISTS throttle (
        bucket TEXT NOT NULL,
        ip     TEXT NOT NULL,
        at     INTEGER NOT NULL   -- milliseconds since 1970
      );
      CREATE INDEX IF NOT EXISTS throttle_lookup ON throttle (bucket, ip, at);
    SQL);

    // Databases created before kennitala/guardian existed get the columns added in place.
    $cols = array_column(all('PRAGMA table_info(members)'), 'name');
    foreach (['kennitala', 'guardian_name', 'guardian_contact'] as $col) {
        if (!in_array($col, $cols, true)) $db->exec("ALTER TABLE members ADD COLUMN $col TEXT");
    }
    $db->exec('CREATE UNIQUE INDEX IF NOT EXISTS members_kennitala ON members (kennitala) WHERE kennitala IS NOT NULL');
    return $db;
}

/* ── tiny query helpers ───────────────────────────────────────────── */

function stmt(string $sql, array $params): SQLite3Stmt
{
    $st = db()->prepare($sql);
    foreach (array_values($params) as $i => $v) {
        $type = match (true) {
            $v === null => SQLITE3_NULL,
            is_int($v) => SQLITE3_INTEGER,
            is_float($v) => SQLITE3_FLOAT,
            default => SQLITE3_TEXT,
        };
        $st->bindValue($i + 1, $v, $type);
    }
    return $st;
}

function all(string $sql, mixed ...$params): array
{
    $res = stmt($sql, $params)->execute();
    $rows = [];
    while (($r = $res->fetchArray(SQLITE3_ASSOC)) !== false) $rows[] = $r;
    return $rows;
}

function one(string $sql, mixed ...$params): ?array
{
    $r = stmt($sql, $params)->execute()->fetchArray(SQLITE3_ASSOC);
    return $r === false ? null : $r;
}

/** Runs a write; returns [lastInsertRowid, changes]. */
function run(string $sql, mixed ...$params): array
{
    stmt($sql, $params)->execute();
    return [db()->lastInsertRowID(), db()->changes()];
}

/* ── passwords ────────────────────────────────────────────────────── */

function hash_password(string $pw): string
{
    $salt = bin2hex(random_bytes(16));
    return $salt . ':' . bin2hex(scrypt($pw, $salt, 64));
}

function verify_password(string $pw, ?string $stored): bool
{
    $parts = explode(':', (string) $stored);
    $salt = $parts[0] ?? '';
    $hash = $parts[1] ?? '';
    if ($salt === '' || $hash === '') return false;
    $expected = @hex2bin(strlen($hash) % 2 ? substr($hash, 0, -1) : $hash);
    if ($expected === false || $expected === '') return false;
    return hash_equals($expected, scrypt($pw, $salt, strlen($expected)));
}

/** Verifying against a throwaway hash makes "no such email" take as long as "wrong password". */
function burn_time(string $pw): void
{
    static $dummy = null;
    $dummy ??= hash_password(bin2hex(random_bytes(24)));
    verify_password($pw, $dummy);
}

/* ── sessions ─────────────────────────────────────────────────────── */

/** Same format as JavaScript's new Date().toISOString(), e.g. 2026-11-29T12:00:00.000Z */
function iso_now(int $plusSeconds = 0): string
{
    $t = microtime(true) + $plusSeconds;
    return gmdate('Y-m-d\TH:i:s', (int) floor($t)) . sprintf('.%03dZ', (int) floor(fmod($t, 1) * 1000));
}

function create_session(int $memberId): string
{
    prune_sessions(); // Node did this hourly on a timer; here every login does it.
    $token = bin2hex(random_bytes(32));
    run('INSERT INTO sessions (token_hash, member_id, expires_at) VALUES (?,?,?)',
        hash('sha256', $token), $memberId, iso_now(SESSION_DAYS * 86400));
    return $token;
}

function session_member(?string $token): ?array
{
    if (!$token) return null;
    return one(<<<SQL
        SELECT m.id, m.name, m.email, m.is_admin, m.created_at, m.approved_at
          FROM sessions s JOIN members m ON m.id = s.member_id
         WHERE s.token_hash = ? AND s.expires_at > ? AND m.status = 'approved'
        SQL, hash('sha256', $token), iso_now());
}

function destroy_session(?string $token): void
{
    if ($token) run('DELETE FROM sessions WHERE token_hash = ?', hash('sha256', $token));
}

function prune_sessions(): void
{
    run('DELETE FROM sessions WHERE expires_at <= ?', iso_now());
}

/* ── throttling ───────────────────────────────────────────────────── */

/**
 * True when this IP has already used up its tries in the window (and then the
 * attempt is not counted, as in Node). Otherwise records the attempt.
 */
function throttled(string $bucket, string $ip, int $max, int $windowMs): bool
{
    $now = (int) floor(microtime(true) * 1000);
    run('DELETE FROM throttle WHERE at <= ?', $now - 60 * 60_000); // nothing uses a longer window
    $count = (int) one('SELECT COUNT(*) AS n FROM throttle WHERE bucket = ? AND ip = ? AND at > ?', $bucket, $ip, $now - $windowMs)['n'];
    if ($count >= $max) return true;
    run('INSERT INTO throttle (bucket, ip, at) VALUES (?,?,?)', $bucket, $ip, $now);
    return false;
}
