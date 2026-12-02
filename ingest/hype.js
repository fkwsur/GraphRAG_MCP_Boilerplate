import { parse } from "csv-parse/sync";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { driver, GENRES } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

const rows = parse(readFileSync("data/movies.csv"), { columns: true });

const movies = rows
  .filter((r) => r.overview && r.director)
  .sort((a, b) => b.vote_count - a.vote_count)
  .slice(0, 300)
  .map((r) => ({
    id: Number(r.id),
    title: r.title,
    overview: r.overview,
    director: r.director,
    genres: GENRES.filter((g) => r.genres.includes(g)),
  }));

const CACHE = "data/questions.json";
const cache = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, "utf8")) : {};
for (const [i, m] of movies.entries()) {
  if (!cache[m.id]) {
    const out = await generate(
      `Movie:${m.title}
Overview:${m.overview}
Return JSON {"questions": [...]} with 3 short Korean requests someone might type when looking for a movie like this.
Describe the mood, situation or theme. Never mention the title or characters.`,
      true,
    );
    cache[m.id] = out.questions;
    writeFileSync(CACHE, JSON.stringify(cache));
    console.log(`질문 생성${i + 1}/${movies.length}${m.title}`);
  }
  m.questions = cache[m.id];
}

for (let i = 0; i < movies.length; i += 50) {
  const batch = movies.slice(i, i + 50);
  const vectors = await embed(batch.map((m) => m.overview));
  batch.forEach((m, j) => (m.embedding = vectors[j]));
  for (const m of batch) {
    const qVectors = await embed(m.questions);
    m.questions = m.questions.map((text, j) => ({ text, embedding: qVectors[j] }));
  }
  console.log(`임베딩${i + batch.length}/${movies.length}`);
}

await driver.executeQuery("MATCH (n) WHERE n:Movie OR n:Person OR n:Genre OR n:Question DETACH DELETE n");

for (const [name, label] of [["movie_overview", "Movie"], ["question_embedding", "Question"]]) {
  await driver.executeQuery(`
    CREATE VECTOR INDEX ${name} IF NOT EXISTS
    FOR (n:${label}) ON n.embedding
    OPTIONS {indexConfig: {\`vector.dimensions\`: 768,\`vector.similarity_function\`: 'cosine'}}
  `);
}

await driver.executeQuery(
  `UNWIND $movies AS row
   MERGE (m:Movie {id: row.id})
   SET m.title = row.title, m.overview = row.overview, m.embedding = row.embedding
   MERGE (p:Person {name: row.director})
   MERGE (p)-[:DIRECTED]->(m)
   FOREACH (g IN row.genres | MERGE (x:Genre {name: g}) MERGE (m)-[:HAS_GENRE]->(x))
   WITH m, row
   UNWIND row.questions AS q
   CREATE (:Question {text: q.text, embedding: q.embedding})-[:ABOUT]->(m)`,
  { movies },
);

console.log("완료!");
await driver.close();
