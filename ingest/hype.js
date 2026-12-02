import { parse } from "csv-parse/sync";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { driver, GENRES } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

const QUESTIONS = "data/questions.json";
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

const createQuestions = async (movies) => {
  const cache = existsSync(QUESTIONS) ? JSON.parse(readFileSync(QUESTIONS, "utf8")) : {};

  for (let i = 0; i < movies.length; i++) {
    const movie = movies[i];
    if (!cache[movie.id]) {
      const out = await generate(
        `Movie:${movie.title}
Overview:${movie.overview}
Return JSON {"questions": [...]} with 3 short Korean requests someone might type when looking for a movie like this.
Describe the mood, situation or theme. Never mention the title or characters.`,
        true,
      );
      if (!Array.isArray(out.questions) || !out.questions.length) {
        throw new Error(`질문 생성 실패: ${movie.title}`);
      }
      cache[movie.id] = out.questions;
      writeFileSync(QUESTIONS, JSON.stringify(cache));
      console.log(`질문 생성 ${i + 1}/${movies.length} ${movie.title}`);
    }
    movie.questions = cache[movie.id];
  }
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
      const movie = batch[j];
      movie.embedding = vectors[j];

      const qVectors = await embed(movie.questions.map((question) => `task: sentence similarity | query: ${question}`));
      movie.questions = movie.questions.map((question, k) => ({
        text: question,
        embedding: qVectors[k],
      }));
    }
    console.log(`임베딩 ${i + batch.length}/${movies.length}`);
  }
};

const saveGraph = async (movies) => {
  await driver.executeQuery("MATCH (n) WHERE n:Movie OR n:Person OR n:Genre OR n:Question OR n:Keyword DETACH DELETE n");

  const indexes = [
    ["movie_overview", "Movie"],
    ["question_embedding", "Question"],
  ];
  for (let i = 0; i < indexes.length; i++) {
    const name = indexes[i][0];
    const label = indexes[i][1];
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
     FOREACH (k IN row.keywords | MERGE (x:Keyword {name: k}) MERGE (m)-[:HAS_KEYWORD]->(x))
     WITH m, row
     UNWIND row.questions AS q
     CREATE (:Question {text: q.text, embedding: q.embedding})-[:ABOUT]->(m)`,
    {
      movies: movies,
    },
  );
};

const main = async () => {
  const movies = loadMovies();
  await createQuestions(movies);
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
