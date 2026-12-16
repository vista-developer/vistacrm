import 'dotenv/config';

// JwtStrategy/JwtModule read these at module build time. Fall back to test-only
// values so suites never depend on the developer's real secrets.
if (
  !process.env.JWT_ACCESS_SECRET ||
  process.env.JWT_ACCESS_SECRET.length < 32
) {
  process.env.JWT_ACCESS_SECRET = 'test-only-access-secret-0123456789abcdef';
}
process.env.CLIENT_URL ??= 'http://localhost:3000';
process.env.TRUST_PROXY_HOPS = '0';
