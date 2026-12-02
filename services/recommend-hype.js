import { driver, GENRES } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

export const recommendHype = async (query) => {
  const spec = await generate(
    `Turn this movie request into JSON.
Request:${query}
- "genres": 0-3 genres chosen ONLY from${JSON.stringify(GENRES)}
- "question": the request rewritten as one clear, short Korean sentence`,
    true,
  );

  const vectors = await embed([`task: sentence similarity | query: ${spec.question}`]);
  const vector = vectors[0];

  const result = await driver.executeQuery(
    `CALL db.index.vector.queryNodes('question_embedding', 60, $vector) YIELD node AS q, score
     MATCH (q)-[:ABOUT]->(m:Movie)
     WITH m, max(score) AS score
     MATCH (m)-[:HAS_GENRE]->(g:Genre)
     WITH m, score, collect(g.name) AS genres
     WITH m, score + 0.03 * size([x IN genres WHERE x IN $genres]) AS score
     ORDER BY score DESC LIMIT 15
     MATCH (d:Person)-[:DIRECTED]->(m)
     OPTIONAL MATCH (d)-[:DIRECTED]->(other:Movie) WHERE other <> m
     WITH m, score, d, collect(other.title) AS others
     OPTIONAL MATCH (m)-[:HAS_KEYWORD]->(k:Keyword)<-[:HAS_KEYWORD]-(sim:Movie)
     WHERE COUNT { (k)<-[:HAS_KEYWORD]-() } <= 20
     WITH m, score, d, others, sim, count(k) AS shared
     ORDER BY shared DESC
     WITH m, score, d, others, collect(CASE WHEN shared >= 2 THEN sim.title END)[0..2] AS similar
     RETURN m.title AS title, m.overview AS overview, score, d.name AS director, others, similar
     ORDER BY score DESC`,
    {
      vector: vector,
      genres: spec.genres,
    },
  );

  return result.records
    .map((record) => {
      const movie = record.toObject();
      return `-${movie.title} (${movie.score.toFixed(3)})
  감독: ${movie.director}
  이 감독의 다른 영화: ${movie.others.join(", ") || "없음"}
  비슷한 영화: ${movie.similar.join(", ") || "없음"}
  줄거리: ${movie.overview}`;
    })
    .join("\n\n");
};
