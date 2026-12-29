import { migrate } from './migrate.ts';

const { MAINTENANCE_DATABASE_URL: ownerUrl, DATABASE_URL: appUrl } = process.env;
if (process.argv[2] !== 'migrate') throw new Error('Use: pnpm db:migrate');
if (!ownerUrl || !appUrl) {
  console.error('MAINTENANCE_DATABASE_URL (owner of the database) and DATABASE_URL (the app role) are needed.');
  process.exit(1);
}
await migrate({ ownerUrl, appUrl });
console.log('The database is up to date.');
