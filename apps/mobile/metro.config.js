const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
// Анимации персонажей Rive (.riv) подключаются через require().
config.resolver.assetExts.push('riv');

module.exports = config;
