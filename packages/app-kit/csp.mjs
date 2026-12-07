// The Content Security Policy for a game page (the App SDK, REFERENCE.md section 5): nothing is allowed except what the page is made of. Its inline scripts and its one
// stylesheet are allowed by hash, so the policy changes whenever they do and a script injected into the page has nothing to run as. Computed from the bytes that are
// served, so a modified copy of the page gets a policy that fits it.
import { createHash } from 'node:crypto';

const inline = (html, tag) => [...html.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'g'))].map(m => m[1]);
const hash = text => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;

function cspFor(html, { connect = "'self'", scripts: expectScripts = 1 } = {}) {
  const scripts = inline(html, 'script'), styles = inline(html, 'style');
  if (scripts.length !== expectScripts || styles.length !== 1) throw new Error(`expected ${expectScripts} inline scripts and 1 stylesheet, found ${scripts.length} and ${styles.length}`);
  return [
    "default-src 'none'",
    `script-src ${scripts.map(hash).join(' ')}`,
    `style-src ${styles.map(hash).join(' ')}`,      // no inline style attributes either: the page has none
    'img-src data:',                                 // the favicon is a data: URL; there are no other images
    "font-src 'self'",                               // the App's own fonts, if any, from its own path
    `connect-src ${connect}`,                        // the App's own server
    "base-uri 'none'",
    "form-action 'none'",                            // a form can never send what was typed anywhere, even if the script fails to start
    "object-src 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** A game page's policy: its two inline scripts (the page, and the one-line head script that sets the chosen theme before the first paint) and its stylesheet by hash; its own files ('self') for
 *  the 3D board and three.js (loaded only when 3D is on), the offline worker, the manifest and the icons; and the silent sound that lets a game be heard on an iPhone set to silent (media-src data:). */
export const gameCsp = (html) => (cspFor(html, { scripts: 2 }).replace('img-src data:', "img-src data: 'self'") + "; worker-src 'self'; manifest-src 'self'").replace('script-src ', "script-src 'self' ") + "; media-src data:";

/** A game's block of a Workers static-assets `_headers` file, for the game served at `base` ('/<id>/'): no indexing, no referrer, no microphone or camera, never framed; the page's own policy;
 *  its offline worker never cached and allowed only to fetch its own files. `more` is appended as it is (another file of the game that needs headers of its own). */
export const gameHeaders = (base, csp, more = '') => `${base}*
  X-Robots-Tag: noindex, nofollow, noarchive, noimageindex
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Permissions-Policy: microphone=(), camera=(), geolocation=()
  X-Frame-Options: DENY

${base}
  Content-Security-Policy: ${csp}

${base}sw.js
  Cache-Control: no-cache
  Content-Security-Policy: default-src 'none'; connect-src 'self'
${more}`;
