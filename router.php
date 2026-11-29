<?php
// Local development: `php -S localhost:3200 router.php` (or `npm run dev:php`).
// Sends every request to index.php, which serves public/ itself, so a local run
// behaves like the Node server. On the web host .htaccess does this job and lets
// the web server send plain files directly.
require __DIR__ . '/index.php';
