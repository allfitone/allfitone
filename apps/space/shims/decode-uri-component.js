/**
 * The link decoder, in the shape query-string 7 expects.
 *
 * Expo Router reads the query of every link that opens the app with query-string 7,
 * which asks for `decode-uri-component` 0.2. That release takes twice as long with
 * every few malformed characters, so a short link could freeze the app
 * (GHSA-vcc3-ghjq-m6fr, GHSA-qr28-fpjm-wq7f). The fixed one is an ES module, and
 * `require` hands query-string an object where it calls a function.
 *
 * `metro.config.js` sends the import here. Goes when Expo Router leaves query-string 7.
 */

module.exports = require('decode-uri-component').default
