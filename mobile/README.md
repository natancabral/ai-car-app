# DashMind (React Native / Expo)

Live car dashboard through an ELM327 BLE adapter (Vgate): speed, RPM, throttle, G-force, fuel consumption, gear,
0–100 / 60–100 / 100–0 measurements, trips recorded in SQLite, AI analysis, diagnostics (codes, freeze frame,
readiness, VIN) and alerts.

## Running

Native BLE **does not run in Expo Go** — you need a development build.

```bash
npm install
npx expo run:android        # Android over USB (free)
npx expo run:ios            # iPhone: needs a Mac + Xcode
eas build --profile development --platform ios|android   # in the cloud (iPhone requires Apple Developer, US$ 99/year)
eas build --profile preview --platform android            # APK to install directly
```

No car? Use **simulate connection** (discreet link below the main button). On the web (`npx expo start --web`) only the
simulator works and history is kept in memory.

## Tests

```bash
npm test          # 39 tests: PIDs, DTC, consumption, gear, readiness, VIN, measurements, summary, backup, 4 AI providers, voice
npm run typecheck
```

## AI (4 providers) and voice assistant

Pick the provider in the **AI** tab: **Claude, OpenAI, Gemini or OpenRouter**. Each has its own key (phone
Keychain/Keystore) and the model name is editable, because names change. "Test connection" validates the key and model.
Claude uses strict JSON; for the others, the schema goes in the prompt and the response is validated and completed
(`src/llm.ts`, `src/ai.ts`).

- **Analyze everything** (AI tab, works without the car: home screen → *History and AI analysis*): summarizes the whole
  history in numbers (month-by-month consumption, driving, acceleration, fault codes and when they were cleared) and
  returns a score, consumption trend, heavy foot, recurring faults, suspected bad fuel and an action plan. **See exactly
  what will be sent** shows the JSON.
- **Analyze trip** (Trip → history → trip): the same analysis for a single trip.
- Only **aggregated summaries** leave the phone, never the raw samples. Usage is billed to your provider account.
- Bad fuel is not measured directly: the AI only infers it from indirect signals and answers "inconclusive" without data.

**Voice assistant:** ✨ button in the top-left corner. It opens already listening (pt-BR), transcribes live and sends
when you say **"send now"** (or via the button). It answers any subject, not just the car. The answer appears in large
letters and is read aloud (speaker icon at the top toggles it). The assistant receives the car's state at the moment of
sending (speed, RPM, temperature, battery, consumption, faults) and history totals. It uses `expo-speech-recognition`,
which is native: it **does not exist in Expo Go** (without it the assistant keeps working by text) and needs the
development build. While driving, answers are limited to 2 sentences.

## Communication speed

Applied: responses without spaces/echo/headers, `ATAT2` (adaptive timeout), suffix `1` on requests (the ELM327 does not
wait for the other ECUs; with a fallback for clones that don't accept it), protocol saved per adapter (skips the
automatic search, which takes seconds on ISO 9141-2) and a round-robin read loop (speed/RPM/throttle every cycle, the
rest alternating). The dashboard shows the real rate (`x.x/s`) at the top. The ISO 9141-2 limit (10.4 kbaud) cannot be
beaten in software.

## Backup

**Settings → Data backup**: exports trips, analyses, records and fault history to a `.json` file and restores without
duplicating.

## First test on the car (checklist)

1. The adapter shows up in the scan, marked **OBD**.
2. The connection completes and shows the protocol (ISO 9141-2 on older cars, CAN on newer ones).
3. Which sensors respond: check the log (**Settings → Command log → Share**). If there is no `0110` (MAF), consumption
   is estimated from MAP — calibrate it in **Settings → Consumption** after a full tank (real km/L).
4. Real refresh rate (ISO 9141-2 is slow). During a performance measurement the app reads only speed/RPM/throttle.
5. Read codes; only clear them if there are any.
6. If something fails, share the command log.

## Limits

Engine ECU only (generic OBD-II). ABS/airbag use a proprietary protocol. The gear ratios in `src/obd/gear.ts` are
approximate.
