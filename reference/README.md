# Reference only. Do NOT run, do NOT import.

`postgres/schema.sql` is the verified database design (60 tables, business rules, access rules) written for Postgres.
It is NOT used in Phase 1. The app runs on mock data in the browser (see `docs/00-ARCHITECTURE.md`).

Use it later, in Phase 2, as the blueprint when the real MySQL database on cPanel is created:
- table and column names come from here (`docs/07-data-model.json` is the same list in JSON)
- every business function (`pos_checkout`, `receive_goods`, ...) becomes a server endpoint (`docs/08-api-contract.json`)
- `demo_seed.sql` shows the sample rows that match the design numbers
Lovable must ignore this folder.
