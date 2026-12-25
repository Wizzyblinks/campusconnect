# NUC university directory audit

The audit is read-only. It loads the bundled NUC directory, reads Institution documents and campus subdocuments, and reports exact matches, unmatched records, ambiguous candidates, possible duplicates, Ritman University campus status, and proposed changes. It contains no database write operations, disables Mongoose automatic index/collection creation, and accepts no command-line arguments.

## Run from StackShift production

Run this only as a one-off process from the **production backend service console/job** in StackShift. Do not run it from a developer machine, local service, or staging environment.

1. Configure the one-off job to use `MONGO_URI` injected from StackShift's secret manager. It must use a MongoDB user with read-only access to the production database. Do not paste the URI into a command, print it, or store it in a file.
2. Set the non-secret environment markers for that one-off job:
   - `NODE_ENV=production`
   - `STACKSHIFT_ENVIRONMENT=production`
   - `STACKSHIFT_PRODUCTION_MONGO_HOST` to the approved production MongoDB hostname (without credentials or URI scheme).
   - `STACKSHIFT_PRODUCTION_MONGO_DATABASE` to the approved production database name.
3. Confirm the job is attached to the production backend service and run:

   ```text
   npm run db:audit-nuc-universities
   ```

The audit refuses to run unless the production markers, MongoDB configuration, expected host, and expected database are present. After connecting, it verifies that Mongoose reports the configured host and database. Its output identifies the target as StackShift production and prints the database name; the host and connection string are withheld.

This script does not load `dotenv/config` and does not read `.env` files. Do not run the seed script as an audit. A successful audit does not authorize applying any seed changes.
