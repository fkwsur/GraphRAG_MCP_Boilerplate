import { driver, GENRES } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

export const recommendHyde = async (query) => {
  const spec = await generate(
    `Turn this movie request into JSON.
  Request:${query}
- "genres": 0-3 genres chosen ONLY from${JSON.stringify(GENRES)}
- "search": one English sentence describing the movie the user wants`,
    true,
  );

  const fakePlot = await generate(
    `Write a 3-sentence plot overview of a movie like this:${spec.search}
Output only the overview.`,
  );

  const vectors = await embed([fakePlot]);
  const vector = vectors[0];

  const result = await driver.executeQuery(
    `CALL db.index.vector.queryNodes('movie_overview', 60, $vector) YIELD node AS m, score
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
