# Peptide Tracker

A private site for logging peptide doses alongside weight, built mainly around retatrutide.

| Light | Dark |
| --- | --- |
| ![Overview in light mode, with sample data](docs/overview.jpg) | ![Overview in dark mode, with sample data](docs/overview-dark.jpg) |

The weights and doses pictured are made-up sample data.

- **Calculator.** Vial amount and bac water in, dose per syringe unit out, or the other way round. A syringe and vial fill as you type, and you can drag the plunger. It shows its working and warns about likely mg/mcg mix-ups.
- **Log.** Weight, side effects, notes and doses for each day.
- **Program.** Your own doses and dates, stepped up every few weeks, with calendar reminders for dose days.
- **Overview.** This week at a glance, your weight trend, doses taken and planned, and weight loss at each dose. Several peptides share the same charts, and each mix of peptides and doses counts as its own phase.

It is a personal log, not medical advice, and it never suggests a dose. Retatrutide is investigational and not FDA approved.

## Run it

Needs Node 24 or newer.

```bash
npm install
npm run app
```

Open http://localhost:3000. The calculator, program builder and reminder downloads work without an account. Saving a program or keeping a log needs one.

Anyone who can open the site can create an account. `npm run app` only answers on this computer. Set `ALLOW_SIGNUPS=false` to close sign-ups after the first account.

## Example accounts

`npm run demo` adds five accounts with made-up histories: a stepped program, missed doses, a plateau, two peptides at once, and a brand new user. It writes their logins to `data/demo-logins.txt`, which git ignores. Run it again to bring the dates up to today. Only use it on a private copy, never on a site other people can reach.

## Your data

Entries are stored in `data/tracker.db` on the computer running the site. Git ignores that folder, so health data never reaches GitHub, and GitHub is **not a backup**. Use Settings, "Download my data", or copy the `data` folder while the site is stopped.

## Safety

- Every query is limited to the signed-in user, and every action is tested against another person's entries.
- Passwords are stored as scrypt hashes. Sign-in, sign-up and password changes have attempt limits, kept in the database.
- Limits by visitor use the address the hosting provider reports, so put the site behind a proxy that sets `X-Forwarded-For`.
- A forgotten password is reset with a one-time recovery code, shown once and stored only as a hash. No email service is needed. Someone who loses both can't get back in.
- Settings, "Delete account" removes the account and every entry in it, and overwrites them in the database file. Backups you copied yourself are not touched.
- Pages may only load this site's own files, and nothing is sent anywhere else.

## The math

    dose (mg) = vial (mg) ÷ water (mL) × units ÷ 100

This assumes a U-100 insulin syringe, where 100 units is 1 mL. The code is in `lib/dosing.ts` and the worked examples are in `test/dosing.test.ts`.

Weight loss at each dose is the slope of a line fitted through the weigh-ins while on that dose. It can't separate the dose from time on the drug, the dose before it, or diet.

The trend line is smoothed weight, so a day of water weight barely moves it. It follows real changes a few days behind.

## Development

Each change is made on its own branch and opened as a pull request. GitHub runs every test on it, and `main` only accepts changes that pass.

`npm run dev` starts a development server, `npm test` runs the unit tests, `npm run sit` runs the system tests in Chrome against a throwaway database and `npm run typecheck` checks types. It uses Next.js, Node's built-in SQLite, and the DM Sans font (SIL Open Font License), with no paid or outside services. Every query is limited to the signed-in user in `lib/store.ts`.
