<?php
// scrypt (RFC 7914) in plain PHP, matching Node's crypto.scryptSync(password,
// salt, keylen) with its defaults N=16384, r=8, p=1. PHP has no built-in scrypt
// with these parameters, and the stored hashes were made by Node, so logins only
// keep working if we compute exactly the same thing. Taken from the trading
// site (magical_isafjordur), where it was checked byte for byte against Node.

declare(strict_types=1);

function scrypt_salsa20_8(string $in): string
{
    $x = array_values(unpack('V16', $in));
    $o = $x;
    for ($i = 0; $i < 8; $i += 2) {
        // Each line: x[a] ^= rotl(x[b] + x[c], n), all mod 2^32. Inlined for speed.
        $t = ($x[0] + $x[12]) & 0xffffffff;  $x[4]  ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[4] + $x[0]) & 0xffffffff;   $x[8]  ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[8] + $x[4]) & 0xffffffff;   $x[12] ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[12] + $x[8]) & 0xffffffff;  $x[0]  ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[5] + $x[1]) & 0xffffffff;   $x[9]  ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[9] + $x[5]) & 0xffffffff;   $x[13] ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[13] + $x[9]) & 0xffffffff;  $x[1]  ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[1] + $x[13]) & 0xffffffff;  $x[5]  ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[10] + $x[6]) & 0xffffffff;  $x[14] ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[14] + $x[10]) & 0xffffffff; $x[2]  ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[2] + $x[14]) & 0xffffffff;  $x[6]  ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[6] + $x[2]) & 0xffffffff;   $x[10] ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[15] + $x[11]) & 0xffffffff; $x[3]  ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[3] + $x[15]) & 0xffffffff;  $x[7]  ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[7] + $x[3]) & 0xffffffff;   $x[11] ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[11] + $x[7]) & 0xffffffff;  $x[15] ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[0] + $x[3]) & 0xffffffff;   $x[1]  ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[1] + $x[0]) & 0xffffffff;   $x[2]  ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[2] + $x[1]) & 0xffffffff;   $x[3]  ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[3] + $x[2]) & 0xffffffff;   $x[0]  ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[5] + $x[4]) & 0xffffffff;   $x[6]  ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[6] + $x[5]) & 0xffffffff;   $x[7]  ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[7] + $x[6]) & 0xffffffff;   $x[4]  ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[4] + $x[7]) & 0xffffffff;   $x[5]  ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[10] + $x[9]) & 0xffffffff;  $x[11] ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[11] + $x[10]) & 0xffffffff; $x[8]  ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[8] + $x[11]) & 0xffffffff;  $x[9]  ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[9] + $x[8]) & 0xffffffff;   $x[10] ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
        $t = ($x[15] + $x[14]) & 0xffffffff; $x[12] ^= (($t << 7)  | ($t >> 25)) & 0xffffffff;
        $t = ($x[12] + $x[15]) & 0xffffffff; $x[13] ^= (($t << 9)  | ($t >> 23)) & 0xffffffff;
        $t = ($x[13] + $x[12]) & 0xffffffff; $x[14] ^= (($t << 13) | ($t >> 19)) & 0xffffffff;
        $t = ($x[14] + $x[13]) & 0xffffffff; $x[15] ^= (($t << 18) | ($t >> 14)) & 0xffffffff;
    }
    for ($i = 0; $i < 16; $i++) $o[$i] = ($o[$i] + $x[$i]) & 0xffffffff;
    return pack('V16', ...$o);
}

function scrypt_blockmix(string $B, int $r): string
{
    $X = substr($B, (2 * $r - 1) * 64, 64);
    $even = '';
    $odd = '';
    for ($i = 0; $i < 2 * $r; $i++) {
        $X = scrypt_salsa20_8($X ^ substr($B, $i * 64, 64));
        if ($i % 2 === 0) $even .= $X; else $odd .= $X;
    }
    return $even . $odd;
}

function scrypt_romix(string $B, int $N, int $r): string
{
    $X = $B;
    $V = [];
    for ($i = 0; $i < $N; $i++) {
        $V[$i] = $X;
        $X = scrypt_blockmix($X, $r);
    }
    for ($i = 0; $i < $N; $i++) {
        $j = unpack('V', substr($X, (2 * $r - 1) * 64, 4))[1] % $N;
        $X = scrypt_blockmix($X ^ $V[$j], $r);
    }
    return $X;
}

/**
 * Raw bytes, same as Node's scryptSync(password, salt, keylen).
 *
 * Fast path: libsodium's scrypt, whose "interactive" limits work out to exactly
 * N=16384, r=8, p=1 (Node's defaults). It insists on a 32-byte salt, which is
 * what every stored hash has (16 random bytes written as 32 hex characters).
 * Checked against Node. The plain-PHP version below (about 7 s per call) is only
 * a fallback for any other salt length.
 */
function scrypt(string $password, string $salt, int $keylen = 64, int $N = 16384, int $r = 8, int $p = 1): string
{
    if ($N === 16384 && $r === 8 && $p === 1 && strlen($salt) === 32 && function_exists('sodium_crypto_pwhash_scryptsalsa208sha256')) {
        return sodium_crypto_pwhash_scryptsalsa208sha256(
            $keylen, $password, $salt,
            SODIUM_CRYPTO_PWHASH_SCRYPTSALSA208SHA256_OPSLIMIT_INTERACTIVE,
            SODIUM_CRYPTO_PWHASH_SCRYPTSALSA208SHA256_MEMLIMIT_INTERACTIVE,
        );
    }
    $B = hash_pbkdf2('sha256', $password, $salt, 1, $p * 128 * $r, true);
    $out = '';
    for ($i = 0; $i < $p; $i++) $out .= scrypt_romix(substr($B, $i * 128 * $r, 128 * $r), $N, $r);
    return hash_pbkdf2('sha256', $password, $out, 1, $keylen, true);
}
