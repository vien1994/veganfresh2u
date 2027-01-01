# Tare

Workout and nutrition tracker for Android. Expo SDK 58, React Native, TypeScript, SQLite. No account and no server: data stays on the phone.

## Run it

Needs Node 22.13+.

```sh
npm install
npx expo start          # open in Expo Go on your phone; closest to instant
```

Expo Go must match SDK 58. If the Play Store copy does not, plug the phone in and press `a`: the CLI installs the right one.

## Build an APK

Push to `main` on GitHub. `.github/workflows/apk.yml` builds the app and attaches `tare.apk` to a new release. Open the release on your phone to install it.

Or use Expo's cloud, with a free Expo account:

```sh
npx eas-cli@latest login
npm run build:apk       # cloud build, gives you a download link
```

Or locally with Android Studio installed: `npx expo run:android --variant release`.

Rest alerts with the screen off need a real build. In Expo Go the timer only runs inside the app.

## Before sharing builds

- `src/config.ts`: set `CONTACT` to your email. Open Food Facts requires it in the User-Agent.
- `app.json`: change `android.package` if you want your own id. It cannot change after a Play Store release.

## Layout

| Path | What |
| --- | --- |
| `src/domain` | Pure logic: nutrient math, barcodes, progression, goals |
| `src/db` | Schema, migrations and queries. Add migrations to the end of `MIGRATIONS`; never edit one that shipped |
| `src/api` | Open Food Facts and USDA clients |
| `src/app` | Screens, one file per route |
| `src/components` | Shared UI, charts, nutrition label |
| `scripts` | Rebuild the bundled food database and the icons |

`npm test` runs the logic and SQL tests. `npm run typecheck` checks types.

## Rules worth knowing

- **Missing is not zero.** A nutrient nobody reported stays absent, and totals say how many foods listed it.
- **History is frozen.** Each log entry copies its nutrients, so correcting a food never changes past days.
- **Progression** is double progression: reach the top of the rep range on every set, then add weight. Three stalled sessions drop the weight 10%. See `planNext` in `src/domain/training.ts`.
- **A workout is a list you can change.** Start from picked exercises, a past workout, a saved one or nothing; programs only add saved workouts.
- **Three ways to log,** in `src/components/workout`: Timer, Just log and Targets. All write the same sets. Only Targets may suggest reps or count planned sets; the other two record what happened.
- **Colours live in `src/theme.ts`,** with separate light and dark palettes. Anything drawn on a card sits inside `OnCard`, so quiet controls pick a fill that shows.
- **Barcode order:** saved foods, Open Food Facts, USDA branded foods, then create from the label.

## Data sources

USDA National Nutrient Database for Standard Reference, Release 28. USDA FoodData Central. Open Food Facts (Open Database License).
