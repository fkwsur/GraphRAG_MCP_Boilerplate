import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { driver } from "./lib/db.js";
import { recommendHype } from "./services/recommend-hype.js";

const server = new McpServer(
  {
    name: "movie-rag",
    version: "1.0.0",
  },
  {
    instructions:
      "검색 결과에서 요청에 맞는 영화 3편을 골라 줄거리를 근거로 한국어로 소개한다. 목록 순서는 참고만 하고, 요청 조건에 맞지 않는 영화는 빼며, 목록에 없는 영화는 지어내지 않는다. 같은 감독 작품은 내용이 비슷해서가 아니라 같은 감독이라 함께 나온 것이므로 '이 감독의 다른 영화'로, 비슷한 영화는 주제 키워드가 겹쳐서 함께 나온 영화로 소개한다. 검색 점수나 시스템 개선에 대한 의견은 덧붙이지 않는다.",
  },
);

server.registerTool(
  "recommend_movies",
  {
    title: "영화 추천",
    description:
      "사용자가 원하는 분위기, 상황, 주제를 자연어로 받아 Neo4j 영화 그래프에서 영화 후보를 찾고, 같은 감독의 다른 작품과 주제가 비슷한 영화를 함께 돌려준다. 이 결과에서 3편을 골라 추천한다.",
    inputSchema: {
      query: z.string().describe("예: 머리 쓰면서 봐야 하는 반전 있는 영화"),
    },
  },
  async (req) => {
    const answer = await recommendHype(req.query);
    return {
      content: [
        {
          type: "text",
          text: answer,
        },
      ],
    };
  },
);

await server.connect(new StdioServerTransport());

process.on("SIGINT", async () => {
  await driver.close();
  process.exit(0);
});
