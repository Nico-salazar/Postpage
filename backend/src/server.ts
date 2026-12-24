import 'dotenv/config';
import { createApp } from './app.js';
import { openDatabase } from './database/sqlite.js';
import { migrate } from './database/migrations.js';

const port = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535');
}

const db = openDatabase();
try {
  await migrate(db);
} catch (error) {
  db.close();
  throw error;
}
const app = createApp(db);
const server = app.listen(port, () => {
  console.log(`Backend listening on http://localhost:${port}`);
});

function shutdown(): void {
  server.close(() => {
    db.close();
  });
}

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
