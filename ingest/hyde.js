import { parse } from "csv-parse/sync";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { GENRES, driver } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

const KEYWORDS = "data/keywords.json";

const loadMovies = () => {
  const rows = parse(readFileSync("data/movies.csv"), { columns: true });
  return rows
    .filter((row) => row.overview && row.director)
    .sort((a, b) => b.vote_count - a.vote_count)
    .slice(0, 300)
    .map((row) => ({
      id: Number(row.id),
      title: row.title,
      overview: row.overview,
      director: row.director,
      tags: row.keywords,
      genres: GENRES.filter((genre) => row.genres.includes(genre)),
    }));
};

const createKeywords = async (movies) => {
  const cache = existsSync(KEYWORDS) ? JSON.parse(readFileSync(KEYWORDS, "utf8")) : {};

  for (let i = 0; i < movies.length; i++) {
    const movie = movies[i];
    if (!cache[movie.id]) {
      const out = await generate(
        `Movie:${movie.title}
Overview:${movie.overview}
Tags:${movie.tags}
Return JSON {"keywords": [...]} with 3-5 English keywords for the main subjects of this movie.
Use common lowercase words or short phrases such as "robot", "artificial intelligence", "time travel", "revenge".`,
        true,
      );
      if (!Array.isArray(out.keywords) || !out.keywords.length) {
        throw new Error(`키워드 생성 실패: ${movie.title}`);
      }
      cache[movie.id] = out.keywords.map((keyword) => keyword.toLowerCase());
      writeFileSync(KEYWORDS, JSON.stringify(cache));
      console.log(`키워드 생성 ${i + 1}/${movies.length} ${movie.title}`);
    }
    movie.keywords = cache[movie.id];
  }
};

const embedMovies = async (movies) => {
  for (let i = 0; i < movies.length; i += 50) {
    const batch = movies.slice(i, i + 50);

    const vectors = await embed(batch.map((movie) => movie.overview));

    for (let j = 0; j < batch.length; j++) {
      batch[j].embedding = vectors[j];
    }
    console.log(`임베딩 ${i + batch.length}/${movies.length}`);
  }
};

const saveGraph = async (movies) => {
  await driver.executeQuery(
    "MATCH (n) WHERE n:Movie OR n:Person OR n:Genre OR n:Keyword DETACH DELETE n",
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
     FOREACH (g IN row.genres | MERGE (x:Genre {name: g}) MERGE (m)-[:HAS_GENRE]->(x))
     FOREACH (k IN row.keywords | MERGE (x:Keyword {name: k}) MERGE (m)-[:HAS_KEYWORD]->(x))`,
    {
      movies: movies,
    },
  );
};

const main = async () => {
  const movies = loadMovies();
  await createKeywords(movies);
  await embedMovies(movies);

  try {
    await saveGraph(movies);
    console.log("완료");
  } finally {
    await driver.close();
  }
};

main();
