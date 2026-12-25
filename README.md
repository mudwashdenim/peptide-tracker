# Peptide Tracker

A private site for logging peptide doses alongside weight, built mainly around retatrutide.

![Overview with sample data](docs/overview.jpg)

- **Calculator.** Vial amount and bac water in, dose per syringe unit out, or the other way round. It shows its working and warns about likely mg/mcg mix-ups.
- **Log.** Weight, side effects, notes and doses for each day.
- **Program.** Your own doses and dates, stepped up every few weeks, with calendar reminders for dose days.
- **Overview.** Weight over time, doses taken and planned, and weight loss at each dose.

It is a personal log, not medical advice, and it never suggests a dose. Retatrutide is investigational and not FDA approved.

## Run it

Needs Node 24 or newer.

```bash
npm install
npm run app
```

Open http://localhost:3000. The first visitor creates the account, and sign-ups then close. Set `ALLOW_SIGNUPS=true` to let others join.

## Your data

Entries are stored in `data/tracker.db` on the computer running the site. Git ignores that folder, so health data never reaches GitHub, and GitHub is **not a backup**. Use Settings, "Download my data", or copy the `data` folder while the site is stopped.

## The math

    dose (mg) = vial (mg) ÷ water (mL) × units ÷ 100

This assumes a U-100 insulin syringe, where 100 units is 1 mL. The code is in `lib/dosing.ts` and the worked examples are in `test/dosing.test.ts`.

Weight loss at each dose is the slope of a line fitted through the weigh-ins while on that dose. It can't separate the dose from time on the drug, the dose before it, or diet.

## Development

`npm run dev` starts a development server, `npm test` runs the tests and `npm run typecheck` checks types. It uses Next.js and Node's built-in SQLite, with no paid or outside services. Every query is limited to the signed-in user in `lib/store.ts`.
