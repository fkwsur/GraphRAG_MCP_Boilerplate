import { driver } from "../lib/db.js";

export const findSimilar = async (title) => {
  const result = await driver.executeQuery(
    `MATCH (m:Movie)
     WHERE toLower(m.title) CONTAINS toLower($title)
     MATCH (m)-[:HAS_KEYWORD]->(k:Keyword)<-[:HAS_KEYWORD]-(sim:Movie)
     WHERE COUNT { (k)<-[:HAS_KEYWORD]-() } <= 20
     WITH m, sim, collect(k.name) AS keywords
     ORDER BY size(keywords) DESC, sim.title
     WITH m, collect({ title: sim.title, overview: sim.overview, keywords: keywords })[0..5] AS similar
     RETURN m.title AS title, similar
     ORDER BY title`,
    {
      title: title,
    },
  );

  if (!result.records.length) {
    return `${title}와 비슷한 영화가 없습니다.`;
  }

  return result.records
    .map((record) => {
      const movie = record.toObject();
      const similar = movie.similar
        .map((sim) => `-${sim.title}
  겹치는 키워드: ${sim.keywords.join(", ")}
  줄거리: ${sim.overview}`)
        .join("\n\n");
      return `${movie.title}와 비슷한 영화\n\n${similar}`;
    })
    .join("\n\n");
};
