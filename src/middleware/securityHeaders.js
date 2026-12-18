// Browser security headers (what the popular "helmet" package does, kept small and explicit).
//
// Content-Security-Policy: the browser may only load scripts, styles, images and API calls
// from our own server. Even if someone managed to store <script> text in a product name,
// the browser would refuse to run it. (All our JS is in files - there are no inline scripts.)
// style-src allows 'unsafe-inline' because the pages use some style="" attributes.
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

module.exports = (req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP);
  res.setHeader('X-Content-Type-Options', 'nosniff');        // don't guess file types
  res.setHeader('X-Frame-Options', 'DENY');                  // no embedding in iframes (clickjacking)
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
};
