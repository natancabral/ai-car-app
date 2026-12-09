// Precisa ser o primeiro import: mantém os timers rodando enquanto o CarPlay/Android Auto
// usa o app com o celular bloqueado ou em segundo plano.
import '@iternio/react-native-auto-play/installTimers';
import { registerRootComponent } from 'expo';

import App from './App';
import { registerCarApp } from './car/CarApp';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
registerCarApp();
