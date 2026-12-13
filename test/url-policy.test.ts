import test from 'node:test';
import assert from 'node:assert/strict';
import { assertPublicWebUrl, isBlockedAddress } from '../src/lib/url-policy.js';

test('blocked addresses', () => {
  for (const ip of ['127.0.0.1', '0.0.0.0', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254',
    '100.64.0.1', '100.100.100.100', '::1', '::', 'fe80::1', 'fd7a:115c:a1e0::1', '::ffff:127.0.0.1', '64:ff9b::7f00:1'])
    assert.equal(isBlockedAddress(ip), true, ip);
  for (const ip of ['1.1.1.1', '93.184.215.14', '2606:4700:4700::1111']) assert.equal(isBlockedAddress(ip), false, ip);
});

test('embedded, reserved and malformed addresses', () => {
  for (const ip of ['224.0.0.1', '255.255.255.255', '198.18.0.1', 'ff02::1', '::127.0.0.1', '::ffff:0:7f00:1',
    '64:ff9b::a9fe:a9fe', '64:ff9b:1::1', '2002:7f00:1::', '2001::1', '2001:db8::1', 'fe80::1%en0',
    '0:0:0:0:0:ffff:a00:1', 'localhost', ''])
    assert.equal(isBlockedAddress(ip), true, ip);
  for (const ip of ['::ffff:1.1.1.1', '64:ff9b::101:101', '2001:4860:4860::8888'])
    assert.equal(isBlockedAddress(ip), false, ip);
});

test('scheme and literal host rules', () => {
  for (const u of ['file:///etc/passwd', 'ftp://example.com/', 'http://localhost/', 'http://2130706433/', 'http://[::1]/'])
    assert.throws(() => assertPublicWebUrl(u), u);
  assert.equal(assertPublicWebUrl('https://example.com/a').hostname, 'example.com');
});

test('localhost spellings and non-URLs', () => {
  for (const u of ['http://LOCALHOST./', 'http://api.localhost/', 'http://0x7f.1/', 'http://[::ffff:127.0.0.1]/', 'not a url'])
    assert.throws(() => assertPublicWebUrl(u), u);
});
