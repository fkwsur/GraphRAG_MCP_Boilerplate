import { driver } from "../lib/db.js";

export const findByDirector = async (name) => {
  const result = await driver.executeQuery(
    `MATCH (d:Person)-[:DIRECTED]->(m:Movie)
     WHERE toLower(d.name) CONTAINS toLower($name)
     MATCH (m)-[:HAS_GENRE]->(g:Genre)
     WITH d, m, collect(g.name) AS genres
     RETURN d.name AS director, m.title AS title, m.overview AS overview, genres
     ORDER BY director, title`,
    {
      name: name,
    },
  );

  if (!result.records.length) {
    return `${name} 감독의 영화가 없습니다.`;
  }

  return result.records
    .map((record) => {
      const movie = record.toObject();
      return `-${movie.title}
  감독: ${movie.director}
  장르: ${movie.genres.join(", ")}
  줄거리: ${movie.overview}`;
    })
    .join("\n\n");
};
