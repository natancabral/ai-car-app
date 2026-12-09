/**
 * Config plugin: CarPlay (iOS) e Android Auto via @iternio/react-native-auto-play.
 *
 * iOS
 *  - adiciona a cena do CarPlay (HeadUnitSceneDelegate) ao UIApplicationSceneManifest,
 *    mantendo a cena do celular do Expo (SceneDelegate) como está;
 *  - adiciona o entitlement do CarPlay (padrão: driving-task). O ícone só aparece num carro
 *    de verdade depois que a Apple aprovar esse entitlement para o seu Team ID. No simulador
 *    de CarPlay do Xcode funciona sem aprovação.
 *    Para gerar um build de aparelho ANTES da aprovação (o perfil de assinatura recusaria o
 *    entitlement), rode o prebuild com CARPLAY_ENTITLEMENT=0;
 *  - faz o AppDelegate iniciar o JS quando o app é aberto direto pelo CarPlay (sem a tela do
 *    celular, o Expo não inicia o React Native sozinho).
 *
 * Android
 *  - define a categoria do app no Android Auto (padrão: iot).
 *
 * Uso no app.json: ["./plugins/withCarApp", { "carplayEntitlement": "driving-task", "androidAutoCategory": "iot" }]
 */
const { withAppDelegate, withEntitlementsPlist, withGradleProperties, withInfoPlist } = require('expo/config-plugins');

const HEADLESS_MODULE = 'DashMindCarHeadless';
const MARK = '// dashmind-carapp';

const ENTITLEMENTS = {
  'driving-task': 'com.apple.developer.carplay-driving-task',
  audio: 'com.apple.developer.carplay-audio',
  communication: 'com.apple.developer.carplay-communication',
  maps: 'com.apple.developer.carplay-maps',
  fueling: 'com.apple.developer.carplay-fueling',
};

const ANDROID_CATEGORIES = ['navigation', 'poi', 'parking', 'charging', 'iot', 'messaging', 'calling', 'weather'];

function withCarPlayScene(config) {
  return withInfoPlist(config, (c) => {
    const manifest = (c.modResults.UIApplicationSceneManifest ??= {});
    const configs = (manifest.UISceneConfigurations ??= {});
    configs.CPTemplateApplicationSceneSessionRoleApplication = [
      {
        UISceneClassName: 'CPTemplateApplicationScene',
        UISceneConfigurationName: 'CarPlayHeadUnit',
        UISceneDelegateClassName: 'HeadUnitSceneDelegate',
      },
    ];
    return c;
  });
}

function withCarPlayEntitlement(config, kind) {
  return withEntitlementsPlist(config, (c) => {
    for (const key of Object.values(ENTITLEMENTS)) delete c.modResults[key];
    if (kind && process.env.CARPLAY_ENTITLEMENT !== '0') {
      const key = ENTITLEMENTS[kind];
      if (!key) throw new Error(`withCarApp: carplayEntitlement inválido "${kind}" (use ${Object.keys(ENTITLEMENTS).join(', ')})`);
      c.modResults[key] = true;
    }
    return c;
  });
}

const SWIFT_MEMBERS = `
  ${MARK}-members
  /// View fora da tela que liga o React Native quando o app é aberto só pelo CarPlay.
  private var carAppWarmupView: UIView?
  private var carAppObserver: NSObjectProtocol?

  private func observeCarAppLaunch() {
    carAppObserver = NotificationCenter.default.addObserver(
      forName: UIScene.willConnectNotification, object: nil, queue: .main
    ) { [weak self] note in
      guard let self, let scene = note.object as? UIScene,
            scene.session.role == .carTemplateApplication,
            self.window == nil, self.carAppWarmupView == nil,
            let factory = self.reactNativeFactory else { return }
      self.carAppWarmupView = factory.rootViewFactory.view(withModuleName: "${HEADLESS_MODULE}", initialProperties: nil)
    }
  }
`;

function withCarAppDelegate(config) {
  return withAppDelegate(config, (c) => {
    if (c.modResults.language !== 'swift') throw new Error('withCarApp: AppDelegate em Swift esperado');
    let src = c.modResults.contents;
    if (src.includes(MARK)) return c;
    src = src.replace(/(internal import Expo\n)/, `$1import CarPlay\n`);
    src = src.replace(
      /(var reactNativeFactory: RCTReactNativeFactory\?\n)/,
      `$1${SWIFT_MEMBERS}`,
    );
    src = src.replace(
      /(\n(\s*)return super\.application\(application, didFinishLaunchingWithOptions: launchOptions\))/,
      `\n$2observeCarAppLaunch() ${MARK}$1`,
    );
    if (!src.includes(`observeCarAppLaunch() ${MARK}`) || !src.includes(`${MARK}-members`) || !src.includes('import CarPlay')) {
      throw new Error('withCarApp: não consegui modificar o AppDelegate.swift (template do Expo mudou?)');
    }
    c.modResults.contents = src;
    return c;
  });
}

function withAndroidAutoCategory(config, category) {
  if (!ANDROID_CATEGORIES.includes(category)) {
    throw new Error(`withCarApp: androidAutoCategory inválida "${category}" (use ${ANDROID_CATEGORIES.join(', ')})`);
  }
  return withGradleProperties(config, (c) => {
    const key = 'ReactNativeAutoPlay_androidAutoAppCategory';
    c.modResults = c.modResults.filter((p) => !(p.type === 'property' && p.key === key));
    c.modResults.push({ type: 'property', key, value: category });
    return c;
  });
}

module.exports = function withCarApp(config, props = {}) {
  const { carplayEntitlement = 'driving-task', androidAutoCategory = 'iot' } = props;
  config = withCarPlayScene(config);
  config = withCarPlayEntitlement(config, carplayEntitlement);
  config = withCarAppDelegate(config);
  config = withAndroidAutoCategory(config, androidAutoCategory);
  return config;
};

module.exports.HEADLESS_MODULE = HEADLESS_MODULE;
