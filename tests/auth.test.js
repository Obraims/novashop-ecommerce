// Unit tests for the auth helpers (password hashing, token signing, token checks).

const test = require('node:test');
const assert = require('node:assert/strict');

const { hashPassword, verifyPassword, signToken, verifyToken, publicUser, TOKEN_TTL_MS } = require('../lib/auth');

test('password hashing uses a random salt and verifies correctly', () => {
  const first = hashPassword('correct horse battery staple');
  const second = hashPassword('correct horse battery staple');
  assert.notEqual(first, second, 'same password must produce different hashes (random salt)');
  assert.equal(first.split(':').length, 2);
  assert.ok(verifyPassword('correct horse battery staple', first));
  assert.ok(verifyPassword('correct horse battery staple', second));
  assert.ok(!verifyPassword('wrong password', first));
});

test('password verification rejects malformed stored hashes', () => {
  assert.ok(!verifyPassword('anything', 'not-a-valid-hash'));
  assert.ok(!verifyPassword('anything', ''));
  assert.ok(!verifyPassword('anything', null));
  assert.ok(!verifyPassword('anything', 'salt:not-hex!!'));
});

test('tokens round-trip their payload and include issue/expiry times', () => {
  const token = signToken({ sub: 'user-1', email: 'a@example.com', name: 'Ada', role: 'customer' });
  assert.equal(token.split('.').length, 2);

  const payload = verifyToken(token);
  assert.equal(payload.sub, 'user-1');
  assert.equal(payload.email, 'a@example.com');
  assert.equal(payload.role, 'customer');
  assert.equal(typeof payload.iat, 'number');
  assert.equal(payload.exp - payload.iat, TOKEN_TTL_MS);
});

test('tampered, malformed and expired tokens are rejected', () => {
  const token = signToken({ sub: 'user-1', role: 'customer' });
  const [body, sig] = token.split('.');

  assert.equal(verifyToken(undefined), null);
  assert.equal(verifyToken(''), null);
  assert.equal(verifyToken('no-dot-here'), null);
  assert.equal(verifyToken(`${body}.tampered-signature`), null);
  assert.equal(verifyToken('abc.def.ghi'), null);
  assert.equal(verifyToken(12345), null);

  // Swap the payload but keep the old signature.
  const forgedBody = Buffer.from(JSON.stringify({ sub: 'admin', exp: Date.now() + 100000 })).toString('base64url');
  assert.equal(verifyToken(`${forgedBody}.${sig}`), null);

  // Signed with a valid secret but already expired.
  const expired = signToken({ sub: 'user-1' }, -1000);
  assert.equal(verifyToken(expired), null);

  // Valid signature but missing subject.
  const noSubject = signToken({ role: 'customer' });
  assert.equal(verifyToken(noSubject), null);

  // Different secret must not validate.
  process.env.JWT_SECRET = 'a-different-secret';
  try {
    assert.equal(verifyToken(token), null);
  } finally {
    delete process.env.JWT_SECRET;
  }
});

test('publicUser removes private fields', () => {
  const user = { id: 'u1', email: 'a@example.com', name: 'Ada', role: 'customer', passwordHash: 'salt:hash', createdAt: 'now' };
  assert.deepEqual(publicUser(user), { id: 'u1', email: 'a@example.com', name: 'Ada', role: 'customer' });
});
