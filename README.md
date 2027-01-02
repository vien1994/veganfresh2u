# Tare

Workout and nutrition tracker for Android. Expo SDK 58, React Native, TypeScript, SQLite. No account and no server: data stays on the phone.

## Run it

Needs Node 22.13+.

```sh
npm install
npx expo start          # open in Expo Go on your phone; closest to instant
```

Expo Go has no Health Connect, so phone, watch and scale data needs a real build.

Expo Go must match SDK 58. If the Play Store copy does not, plug the phone in and press `a`: the CLI installs the right one.

## Build an APK

Push to `main` on GitHub. `.github/workflows/apk.yml` builds the app and attaches `tare.apk` to a new release. Open the release on your phone to install it.

It runs on 64-bit phones with Android 8 or newer. For an older 32-bit one, add `armeabi-v7a` to `reactNativeArchitectures` there.

Or locally with Android Studio installed: `npx expo run:android --variant release`.

Rest alerts with the screen off need a real build. In Expo Go the timer only runs inside the app.

## Before sharing builds

- `src/config.ts`: set `CONTACT` to your email. Open Food Facts requires it in the User-Agent.
- `app.json`: change `android.package` if you want your own id. It cannot change after a Play Store release.

## Layout

| Path | What |
| --- | --- |
| `src/domain` | Pure logic: nutrient math, barcodes, goals |
| `src/db` | Schema, migrations and queries. Add migrations to the end of `MIGRATIONS`; never edit one that shipped |
| `src/api` | Open Food Facts and USDA clients |
| `src/app` | Screens, one file per route |
| `src/components` | Shared UI, charts, nutrition label |
| `scripts` | Rebuild the bundled food database and the icons |

`npm test` runs the logic and SQL tests. `npm run typecheck` checks types.

## Rules worth knowing

- **Missing is not zero.** A nutrient nobody reported stays absent, and totals say how many foods listed it.
- **History is frozen.** Each log entry copies its nutrients, so correcting a food never changes past days.
- **Training is a log, not a session.** There is nothing to start, finish or resume: `logSet` adds a set to a day and saves it. Workouts and Timer share one day through `useDayLog`. Exercises without sets yet are kept aside as `pending`, so they never count as training.
- **Phone, watch and scale data comes from Health Connect only**, and only for the kinds someone turned on (`settings.devices`). `healthSource.ts` is the one file that talks to it, and it only reads. Steps, sleep, heart rate and watch workouts are read when shown and never stored. Scale readings become weigh-ins; `weighInsToAdd` makes sure a typed weight wins and a deleted one stays deleted.
- **`react-native-health-connect` stays on 5.2.0** until React Native is 0.89 or newer: version 6 needs it.
- **Nothing is suggested.** The app shows what was logged and what the user set. No planned weights or reps, no projections, no smoothed numbers, no nudges. The one estimate is the calorie goal people ask for in setup or on Body info.
- **Erase everything** (Settings, Start over) empties every table in `backup.ts`, so a new table has to be added to `TABLES` there. It asks twice.
- **Setup runs once, on a new install.** `setupDone` stays false until the questions are answered or skipped; any earlier data counts as done. Setup and Body info share `useBodyForm` and `goalForm`, so they always agree.
- **Calorie goals** use the National Academies' 2023 energy equations (`energyNeed`), tested against their published tables. Speeds that would go under 1,200 or 1,500 calories are never offered, nor is losing weight when already underweight.
- **Calories and macros have no default.** `settings.targets` holds what the user set. `goals` from `useData` adds recommended amounts for vitamins, minerals, fiber and limits only, from their body info or the FDA Daily Values. Weight lives only in the weigh-ins. Goals never move by themselves.
- **No workout goal appears until someone sets it.** `settings.schedule` is null until chosen on Workout schedule, and Home offers to set it up. There are no goals for single lifts: `goal_weight_kg` and `goal_reps` on `exercises` are left from 1.7 and unused, kept so older backups still restore.
- **Writes go through `inOrder`.** One connection is shared, so overlapping transactions would fail.
- **Home only shows.** Logging belongs to Food, Workouts and Timer. Reps are never filled in.
- **Colours live in `src/theme.ts`,** with separate light and dark palettes. Anything drawn on a card sits inside `OnCard`, so quiet controls pick a fill that shows.
- **Barcode order:** saved foods, Open Food Facts, USDA branded foods, then create from the label.

## Data sources

USDA National Nutrient Database for Standard Reference, Release 28. USDA FoodData Central. Open Food Facts (Open Database License).
