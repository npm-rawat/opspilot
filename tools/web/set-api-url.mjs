/** Points the built web app at a deployed API: `API_URL=https://… pnpm deploy:web`. */
import { readFileSync, writeFileSync } from 'node:fs';

const INDEX = 'dist/apps/web/browser/index.html';
// The build minifies `content=""` to a bare `content`, so the whole tag is replaced.
const TAG = /<meta name="ops-api-url"[^>]*>/;

const value = process.env['API_URL'];
if (!value)
    throw new Error('Set API_URL to the deployed API, such as https://api.example.com');
const url = new URL(value);
if (url.protocol !== 'https:') throw new Error('API_URL must start with https://');

const html = readFileSync(INDEX, 'utf8');
if (!TAG.test(html)) throw new Error(`No ops-api-url meta tag in ${INDEX}`);

const apiUrl = `${url.origin}/api/v1`;
writeFileSync(INDEX, html.replace(TAG, `<meta name="ops-api-url" content="${apiUrl}">`));
console.log(`Web app will call ${apiUrl}`);
