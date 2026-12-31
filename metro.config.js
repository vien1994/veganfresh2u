const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// The offline USDA food database, and SQLite's WebAssembly build for the browser preview.
for (const ext of ['db', 'wasm']) {
  if (!config.resolver.assetExts.includes(ext)) config.resolver.assetExts.push(ext);
}
config.server.enhanceMiddleware = (middleware) => (req, res, next) => {
  res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  return middleware(req, res, next);
};
module.exports = config;
