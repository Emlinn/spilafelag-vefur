<?php
// Board tool for membership applications, PHP twin of scripts/felagar.js.
// Only for running the site on its own (without the dashboard), from a terminal:
//   php scripts/felagar.php listi [pending|approved|rejected]
//   php scripts/felagar.php samthykkja <netfang>
//   php scripts/felagar.php hafna <netfang>
//   php scripts/felagar.php admin <netfang> "Fullt nafn"     (password read from stdin)

declare(strict_types=1);

if (PHP_SAPI !== 'cli') exit;
require __DIR__ . '/../app/db.php';
require __DIR__ . '/../app/http.php';
require __DIR__ . '/../app/kennitala.php';

[$cmd, $arg, $name] = array_pad(array_slice($argv, 1), 3, null);

function set_status(?string $email, string $status): void
{
    [, $changes] = run("UPDATE members SET status = ?, approved_at = CASE WHEN ? = 'approved' THEN datetime('now') ELSE approved_at END WHERE email = ?", $status, $status, $email);
    if (!$changes) { fwrite(STDERR, "Enginn félagi með netfangið $email\n"); exit(1); }
    if ($status !== 'approved') run('DELETE FROM sessions WHERE member_id = (SELECT id FROM members WHERE email = ?)', $email);
    echo "$email → $status\n";
}

switch ($cmd) {
    case 'listi':
        $cols = 'id, name, kennitala, email, phone, guardian_name, guardian_contact, interests, status, created_at';
        $rows = $arg ? all("SELECT $cols FROM members WHERE status = ? ORDER BY created_at", $arg) : all("SELECT $cols FROM members ORDER BY status, created_at");
        foreach ($rows as $r) {
            // undir18: no félagsgjald, so no krafa to send
            $r['undir18'] = (parse_kennitala($r['kennitala'])['age'] ?? 99) < 18 ? 'já' : '';
            $r['forradamadur'] = $r['guardian_name'] ? "{$r['guardian_name']} ({$r['guardian_contact']})" : '';
            $r['interests'] = implode(', ', json_decode($r['interests'], true) ?: []);
            unset($r['guardian_name'], $r['guardian_contact']);
            echo implode(' | ', array_map(fn ($k, $v) => "$k: $v", array_keys($r), $r)), "\n";
        }
        break;
    case 'samthykkja': set_status($arg, 'approved'); break;
    case 'hafna': set_status($arg, 'rejected'); break;
    case 'admin':
        if (!$arg || !$name) { fwrite(STDERR, "Notkun: php scripts/felagar.php admin <netfang> \"Fullt nafn\"\n"); exit(1); }
        fwrite(STDERR, 'Lykilorð: ');
        $pw = trim((string) fgets(STDIN));
        if (mb_strlen($pw) < 10) { fwrite(STDERR, "Lykilorð þarf að vera minnst 10 stafir.\n"); exit(1); }
        run("INSERT INTO members (name, email, password_hash, status, is_admin, approved_at)
             VALUES (?, ?, ?, 'approved', 1, datetime('now'))
             ON CONFLICT(email) DO UPDATE SET name = excluded.name, password_hash = excluded.password_hash,
               status = 'approved', is_admin = 1, approved_at = COALESCE(members.approved_at, excluded.approved_at)",
            $name, mb_strtolower($arg), hash_password($pw));
        echo "$arg er stjórnandi.\n";
        break;
    default:
        echo "Skipanir: listi [staða] | samthykkja <netfang> | hafna <netfang> | admin <netfang> \"Nafn\"\n";
}
