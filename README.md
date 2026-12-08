<div align="center">

<img src="mobile/assets/icon.png" alt="DashMind icon" width="140">

# DashMind

**🎙️ Ask your car anything. AI + voice assistant, right on the dashboard.**

AI-powered OBD-II dashboard for your car · Mobile app (React Native / Expo)

`🤖 AI analysis` · `🎙️ Voice assistant` · `📡 ELM327 BLE` · `🌎 EN / PT / ES / FR`

</div>

> ### 🎙️ AI with voice
> Tap ✨, **just speak** and get the answer read aloud. The assistant knows your car's live state (speed, RPM,
> temperature, battery, consumption, faults) and works with **Claude, OpenAI, Gemini or OpenRouter**.

Live car dashboard through an **ELM327 BLE** adapter (Vgate), with AI analysis and a voice assistant. Speed, RPM,
throttle, G-force, fuel consumption, gear, 0–100 / 60–100 / 100–0 measurements, trips recorded in SQLite, diagnostics
(fault codes, freeze frame, inspection readiness, VIN) and alerts. The interface is available in 4 languages: English,
Português, Español and Français.

<p align="center">
  <img src="assets/phone-screens.png" alt="Dashboard, fault codes and settings on a phone" width="100%">
</p>

## Screens

### Phone dashboard

Speedometer and tachometer, a warning when the check-engine light is on, a **fault codes** tab (with severity and repair
hints, freeze frame and inspection readiness) and **settings** (language, auto-connect, redline, shift light, vibration
and night mode).

### 7" screen dashboard

Landscape layout designed for a tablet or head unit: RPM, speed, acceleration panel (G-force, throttle and 0–100
measurement), temperature, battery, fuel use, gear, engine load and top speed.

<p align="center">
  <img src="assets/dashboard-7in.png" alt="Dashboard on a 7-inch screen" width="100%">
</p>

### Voice assistant

Tap the ✨ button in the top-left corner. It opens already listening, transcribes live and sends when you say
**"send now"** (or tap the button). It answers any subject, not just the car: the reply is shown in large letters and read
aloud. The assistant receives the car's state at the moment of sending (speed, RPM, temperature, battery, consumption,
faults) and history totals. While driving, answers are limited to 2 sentences.

<p align="center">
  <img src="assets/assistant-7in.png" alt="Voice assistant on a 7-inch screen" width="100%">
</p>

## Running

All commands below run inside `mobile/`. Native BLE **does not run in Expo Go** — you need a development build.

```bash
cd mobile
npm install
npx expo run:android        # Android over USB (free)
npx expo run:ios            # iPhone: needs a Mac + Xcode
eas build --profile development --platform ios|android   # in the cloud (iPhone requires Apple Developer, US$ 99/year)
eas build --profile preview --platform android            # APK to install directly
```

No car? Use **simulate connection** (the discreet link below the main button). On the web (`npx expo start --web`) only
the simulator works and history is kept in memory.

## Tests

```bash
npm test          # PIDs, DTC, consumption, gear, readiness, VIN, measurements, summary, backup, AI providers, voice
npm run typecheck
```

## AI (4 providers)

Pick the provider in the **AI** tab: **Claude, OpenAI, Gemini or OpenRouter**. Each has its own key (phone
Keychain/Keystore) and the model name is editable. "Test connection" validates the key and model.

- **Analyze everything**: summarizes the whole history (month-by-month consumption, driving, acceleration, fault codes)
  and returns a score, consumption trend, heavy-foot detection, recurring faults and an action plan. **See exactly what
  will be sent** shows the JSON.
- **Analyze trip**: the same analysis for a single trip.
- Only **aggregated summaries** leave the phone, never the raw samples. Usage is billed to your provider account.

## Backup

**Settings → Data backup**: exports trips, analyses, records and fault history to a `.json` file and restores without
duplicating.

## Limits

Engine ECU only (generic OBD-II); ABS/airbag use a proprietary protocol. The gear ratios in `mobile/src/obd/gear.ts` are
approximate. More details (communication speed, first-test checklist on the car) are in
[`mobile/README.md`](mobile/README.md).
