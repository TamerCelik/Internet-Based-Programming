import fs from 'node:fs';
import pg from 'pg';
import { createApp } from './app.js';

const { DATABASE_URL, JWT_SECRET, TURN_SECRET, TURN_HOST, PORT = 3000 } = process.env;
if (!DATABASE_URL || !JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('DATABASE_URL ve en az 32 karakterlik JWT_SECRET gerekli (.env.example dosyasına bakın)');
  process.exit(1);
}
if (!TURN_HOST || !TURN_SECRET) {
  console.warn('Uyarı: TURN_HOST veya TURN_SECRET tanımlı değil; görüntülü aramalar bazı ağlarda bağlanamayabilir.');
}
const db = new pg.Pool({ connectionString: DATABASE_URL });
await db.query(fs.readFileSync(new URL('../schema.sql', import.meta.url), 'utf8'));
const server = createApp({ db, jwtSecret: JWT_SECRET, turnSecret: TURN_SECRET, turnHost: TURN_HOST })
  .listen(PORT, () => console.log(`KidCont sunucusu ${PORT} portunda`));
process.on('SIGTERM', () => {
  server.close(() => db.end().then(() => process.exit(0)));
});
