import { driver, GENRES } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

export async function recommendHyde(query) {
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

  const [vector] = await embed([fakePlot]);

  const { records } = await driver.executeQuery(
    `CALL db.index.vector.queryNodes('movie_overview', 20, $vector) YIELD node AS m, score
     MATCH (m)-[:HAS_GENRE]->(g:Genre)
     WITH m, score, collect(g.name) AS genres
     WITH m, score + 0.03 * size([x IN genres WHERE x IN $genres]) AS score
     ORDER BY score DESC LIMIT 5
     MATCH (d:Person)-[:DIRECTED]->(m)
     OPTIONAL MATCH (d)-[:DIRECTED]->(other:Movie) WHERE other <> m
     RETURN m.title AS title, m.overview AS overview, score, d.name AS director, collect(other.title) AS others
     ORDER BY score DESC`,
    { vector, genres: spec.genres },
  );
  const movies = records.map((r) => r.toObject());

  const context = movies
    .map((m) => `-${m.title} (감독${m.director}, 같은 감독 작품:${m.others.join(", ") || "없음"}):${m.overview}`)
    .join("\n");
  const answer = await generate(`아래 영화 목록만 근거로 사용자 요청에 맞는 영화 3편을 한국어로 추천하고 이유를 한 줄씩 써줘.
같은 감독 작품이 있으면 "함께 보면 좋은 영화"로 언급해줘. 목록에 없는 영화는 지어내지 마.

1. 제목
   - 추천 이유 : (한 줄)
   - 감독 이름
   - 감독의 함께 보면 좋은 영화: (같은 감독 작품 중 위에서 추천하지 않은 것 1~2편, 없으면 "없음")

[요청]${query}
[영화 목록]
${context}`);

  return answer;
}