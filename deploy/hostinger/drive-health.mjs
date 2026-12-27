// Runs inside an isolated candidate. Never follow the redirect or print its URL.
import { request } from 'node:http';
const env = process.env;
const origin = new URL(env.VINKULO_PUBLIC_ORIGIN);
const callback = origin.origin + '/api/auth/google/callback';
if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.GOOGLE_CREDENTIALS_SECRET ||
    env.GOOGLE_CREDENTIALS_SECRET === env.AUTH_SECRET || origin.protocol !== 'https:') process.exit(1);

function probe(path) {
  return new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port: 4175, path, timeout: 8000,
      headers: { Host: origin.host, 'X-Vinkulo-Proxy-Key': env.VINKULO_PROXY_KEY, 'X-Vinkulo-Client-IP': '127.0.0.1' }
    }, res => { res.resume(); resolve(res); });
    req.on('timeout', () => req.destroy());
    req.on('error', reject);
    req.end();
  });
}
try {
  const [health, home, login] = await Promise.all(['/__health', '/', '/api/auth/google/start'].map(probe));
  const redirect = new URL(login.headers.location);
  const params = redirect.searchParams;
  const stateCookie = login.headers['set-cookie']?.some(value => value.startsWith('__Host-vinkulo_google_state=') &&
    value.includes('HttpOnly') && value.includes('Secure') && value.includes('SameSite=Lax'));
  if (health.statusCode !== 200 || home.statusCode !== 200 || login.statusCode !== 303 ||
      redirect.origin !== 'https://accounts.google.com' || params.get('redirect_uri') !== callback ||
      params.get('client_id') !== env.GOOGLE_CLIENT_ID || !params.get('state') || !params.get('nonce') ||
      !stateCookie || params.get('scope')?.includes('/auth/drive')) process.exit(1);
  console.log('DRIVE_START_OK');
} catch { process.exit(1); }
