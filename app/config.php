<?php
// Settings. Same names as the Node server's environment variables.
//
// On the Plesk host there is no environment to set, so real values go in
// config.local.php next to this file (gitignored, created once in Plesk's File
// Manager, survives every git-pull deploy). It returns an array, e.g.:
//
//   <?php return [
//     'PROD' => true,
//     'STJORNBORD_URL' => 'https://stjorn.spilvest.is',
//     'INNRI_LYKILL' => '…64 hex characters…',
//   ];
//
// An environment variable, when set, wins over both (handy for local testing).

declare(strict_types=1);

const DEFAULTS = [
    'PROD' => false,           // true = Secure cookies and one-hour caching of CSS/JS
    'BASE_PATH' => '',         // only if served under a sub-path
    'TRUST_PROXY' => false,    // true = take the client IP from X-Real-IP
    'DB_PATH' => '',           // '' = data/vefur.db in the site folder
    'STJORNBORD_URL' => '',    // '' = this site decides membership on its own
    'INNRI_LYKILL' => '',
    'OPID_SYNISHORN' => false, // true = /felagar/spil (the trading mockup) opens without signing in; test sites only
];

function config(): array
{
    static $cfg = null;
    if ($cfg !== null) return $cfg;
    $cfg = DEFAULTS;
    $local = __DIR__ . '/config.local.php';
    if (is_file($local)) $cfg = array_merge($cfg, (array) require $local);
    foreach (array_keys(DEFAULTS) as $k) {
        $env = getenv($k);
        if ($env !== false) $cfg[$k] = $env;
    }
    // The Node server's NODE_ENV=production means the same as PROD.
    if (getenv('NODE_ENV') === 'production') $cfg['PROD'] = true;
    foreach (['PROD', 'TRUST_PROXY', 'OPID_SYNISHORN'] as $k) {
        $cfg[$k] = $cfg[$k] === true || $cfg[$k] === '1' || $cfg[$k] === 'true';
    }
    $cfg['BASE_PATH'] = rtrim((string) $cfg['BASE_PATH'], '/');
    $cfg['STJORNBORD_URL'] = rtrim((string) $cfg['STJORNBORD_URL'], '/');
    return $cfg;
}

function cfg(string $key): mixed
{
    return config()[$key];
}
