import { parse } from "csv-parse/sync";
import { readFileSync } from "node:fs";
import { GENRES, driver } from "../lib/db.js";
import { embed } from "../lib/llm.js";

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

for (let i = 0; i < movies.length; i += 50) {
  const batch = movies.slice(i, i + 50);
  const vectors = await embed(batch.map((m) => m.overview));
  batch.forEach((m, j) => (m.embedding = vectors[j]));
  console.log(`임베딩 ${i + batch.length}/${movies.length}`);
}

await driver.executeQuery(
  "MATCH (n) WHERE n:Movie OR n:Person OR n:Genre DETACH DELETE n",
);

await driver.executeQuery(`
  CREATE VECTOR INDEX movie_overview IF NOT EXISTS
  FOR (m:Movie) ON m.embedding
  OPTIONS {indexConfig: {\`vector.dimensions\`: 768, \`vector.similarity_function\`: 'cosine'}}
`);

await driver.executeQuery(
  `UNWIND $movies AS row
   MERGE (m:Movie {id: row.id})  
   SET m.title = row.title, m.overview = row.overview, m.embedding = row.embedding
   MERGE (p:Person {name: row.director}) 
   MERGE (p)-[:DIRECTED]->(m) 
   FOREACH (g IN row.genres | MERGE (x:Genre {name: g}) MERGE (m)-[:HAS_GENRE]->(x))`,
  { movies },
);

await driver.executeQuery(
  `UNWIND $movies AS row
   MERGE (m:Movie {id: row.id})
   SET m.title = row.title, m.overview = row.overview, m.embedding = row.embedding
   MERGE (p:Person {name: row.director})
   MERGE (p)-[:DIRECTED]->(m)
   FOREACH (g IN row.genres | MERGE (x:Genre {name: g}) MERGE (m)-[:HAS_GENRE]->(x))`,
  { movies },
);

console.log("완료!");
await driver.close();
