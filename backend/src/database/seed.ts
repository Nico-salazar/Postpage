import { openDatabase } from './sqlite.js';
import { seedDatabase } from './seed-data.js';

const db = openDatabase();
try {
  const summary = await seedDatabase(db);
  console.log(`Seed listo: catálogo de ${summary.users} usuarios y ${summary.posts} publicaciones; se agregaron ${summary.createdPosts} publicaciones y ${summary.createdComments} comentarios.`);
  console.log('Las cuentas de muestra usan un valor placeholder y no sirven para iniciar sesión.');
} finally {
  db.close();
}
