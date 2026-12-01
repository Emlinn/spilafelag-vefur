<?php
// Spilafélag Vestfjarða — public website + member login. PHP version of server.js.
//
// Every request that isn't a plain file under public/ comes here (see .htaccess,
// or router.php for `php -S` locally). Pages, API and answers are the same as the
// Node server's; the code below follows server.js section by section.

declare(strict_types=1);

require_once __DIR__ . '/app/config.php';
require_once __DIR__ . '/app/http.php';
require_once __DIR__ . '/app/db.php';
require_once __DIR__ . '/app/kennitala.php';
require_once __DIR__ . '/app/adild.php';
require_once __DIR__ . '/app/gengi.php';

const TYPES = [
    'html' => 'text/html; charset=utf-8', 'css' => 'text/css; charset=utf-8',
    'js' => 'text/javascript; charset=utf-8', 'svg' => 'image/svg+xml',
    'png' => 'image/png', 'jpg' => 'image/jpeg', 'webp' => 'image/webp', 'ico' => 'image/x-icon',
    'woff2' => 'font/woff2', 'mp4' => 'video/mp4', 'webm' => 'video/webm', 'json' => 'application/json; charset=utf-8', 'pdf' => 'application/pdf',
    'txt' => 'text/plain; charset=utf-8', 'xml' => 'application/xml; charset=utf-8',
];

// Pretty URLs → files. /felagar is gated.
const PAGES = [
    '/' => 'index.html',
    '/ganga-i-felagid' => 'ganga-i-felagid.html',
    '/innskraning' => 'innskraning.html',
    '/felagar' => 'felagar.html',
    '/felagar/spil' => 'spil.html',
    '/personuvernd' => 'personuvernd.html',
    '/frettir' => 'frettir.html',
    // English
    '/en' => 'en/index.html',
    '/en/join' => 'en/join.html',
    '/en/login' => 'en/login.html',
    '/en/members' => 'en/members.html',
    '/en/privacy' => 'en/privacy.html',
    '/en/news' => 'en/news.html',
];

const EMAIL_RE = '/^[^\s@]+@[^\s@]+\.[^\s@]+\z/u';
// 'safnkortaspil' and 'mot' are kept so older applications still validate.
const INTERESTS = ['magic', 'pokemon', 'bordspil', 'hlutverkaspil', 'safnkortaspil', 'mot', 'annad'];

/* ── API ──────────────────────────────────────────────────────────── */

function api(string $method, string $path): never
{
    if ($method !== 'GET' && !same_origin()) json_out(403, ['error' => t('Óheimill uppruni.', 'Forbidden origin.')]);

    // News from the board's dashboard, merged with efni.json's posts by site.js.
    if ($path === '/api/frettir' && $method === 'GET') {
        json_out(200, news(), ['Cache-Control' => 'no-cache']);
    }
    // Euro → króna, for card prices.
    if ($path === '/api/gengi' && $method === 'GET') {
        $g = eur_isk();
        if (!$g) json_out(503, ['error' => t('Gengið fékkst ekki.', 'No exchange rate.')]);
        json_out(200, $g, ['Cache-Control' => 'public, max-age=3600']);
    }
    // Upcoming events the board has put on the website, merged with efni.json's by site.js.
    if ($path === '/api/vidburdir' && $method === 'GET') {
        json_out(200, events(), ['Cache-Control' => 'no-cache']);
    }
    if ($method === 'GET' && preg_match('#^/api/frettir/mynd/(\d{1,9})\z#', $path, $m)) {
        $pic = news_image((int) $m[1]);
        if (!$pic) send(404, 'Fannst ekki');
        send(200, $pic[1], ['Content-Type' => $pic[0], 'Cache-Control' => 'public, max-age=86400']);
    }

    if ($path === '/api/umsokn' && $method === 'POST') {
        if (throttled('umsokn', client_ip(), 10, 60 * 60_000)) {
            json_out(429, ['error' => t('Of margar umsóknir. Reyndu aftur eftir smá stund.', 'Too many applications. Please try again shortly.')]);
        }
        $b = read_body();
        $isForm = !empty($GLOBALS['req_is_form']);
        $back = ($GLOBALS['req_lang'] ?? null) === 'en' ? 'en/join' : 'ganga-i-felagid';
        // A script-less post gets a plain page instead of JSON.
        $reply = function (int $status, array $data) use ($isForm, $back): never {
            if (!$isForm) json_out($status, $data);
            if ($status < 300) form_reply(200, t('Takk fyrir umsóknina!', 'Thanks, your application is in'),
                [t('Stjórnin fer yfir umsóknina og þú færð að vita hvað gerist næst.', 'The board will go through it and let you know what happens next.')],
                ($GLOBALS['req_lang'] ?? null) === 'en' ? 'en' : '');
            $lines = isset($data['errors']) ? array_values($data['errors']) : [$data['error']];
            form_reply($status, t('Athugaðu umsóknina', 'Please check your application'), $lines, $back);
        };
        if (clean($b['website'] ?? null, 200) !== '') json_out(200, ['ok' => true]); // honeypot: bots fill it, people don't see it
        $name = clean($b['name'] ?? null, 120);
        $kt = parse_kennitala($b['kennitala'] ?? null);
        $minor = $kt !== null && $kt['age'] < 18;
        $guardianName = $minor ? clean($b['guardian_name'] ?? null, 120) : '';
        $guardianContact = $minor ? clean($b['guardian_contact'] ?? null, 200) : '';
        $email = mb_strtolower(clean($b['email'] ?? null, 200));
        $phone = clean($b['phone'] ?? null, 40);
        $phone = $phone === '' ? null : $phone;
        $message = clean($b['message'] ?? null, 2000);
        $message = $message === '' ? null : $message;
        $interests = array_values(array_filter(is_array($b['interests'] ?? null) ? $b['interests'] : [], fn ($i) => in_array($i, INTERESTS, true)));
        $password = js_string($b['password'] ?? '');

        $errors = [];
        if (mb_strlen($name) < 2) $errors['name'] = t('Skrifaðu fullt nafn.', 'Please enter your full name.');
        if (!$kt) $errors['kennitala'] = clean($b['kennitala'] ?? null, 20) !== ''
            ? t('Kennitalan er ekki gild.', 'That kennitala is not valid.')
            : t('Sláðu inn kennitölu.', 'Please enter your kennitala.');
        if ($minor && mb_strlen($guardianName) < 2) $errors['guardian_name'] = t('Skráðu nafn forráðamanns.', "Please enter a parent or guardian's name.");
        if ($minor && mb_strlen($guardianContact) < 5) $errors['guardian_contact'] = t('Skráðu síma eða netfang forráðamanns.', "Please enter a parent or guardian's phone or email.");
        if (!preg_match(EMAIL_RE, $email)) $errors['email'] = $email !== '' ? t('Athugaðu netfangið.', "That email address doesn't look right.") : t('Sláðu inn netfang.', 'Please enter your email.');
        if (mb_strlen($password) < 10) $errors['password'] = t('Lykilorðið þarf að vera minnst 10 stafir.', 'The password must be at least 10 characters.');
        // Only plain form posts send password2.
        if (array_key_exists('password2', $b) && js_string($b['password2']) !== $password) $errors['password2'] = t('Lykilorðin eru ekki eins.', "The passwords don't match.");
        $consent = $b['consent'] ?? null;
        if (!($consent === true || $consent === '1' || $consent === 'on')) $errors['consent'] = t('Hakaðu við hér til að staðfesta umsóknina.', 'Tick this box to confirm your application.');
        if ($errors) $reply(422, ['errors' => $errors]);

        // A kennitala or email that's already on file gets exactly the same answer as a new
        // application, so the form can't be used to find out who has applied. The board sees
        // the existing application and follows up by email if anything needs sorting out.
        $duplicate = function (string $which) use ($reply): never {
            error_log("umsókn: tvítekin ($which), svarað eins og nýrri");
            $reply(201, ['ok' => true]);
        };
        // With the board dashboard connected, the application itself (kennitala,
        // phone, guardian…) goes there and this site keeps only the login.
        try {
            [$id] = remote()
                ? run('INSERT INTO members (name, email, password_hash) VALUES (?,?,?)', $name, $email, hash_password($password))
                : run('INSERT INTO members (name, kennitala, email, phone, interests, message, guardian_name, guardian_contact, password_hash) VALUES (?,?,?,?,?,?,?,?,?)',
                    $name, $kt['kt'], $email, $phone, json_encode($interests, JSON_FLAGS), $message, $guardianName ?: null, $guardianContact ?: null, hash_password($password));
        } catch (Exception $e) {
            if (str_contains($e->getMessage(), 'members.kennitala')) $duplicate('kennitala');
            if (str_contains($e->getMessage(), 'UNIQUE')) $duplicate('netfang');
            throw $e;
        }
        if (remote()) {
            try {
                $dup = send_application([
                    'name' => $name, 'email' => $email, 'kennitala' => $kt['kt'], 'phone' => $phone, 'interests' => $interests, 'message' => $message,
                    'guardian_name' => $guardianName, 'guardian_contact' => $guardianContact,
                ]);
            } catch (Throwable $e) {
                run('DELETE FROM members WHERE id = ?', $id);
                if ($e instanceof Unavailable) $reply(503, ['error' => t('Ekki tókst að senda umsóknina núna. Reyndu aftur eftir smá stund.', "Couldn't send the application right now. Please try again shortly.")]);
                throw $e;
            }
            if ($dup !== null) {
                run('DELETE FROM members WHERE id = ?', $id);
                $duplicate($dup);
            }
        }
        $reply(201, ['ok' => true]);
    }

    if ($path === '/api/innskraning' && $method === 'POST') {
        if (throttled('innskraning', client_ip(), 10, 15 * 60_000)) {
            json_out(429, ['error' => t('Of margar tilraunir. Reyndu aftur eftir smá stund.', 'Too many attempts. Please try again shortly.')]);
        }
        $b = read_body();
        $isForm = !empty($GLOBALS['req_is_form']);
        $lang = $GLOBALS['req_lang'] ?? null;
        // A script-less post: errors as a plain page, success straight to the members area.
        $fail = function (int $status, array $data) use ($isForm, $lang): never {
            if ($isForm) form_reply($status, t('Innskráning tókst ekki', 'Sign-in failed'), [$data['error']], $lang === 'en' ? 'en/login' : 'innskraning');
            json_out($status, $data);
        };
        $email = mb_strtolower(clean($b['email'] ?? null, 200));
        $password = js_string($b['password'] ?? '');
        $m = one('SELECT id, password_hash, status FROM members WHERE email = ?', $email);
        if (!$m) {
            burn_time($password);
            $fail(401, ['error' => t('Rangt netfang eða lykilorð.', 'Wrong email or password.')]);
        }
        if (!verify_password($password, $m['password_hash'])) $fail(401, ['error' => t('Rangt netfang eða lykilorð.', 'Wrong email or password.')]);
        // Only members get in. With the dashboard connected it is asked every
        // time, and the answer is mirrored into members.status for the session.
        try {
            $st = membership($email, $m['status']);
        } catch (Unavailable) {
            $fail(503, ['error' => t('Innskráning liggur niðri í augnablikinu. Reyndu aftur eftir smá stund.', 'Sign-in is unavailable right now. Please try again shortly.')]);
        }
        $status = isset($st->status) ? $st->status : null;
        if (remote()) {
            $since = isset($st->since) && $st->since !== null ? js_string($st->since) : gmdate('Y-m-d');
            run("UPDATE members SET status = ?, approved_at = CASE WHEN ? = 'approved' THEN COALESCE(approved_at, ?) ELSE approved_at END WHERE id = ?",
                $status === 'member' ? 'approved' : ($status === 'pending' ? 'pending' : 'rejected'),
                $status === 'member' ? 'approved' : '', "$since 00:00:00", $m['id']);
        }
        if ($status === 'pending') $fail(403, ['error' => t('Aðgangurinn þinn hefur ekki verið virkjaður enn. Stjórnin virkjar hann þegar félagsgjaldið hefur verið greitt, eða þegar hún hefur farið yfir umsóknina ef þú ert yngri en 18 ára.', "Your account hasn't been activated yet. The board activates it once the membership fee has been paid, or once it has reviewed your application if you're under 18.")]);
        if ($status !== 'member') $fail(403, ['error' => t('Þessi aðgangur er ekki virkur. Hafðu samband við stjórnina ef þú telur að þetta séu mistök.', 'This account is not active. Contact the board if you think this is a mistake.')]);
        $token = create_session($m['id']);
        $cookie = ['Set-Cookie' => session_cookie($token, SESSION_DAYS * 86_400)];
        if ($isForm) send(303, '', $cookie + ['Location' => cfg('BASE_PATH') . '/' . ($lang === 'en' ? 'en/members' : 'felagar')]);
        json_out(200, ['ok' => true], $cookie);
    }

    if ($path === '/api/utskraning' && $method === 'POST') {
        destroy_session(session_token());
        json_out(200, ['ok' => true], ['Set-Cookie' => session_cookie('', 0)]);
    }

    // The members page: attendance, tournaments, totals, upcoming events.
    // Membership is checked again here, so someone the board has taken off the
    // roll is logged out the next time they open the page.
    if ($path === '/api/yfirlit' && $method === 'GET') {
        $token = session_token();
        $me = session_member($token);
        if (!$me) json_out(401, ['error' => t('Þú þarft að skrá þig inn.', 'You need to sign in.')]);
        $local = one('SELECT status FROM members WHERE id = ?', $me['id'])['status'] ?? null;
        try {
            $data = overview($me['email'], $local);
        } catch (Unavailable) {
            json_out(503, ['error' => t('Ekki tókst að sækja upplýsingarnar núna.', "Couldn't load your information right now.")]);
        }
        $status = $data->status ?? null;
        if ($status !== 'member') {
            run("UPDATE members SET status = 'rejected' WHERE id = ? AND ? <> 'pending'", $me['id'], $status === null ? null : js_string($status));
            destroy_session($token);
            json_out(401, ['error' => t('Aðildin er ekki lengur virk.', 'Your membership is no longer active.')], ['Set-Cookie' => session_cookie('', 0)]);
        }
        json_out(200, $data);
    }

    // Leaving the club. Password again, because it cannot be undone from here:
    // off the roll at once, the login and the application are deleted, and the
    // board is told. Attendance and results stay with the dashboard's player.
    if ($path === '/api/ursogn' && $method === 'POST') {
        // Shares its counter with login, as in Node.
        if (throttled('innskraning', client_ip(), 10, 15 * 60_000)) {
            json_out(429, ['error' => t('Of margar tilraunir. Reyndu aftur eftir smá stund.', 'Too many attempts. Please try again shortly.')]);
        }
        $me = session_member(session_token());
        if (!$me) json_out(401, ['error' => t('Þú þarft að skrá þig inn.', 'You need to sign in.')]);
        $b = read_body();
        $m = one('SELECT id, password_hash FROM members WHERE id = ?', $me['id']);
        if (!verify_password(js_string($b['password'] ?? ''), $m['password_hash'])) json_out(401, ['errors' => ['password' => t('Rangt lykilorð.', 'Wrong password.')]]);
        try {
            leave($me['email']);
        } catch (Unavailable) {
            json_out(503, ['error' => t('Ekki tókst að ganga frá úrsögninni núna. Reyndu aftur eftir smá stund.', "Couldn't complete leaving the club right now. Please try again shortly.")]);
        }
        run('DELETE FROM members WHERE id = ?', $me['id']); // sessions go with it (ON DELETE CASCADE)
        json_out(200, ['ok' => true], ['Set-Cookie' => session_cookie('', 0)]);
    }

    if ($path === '/api/eg' && $method === 'GET') {
        $me = session_member(session_token());
        if ($me) {
            $me['is_admin'] = (bool) $me['is_admin'];
            json_out(200, ['member' => $me]);
        }
        json_out(401, ['error' => t('Þú þarft að skrá þig inn.', 'You need to sign in.')]);
    }

    json_out(404, ['error' => t('Fannst ekki.', 'Not found.')]);
}

/* ── static files ─────────────────────────────────────────────────── */

function replace_first(string $search, string $replace, string $subject): string
{
    $i = strpos($subject, $search);
    return $i === false ? $subject : substr_replace($subject, $replace, $i, strlen($search));
}

function serve_file(string $file, int $status = 200): never
{
    $public = realpath(site_root() . '/public');
    $full = $public . '/' . ltrim($file, '/');
    $real = realpath($full);
    // Anything that resolves outside public/ (../, symlinks) is refused, as in Node.
    if (str_contains('/' . $file . '/', '/../')) send(403, 'Forbidden');
    if ($real === false || !is_file($real) || ($real !== $public && !str_starts_with($real, $public . '/'))) {
        if ($file !== '404.html') serve_file('404.html', 404);
        send(404, 'Fannst ekki');
    }
    $ext = strtolower(pathinfo($real, PATHINFO_EXTENSION));
    if ($ext === 'mp4' || $ext === 'webm') stream_media($real, $ext);
    $body = (string) file_get_contents($real);
    if ($ext === 'html') {
        $v = asset_version();
        $body = replace_first('<base href="/">', '<base href="' . cfg('BASE_PATH') . '/">', $body);
        $body = replace_first('href="styles.css"', "href=\"styles.css?v=$v\"", $body);
        $body = replace_first('src="site.js"', "src=\"site.js?v=$v\"", $body);
    }
    send($status, $body, [
        'Content-Type' => TYPES[$ext] ?? 'application/octet-stream',
        'Cache-Control' => $ext === 'html' || str_starts_with(basename($real), 'spil') ? 'no-cache' : (cfg('PROD') ? 'public, max-age=3600' : 'no-cache'),
    ]);
}

// Video honours Range requests: iOS Safari refuses to play a <video> whose
// server can't answer "bytes=0-1". (On the web host the server sends videos
// itself; this is for local runs.)
function stream_media(string $full, string $ext): never
{
    $size = filesize($full);
    $headers = [
        'Content-Type' => TYPES[$ext],
        'Accept-Ranges' => 'bytes',
        'Cache-Control' => cfg('PROD') ? 'public, max-age=86400' : 'no-cache',
    ];
    $start = 0;
    $end = $size - 1;
    $status = 200;
    if (preg_match('/^bytes=(\d*)-(\d*)\z/', header_in('range') ?? '', $m) && ($m[1] !== '' || $m[2] !== '')) {
        if ($m[1] !== '') {
            $start = (int) $m[1];
            if ($m[2] !== '') $end = min((int) $m[2], $size - 1);
        } else {
            $start = max($size - (int) $m[2], 0); // suffix: last N bytes
        }
        if ($start > $end || $start >= $size) send(416, '', $headers + ['Content-Range' => "bytes */$size"]);
        $status = 206;
        $headers['Content-Range'] = "bytes $start-$end/$size";
    }
    $headers['Content-Length'] = (string) ($end - $start + 1);
    http_response_code($status);
    ini_set('default_mimetype', '');
    header_remove('X-Powered-By');
    foreach (SECURITY_HEADERS + $headers as $k => $v) header("$k: $v");
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'HEAD') {
        $fh = fopen($full, 'rb');
        fseek($fh, $start);
        $left = $end - $start + 1;
        while ($left > 0 && !feof($fh)) {
            $chunk = fread($fh, min(65536, $left));
            if ($chunk === false) break;
            echo $chunk;
            $left -= strlen($chunk);
        }
        fclose($fh);
    }
    exit;
}

/* ── request ──────────────────────────────────────────────────────── */

try {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $uriPath = (string) parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    $base = cfg('BASE_PATH');
    // Resolve . and .. segments (also written %2e) the way Node's URL parser does,
    // so /../x and /%2e%2e/x mean /x, as there.
    $segs = [];
    foreach (explode('/', $uriPath) as $seg) {
        $plain = strtolower(str_replace(['%2e', '%2E'], '.', $seg));
        if ($plain === '.') continue;
        if ($plain === '..') { if (count($segs) > 1) array_pop($segs); continue; }
        $segs[] = $seg;
    }
    $last = strtolower(str_replace(['%2e', '%2E'], '.', (string) substr($uriPath, strrpos($uriPath, '/') + 1)));
    $uriPath = implode('/', $segs) . ($last === '.' || $last === '..' ? '/' : '');
    if ($uriPath === '' || $uriPath[0] !== '/') $uriPath = '/' . ltrim($uriPath, '/');
    if ($base !== '' && str_starts_with($uriPath, $base)) $uriPath = substr($uriPath, strlen($base)) ?: '/';
    // decodeURIComponent: a malformed %-sequence is a 400, as in Node.
    if (preg_match('/%(?![0-9A-Fa-f]{2})/', $uriPath)) send(400, 'Bad request');
    $path = rawurldecode($uriPath);
    if (!mb_check_encoding($path, 'UTF-8')) send(400, 'Bad request');
    if (strlen($path) > 1 && str_ends_with($path, '/')) $path = substr($path, 0, -1);

    if (str_starts_with($path, '/api/')) api($method, $path);
    if ($method !== 'GET' && $method !== 'HEAD') send(405, 'Method not allowed');

    $signedIn = fn () => session_member(session_token()) !== null;
    if ($path === '/felagar/spil' && !cfg('OPID_SYNISHORN') && !$signedIn()) send(302, '', ['Location' => "$base/innskraning?aftur=felagar/spil"]);
    if ($path === '/felagar' && !$signedIn()) send(302, '', ['Location' => "$base/innskraning?aftur=felagar"]);
    if ($path === '/en/members' && !$signedIn()) send(302, '', ['Location' => "$base/en/login?aftur=en/members"]);
    if ($path === '/innskraning' && $signedIn()) send(302, '', ['Location' => "$base/felagar"]);
    if ($path === '/en/login' && $signedIn()) send(302, '', ['Location' => "$base/en/members"]);
    if (isset(PAGES[$path])) serve_file(PAGES[$path]);
    if (str_ends_with($path, '.html')) serve_file('404.html', 404); // only pretty URLs
    serve_file(substr($path, 1));
} catch (Throwable $e) {
    $status = $e instanceof HttpError ? $e->status : 500;
    if ($status === 500) error_log((string) $e);
    $generic = header_in('x-lang') === 'en' ? 'Something went wrong.' : 'Villa kom upp.';
    if (!headers_sent()) json_out($status, ['error' => $status === 500 ? $generic : $e->getMessage()]);
}
