import { migrate } from './migrations.js';
import { openDatabase, writeTransaction } from './sqlite.js';

const userFixtures = [
  ['luna.dev', 'luna@example.test'],
  ['mateo.codes', 'mateo@example.test'],
  ['sofia.ui', 'sofia@example.test'],
  ['diego.data', 'diego@example.test'],
  ['valentina.tech', 'valentina@example.test'],
  ['nico.builds', 'nico@example.test'],
  ['camila.reads', 'camila@example.test'],
] as const;

const postFixtures = [
  { title: 'Cómo mantener el foco en proyectos largos', content: 'Dividir una meta grande en entregas pequeñas ayuda a ver el avance y ajustar el rumbo a tiempo.', levels: 1 },
  { title: 'Mi primer sitio con TypeScript', content: 'El tipado me ayudó a encontrar errores antes de ejecutar la aplicación. ¿Qué les sirvió al empezar?', levels: 2 },
  { title: 'Ideas para una interfaz más clara', content: 'Menos ruido visual y mejores estados vacíos pueden hacer que una pantalla se sienta mucho más sencilla.', levels: 3 },
  { title: 'Qué aprendí al modelar comentarios', content: 'Una relación padre e hijo junto con una consulta recursiva permite construir conversaciones anidadas.', levels: 4 },
  { title: 'Pequeños hábitos para revisar código', content: 'Leer los cambios en partes pequeñas facilita explicar cada decisión y detectar problemas temprano.', levels: 5 },
  { title: 'SQLite para desarrollo local', content: 'Es rápido de levantar y permite practicar migraciones, índices y transacciones sin servicios adicionales.', levels: 6 },
  { title: 'Un diseño que funciona en móvil', content: 'Probar primero el contenido esencial ayuda a ordenar mejor los controles y la jerarquía visual.', levels: 7 },
  { title: 'Cómo documentar decisiones técnicas', content: 'Anotar el motivo de una decisión y sus compromisos deja contexto útil para el siguiente cambio.', levels: 8 },
  { title: 'Mi lista de lectura de esta semana', content: 'Estoy buscando artículos sobre bases de datos, accesibilidad web y diseño de sistemas pequeños.', levels: 4 },
  { title: 'Una pregunta sobre paginación', content: '¿Qué detalles consideran al crear cursores estables cuando varias publicaciones comparten fecha?', levels: 2 },
] as const;

const db = openDatabase();

try {
  await migrate(db);
  const summary = await writeTransaction(db, () => {
    const userIds = userFixtures.map(([username, email]) => {
      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | undefined;
      if (existing) return existing.id;
      const result = db.prepare(
        'INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)'
      ).run(username, email, 'seed-only-placeholder');
      return Number(result.lastInsertRowid);
    });
    const getFixtureUserId = (index: number): number => {
      const id = userIds[index % userIds.length];
      if (id === undefined) throw new Error('Seed user is missing');
      return id;
    };

    let createdPosts = 0;
    let createdComments = 0;
    for (const [postIndex, fixture] of postFixtures.entries()) {
      const existingPost = db.prepare('SELECT id FROM posts WHERE title = ?').get(fixture.title) as { id: number } | undefined;
      let postId: number;
      if (existingPost) {
        postId = existingPost.id;
      } else {
        const result = db.prepare(
          'INSERT INTO posts (author_id, title, content) VALUES (?, ?, ?)'
        ).run(getFixtureUserId(postIndex), fixture.title, fixture.content);
        postId = Number(result.lastInsertRowid);
        createdPosts++;
      }

      let parentId: number | null = null;
      for (let depth = 1; depth <= fixture.levels; depth++) {
        const content = `Respuesta de nivel ${depth} para la conversación ${postIndex + 1}.`;
        const existing = parentId === null
          ? db.prepare('SELECT id FROM comments WHERE post_id = ? AND parent_id IS NULL AND content = ?').get(postId, content)
          : db.prepare('SELECT id FROM comments WHERE post_id = ? AND parent_id = ? AND content = ?').get(postId, parentId, content);
        const saved = existing as { id: number } | undefined;
        if (saved) {
          parentId = saved.id;
          continue;
        }
        const insertedId: number | bigint = db.prepare(`
          INSERT INTO comments (post_id, author_id, parent_id, content)
          VALUES (?, ?, ?, ?)
        `).run(postId, getFixtureUserId(postIndex + depth), parentId, content).lastInsertRowid;
        parentId = Number(insertedId);
        createdComments++;
      }
    }

    return { users: userFixtures.length, posts: postFixtures.length, createdPosts, createdComments };
  });

  console.log(`Seed listo. ${summary.users} usuarios de muestra, ${summary.posts} publicaciones configuradas, ${summary.createdPosts} publicaciones nuevas y ${summary.createdComments} comentarios nuevos.`);
  console.log('Las cuentas de muestra usan un valor placeholder y no sirven para iniciar sesión.');
} finally {
  db.close();
}
