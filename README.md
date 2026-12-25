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

Needs Node 24 or newer, and Postgres (on a Mac, `brew install postgresql@18`).

```bash
npm install
npm run db
npm run migrate
npm run app
```

`npm run db` starts a private Postgres in `data/postgres` and writes its address to `.env.local`. Only your user account on this computer can open it. `npm run db -- stop` stops it.

Open http://localhost:3000. The calculator, program builder and reminder downloads work without an account. Saving a program or keeping a log needs one.

Anyone who can open the site can create an account. `npm run app` only answers on this computer. Set `ALLOW_SIGNUPS=false` to close sign-ups after the first account.

## Put it online

The site is set up for [Vercel](https://vercel.com) with a [Neon](https://neon.com) Postgres database. Both have free plans, and Vercel's is for personal, non-commercial sites.

1. In Vercel, import this repository, but add the database before the first deploy.
2. Under Storage, create a Neon database on the free plan in Washington, D.C. (`iad1`), and connect it to the project for **Production only**.
3. Deploy. The build creates the tables by itself.

After that, every change merged to `main` goes online. Other branches never do.

These run on your own computer and look after the online copy:

| Command | What it does |
|---|---|
| `npm run online -- connect` | Asks for the database address and keeps it in `.env.online`, which git ignores |
| `npm run online -- copy` | Copies real accounts from an older `data/tracker.db`. Never replaces an account or changes the original |
| `npm run online -- backup` | Saves everything to `data/backups` and removes its own copies over 30 days old |
| `npm run online -- daily` | On a Mac, does that backup every day at noon, or when the Mac next wakes |
| `npm run online -- restore <file>` | Puts a backup into an empty database |

## Example accounts

`npm run demo` adds five accounts with made-up histories: a stepped program, missed doses, a plateau, two peptides at once, and a brand new user. It writes their logins to `data/demo-logins.txt`, which git ignores. Run it again to bring the dates up to today. It refuses to run against any database that isn't on this computer.

## Your data

Entries are kept in Postgres. Git ignores the `data` folder and every `.env` file, so health data and database addresses never reach GitHub, and GitHub is **not a backup**. Use Settings, "Download my data", for a copy of your own entries. Online, set up the daily backup above: Neon's free plan only keeps 6 hours of history.

## Safety

- Every query is limited to the signed-in user, and every action is tested against another person's entries.
- Passwords are stored as scrypt hashes. Sign-in, sign-up and password changes have attempt limits, kept in the database.
- Limits by visitor use the address the hosting provider reports in `X-Forwarded-For`. Vercel sets this itself, so visitors can't fake it.
- The connection to an online database is always encrypted, and the server's identity is checked.
- A forgotten password is reset with a one-time recovery code, shown once and stored only as a hash. No email service is needed. Someone who loses both can't get back in.
- Settings, "Delete account" removes the account and every entry in it. Daily backups that still hold them are gone within 30 days.
- Pages may only load this site's own files, and nothing is sent anywhere else.

## The math

    dose (mg) = vial (mg) ÷ water (mL) × units ÷ 100

This assumes a U-100 insulin syringe, where 100 units is 1 mL. The code is in `lib/dosing.ts` and the worked examples are in `test/dosing.test.ts`.

Weight loss at each dose is the slope of a line fitted through the weigh-ins while on that dose. It can't separate the dose from time on the drug, the dose before it, or diet.

The trend line is smoothed weight, so a day of water weight barely moves it. It follows real changes a few days behind.

## Development

Each change is made on its own branch and opened as a pull request. GitHub runs every test on it, and `main` only accepts changes that pass.

`npm run dev` starts a development server, `npm test` runs the unit tests, `npm run sit` runs the system tests in Chrome. Both use a throwaway Postgres in `.sit` and `npm run typecheck` checks types. It uses Next.js, Postgres, and the DM Sans font (SIL Open Font License), with no paid services. Every query is limited to the signed-in user in `lib/store.ts`.
