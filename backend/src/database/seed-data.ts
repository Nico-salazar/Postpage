import type { DatabaseSync } from 'node:sqlite';
import { migrate } from './migrations.js';
import { writeTransaction } from './sqlite.js';

const namedUsers = [
  ['luna.dev', 'luna@example.test'], ['mateo.codes', 'mateo@example.test'],
  ['sofia.ui', 'sofia@example.test'], ['diego.data', 'diego@example.test'],
  ['valentina.tech', 'valentina@example.test'], ['nico.builds', 'nico@example.test'],
  ['camila.reads', 'camila@example.test'],
] as const;

const namedPosts = [
  { title: 'Cómo mantener el foco en proyectos largos', content: 'Dividir una meta grande en entregas pequeñas ayuda a ver el avance y ajustar el rumbo a tiempo.', levels: 3 },
  { title: 'Mi primer sitio con TypeScript', content: 'El tipado me ayudó a encontrar errores antes de ejecutar la aplicación. ¿Qué les sirvió al empezar?', levels: 3 },
  { title: 'Ideas para una interfaz más clara', content: 'Menos ruido visual y mejores estados vacíos pueden hacer que una pantalla se sienta mucho más sencilla.', levels: 3 },
  { title: 'Qué aprendí al modelar comentarios', content: 'Una relación padre e hijo junto con una consulta recursiva permite construir conversaciones anidadas.', levels: 4 },
  { title: 'Pequeños hábitos para revisar código', content: 'Leer los cambios en partes pequeñas facilita explicar cada decisión y detectar problemas temprano.', levels: 5 },
  { title: 'SQLite para desarrollo local', content: 'Es rápido de levantar y permite practicar migraciones, índices y transacciones sin servicios adicionales.', levels: 6 },
  { title: 'Un diseño que funciona en móvil', content: 'Probar primero el contenido esencial ayuda a ordenar mejor los controles y la jerarquía visual.', levels: 7 },
  { title: 'Cómo documentar decisiones técnicas', content: 'Anotar el motivo de una decisión y sus compromisos deja contexto útil para el siguiente cambio.', levels: 8 },
  { title: 'Mi lista de lectura de esta semana', content: 'Estoy buscando artículos sobre bases de datos, accesibilidad web y diseño de sistemas pequeños.', levels: 4 },
  { title: 'Una pregunta sobre paginación', content: '¿Qué detalles consideran al crear cursores estables cuando varias publicaciones comparten fecha?', levels: 3 },
] as const;

const topics = [
  ['Arquitectura web', 'Separar responsabilidades pequeñas facilita entender y evolucionar una aplicación.'],
  ['Experiencia de usuario', 'Los estados claros de carga, error y contenido vacío ayudan a orientar a quien usa el producto.'],
  ['Bases de datos', 'Un esquema consistente y consultas medidas hacen más predecible el crecimiento del proyecto.'],
  ['TypeScript', 'Los tipos explícitos permiten comunicar mejor las formas de datos entre módulos.'],
  ['Accesibilidad', 'Etiquetas, contraste y controles navegables con teclado mejoran la experiencia para más personas.'],
  ['Pruebas de software', 'Las pruebas enfocadas en reglas del dominio protegen los comportamientos importantes.'],
  ['Diseño de interfaces', 'Una jerarquía visual sencilla ayuda a encontrar acciones y contenido con menos esfuerzo.'],
  ['Trabajo en equipo', 'Commits pequeños y descriptivos hacen más fácil revisar el avance compartido.'],
  ['Rendimiento', 'Medir antes de optimizar permite concentrar el trabajo en los cuellos de botella reales.'],
  ['Documentación', 'Registrar decisiones y ejemplos reduce dudas cuando otra persona retoma el código.'],
] as const;

const users = [
  ...namedUsers,
  ...Array.from({ length: 43 }, (_, index) => {
    const number = String(index + 8).padStart(2, '0');
    return [`comunidad${number}`, `comunidad${number}@example.test`] as const;
  }),
];

const posts = [
  ...namedPosts,
  ...Array.from({ length: 190 }, (_, index) => {
    const [topic, content] = topics[index % topics.length]!;
    const number = String(index + 11).padStart(3, '0');
    return { title: `${topic}: idea de la comunidad ${number}`, content: `${content} ¿Qué experiencias han tenido ustedes con este tema?`, levels: 3 + (index % 3) };
  }),
];

export async function seedDatabase(db: DatabaseSync): Promise<{ users: number; posts: number; createdPosts: number; createdComments: number }> {
  await migrate(db);
  return writeTransaction(db, () => {
    const userIds = users.map(([username, email]) => {
      const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username) as { id: number } | undefined;
      if (existing) return existing.id;
      const inserted = db.prepare('INSERT INTO users (username, email, password_hash) VALUES (?, ?, ?)')
        .run(username, email, 'seed-only-placeholder');
      return Number(inserted.lastInsertRowid);
    });
    const userIdAt = (index: number): number => {
      const id = userIds[index % userIds.length];
      if (id === undefined) throw new Error('Seed user is missing');
      return id;
    };

    let createdPosts = 0;
    let createdComments = 0;
    for (const [postIndex, fixture] of posts.entries()) {
      let post = db.prepare('SELECT id FROM posts WHERE title = ?').get(fixture.title) as { id: number } | undefined;
      if (!post) {
        const inserted = db.prepare('INSERT INTO posts (author_id, title, content) VALUES (?, ?, ?)')
          .run(userIdAt(postIndex), fixture.title, fixture.content);
        post = { id: Number(inserted.lastInsertRowid) };
        createdPosts++;
      }

      let parentId: number | null = null;
      for (let depth = 1; depth <= fixture.levels; depth++) {
        const commentContent = `Respuesta ${depth} de la conversación ${postIndex + 1}.`;
        const existing = parentId === null
          ? db.prepare('SELECT id FROM comments WHERE post_id = ? AND parent_id IS NULL AND content = ?').get(post.id, commentContent)
          : db.prepare('SELECT id FROM comments WHERE post_id = ? AND parent_id = ? AND content = ?').get(post.id, parentId, commentContent);
        const saved = existing as { id: number } | undefined;
        if (saved) {
          parentId = saved.id;
          continue;
        }
        const insertedId: number | bigint = db.prepare(`
          INSERT INTO comments (post_id, author_id, parent_id, content) VALUES (?, ?, ?, ?)
        `).run(post.id, userIdAt(postIndex + depth), parentId, commentContent).lastInsertRowid;
        parentId = Number(insertedId);
        createdComments++;
      }
    }
    return { users: users.length, posts: posts.length, createdPosts, createdComments };
  });
}
