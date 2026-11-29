<?php
// Icelandic kennitala for a person: DDMMYY-NNCV, C = checksum, V = century (9 = 1900s, 0 = 2000s).
// Returns ['kt' => …, 'age' => …] or null. Company kennitölur (day + 40) are rejected.
// public/site.js has a copy of this for the form; keep them in step.

declare(strict_types=1);

function parse_kennitala(mixed $raw, ?DateTimeImmutable $now = null): ?array
{
    $now ??= new DateTimeImmutable('now', new DateTimeZone('UTC'));
    $kt = preg_replace('/[\s-]/u', '', is_string($raw) ? $raw : js_string($raw ?? ''));
    if (!preg_match('/^\d{10}\z/', $kt)) return null;
    $d = array_map('intval', str_split($kt));
    $sum = 0;
    foreach ([3, 2, 7, 6, 5, 4, 3, 2] as $i => $w) $sum += $w * $d[$i];
    $check = (11 - ($sum % 11)) % 11;
    if ($check === 10 || $check !== $d[8]) return null;
    $century = [9 => 1900, 0 => 2000][$d[9]] ?? null; // 8 = 1800s: nobody alive
    $day = (int) substr($kt, 0, 2);
    $month = (int) substr($kt, 2, 2);
    if ($century === null || $day < 1 || $day > 31 || $month < 1 || $month > 12) return null;
    $year = $century + (int) substr($kt, 4, 2);
    if (!checkdate($month, $day, $year)) return null;
    $nowY = (int) $now->format('Y');
    $nowM = (int) $now->format('n');
    $nowD = (int) $now->format('j');
    $age = $nowY - $year;
    if ($nowM < $month || ($nowM === $month && $nowD < $day)) $age--;
    if ($age < 0) return null;
    return ['kt' => $kt, 'age' => $age];
}
