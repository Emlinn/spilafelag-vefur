<?php
// The euro → króna rate, for showing card prices in ISK.
// Scryfall gives Cardmarket prices in euros; this turns them into krónur at the
// European Central Bank's daily reference rate (via frankfurter.dev, no key).
// Fetched at most every 12 hours and kept in a file beside the database, so a
// page never waits on it and an outage just means yesterday's rate.

declare(strict_types=1);

const GENGI_URL = 'https://api.frankfurter.dev/v1/latest?base=EUR&symbols=ISK';
const GENGI_MAX_AGE = 12 * 3600;

/** @return array{eur_isk: float, date: string}|null */
function eur_isk(): ?array
{
    $dbPath = cfg('DB_PATH') !== '' ? (string) cfg('DB_PATH') : site_root() . '/data/vefur.db';
    if ($dbPath[0] !== '/') $dbPath = site_root() . '/' . $dbPath;
    $file = dirname($dbPath) . '/cache-gengi.json';

    $cache = is_file($file) ? json_decode((string) @file_get_contents($file), true) : null;
    $fresh = is_array($cache) && time() - (int) ($cache['at'] ?? 0) < GENGI_MAX_AGE;
    if (!$fresh) {
        $ch = curl_init(GENGI_URL);
        curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 4, CURLOPT_CONNECTTIMEOUT => 3, CURLOPT_USERAGENT => 'spilvest.is']);
        $raw = curl_exec($ch);
        $status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        curl_close($ch);
        $d = $status === 200 && is_string($raw) ? json_decode($raw, true) : null;
        $rate = $d['rates']['ISK'] ?? null;
        if (is_numeric($rate) && $rate > 50 && $rate < 500) {
            $cache = ['at' => time(), 'eur_isk' => (float) $rate, 'date' => (string) ($d['date'] ?? '')];
        } elseif (is_array($cache)) {
            $cache['at'] = time() - GENGI_MAX_AGE + 600; // keep the old rate, try again in 10 minutes
        }
        if (is_array($cache)) {
            if (!is_dir(dirname($file))) @mkdir(dirname($file), 0770, true);
            @file_put_contents($file, json_encode($cache), LOCK_EX);
        }
    }
    return is_array($cache) && isset($cache['eur_isk']) ? ['eur_isk' => (float) $cache['eur_isk'], 'date' => (string) $cache['date']] : null;
}
