import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { driver } from "./lib/db.js";
import { recommendHype } from "./services/recommend-hype.js";

const server = new McpServer(
  { name: "movie-rag", version: "1.0.0" },
  {
    instructions:
      "추천 결과를 사용자에게 영화 소개로만 전달하고, 검색 점수나 시스템 개선에 대한 의견은 덧붙이지 않는다. 같은 감독 작품은 내용이 비슷해서가 아니라 같은 감독이라 함께 나온 것이므로, '이 감독의 다른 영화'로 소개한다.",
  },
);

server.registerTool(
  "recommend_movies",
  {
    title: "영화 추천",
    description:
      "사용자가 원하는 분위기, 상황, 주제를 자연어로 받아 Neo4j 영화 그래프에서 비슷한 영화 3편과 같은 감독의 다른 작품을 추천한다.",
    inputSchema: {
      query: z.string().describe("예: 머리 쓰면서 봐야 하는 반전 있는 영화"),
    },
  },
  async ({ query }) => {
    const answer = await recommendHype(query);
    return { content: [{ type: "text", text: answer }] };
  },
);

await server.connect(new StdioServerTransport());


process.on("SIGINT", async () => {
  await driver.close();
  process.exit(0);
});