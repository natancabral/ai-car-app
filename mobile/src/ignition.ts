import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null;

/** toca o som de aceleração (falha em silêncio: nunca deve atrapalhar a conexão) */
export function playIgnition() {
  try {
    if (!player) {
      setAudioModeAsync({ playsInSilentMode: true }).catch(() => {});
      player = createAudioPlayer(require('../assets/sounds/acceleration.mp3'));
    }
    player.volume = 0.6;
    player.seekTo(0).catch(() => {});
    player.play();
  } catch {}
}
