import { driver, GENRES } from "../lib/db.js";
import { embed, generate } from "../lib/llm.js";

export async function recommendHype(query) {
  const spec = await generate(
    `Turn this movie request into JSON.
Request:${query}
- "genres": 0-3 genres chosen ONLY from${JSON.stringify(GENRES)}
- "question": the request rewritten as one clear, short Korean sentence`,
    true,
  );

  const [vector] = await embed([spec.question]);

  const { records } = await driver.executeQuery(
    `CALL db.index.vector.queryNodes('question_embedding', 60, $vector) YIELD node AS q, score
     MATCH (q)-[:ABOUT]->(m:Movie)
     WITH m, max(score) AS score
     MATCH (m)-[:HAS_GENRE]->(g:Genre)
     WITH m, score, collect(g.name) AS genres
     WITH m, score + 0.03 * size([x IN genres WHERE x IN $genres]) AS score
     ORDER BY score DESC LIMIT 15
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
목록 순서는 참고만 하고, 줄거리를 읽고 요청 조건에 맞지 않는 영화는 빼줘.
영화 제목은 목록에 있는 영어 제목 그대로 써줘. 목록에 없는 영화는 지어내지 마.

1. 제목
   - 추천 이유: (한 줄)
   - 감독:
   - 함께 보면 좋은 영화: (같은 감독 작품 1~2편, 없으면 "없음")

[요청]${query}
[영화 목록]
${context}`);

  const results = movies
    .map((m) => `-${m.title} (${m.score.toFixed(3)}) 감독:${m.director} →${m.others.join(", ")}`)
    .join("\n");

  return `[검색 결과]\n${results}\n\n[답변]\n${answer}`;
}