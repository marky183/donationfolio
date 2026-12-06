# DonationFolio

A private household web app for recording charitable gifts and building a year-end packet (PDF + CSV) for your tax preparer.

DonationFolio is a recordkeeper only. It is **not tax advice**, it does not file Form 8283, and the values you enter are user-set fair-market estimates — not a deduction.

This project was built with Grok / AI coding agents.

## What's in here

- Add cash or noncash donations, with optional photos
- Track receipts and contemporaneous written acknowledgments
- Year-level awareness banners for common Form 8283 thresholds (discuss them with your preparer)
- Export a year-end PDF packet and a CSV
- Local-only by default: the server binds to `127.0.0.1`

Screenshots in `demo-shots/` were taken against **fictional demo gifts** (Goodwill Demo, Test Food Bank, and similar), not real household data.

![Home](demo-shots/01-home.png)

## Tech stack

- Next.js 14 (App Router) + TypeScript + Tailwind CSS
- SQLite via `better-sqlite3` (`data/donationfolio.db`)
- Photos on disk in `uploads/`
- Sessions: httpOnly, SameSite=Strict cookies, HMAC-signed with `DF_SESSION_SECRET`

## Run it locally

You need Node.js 20+.

```bash
cp .env.example .env
# put a long random string in DF_SESSION_SECRET, or let setup-owner create .env for you

npm install
npm run setup-owner          # creates the owner account; password is written only to .owner-credentials
npm run seed-demo            # optional: fictional gifts so the UI isn't empty
npm run build
npm start                    # http://127.0.0.1:3000
```

For development, `npm run dev` also binds to `127.0.0.1:3000`.

Sign in with the login in `.owner-credentials`. That file is gitignored — never commit it.

Optional `setup-owner` env vars: `DF_HOUSEHOLD_NAME`, `DF_OWNER_LOGIN`, `DF_OWNER_NAME`.

## Tests

```bash
npm run typecheck
npm run lint
npm run build
npm run test:security        # throwaway db + server; does not use real data
```

See `TESTING.md` for what the security suite covers.

## License

MIT. See `LICENSE`.
