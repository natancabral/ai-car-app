const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const config = getDefaultConfig(__dirname);

// Na web, os módulos "fabric" do react-native-svg chamam TurboModuleRegistry.getEnforcing, que só existe
// no celular, e quebram durante o hot reload. Aqui eles viram um módulo vazio.
const stub = path.resolve(__dirname, 'src/web/empty-native-module.js');
const original = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (platform === 'web' && /fabric\/NativeSvg\w*Module$/.test(moduleName) && context.originModulePath.includes('react-native-svg')) {
    return { type: 'sourceFile', filePath: stub };
  }
  return (original ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
