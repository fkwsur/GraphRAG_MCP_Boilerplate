import readline from "node:readline/promises";
import { driver } from "./lib/db.js";
import "./lib/env.js";
import { recommendHype } from "./services/recommend-hype.js";

const OLLAMA = process.env.OLLAMA_URL;
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

const tools = [
  {
    type: "function",
    function: {
      name: "recommend_movies",
      description:
        "사용자가 원하는 분위기, 상황, 주제를 자연어로 받아 Neo4j 영화 그래프에서 영화 후보를 찾고, 같은 감독의 다른 작품과 주제가 비슷한 영화를 함께 돌려준다.",
      parameters: {
        type: "object",
        properties: {
          query: { type: "string", description: "예: 머리 쓰면서 봐야 하는 반전 있는 영화" },
        },
        required: ["query"],
      },
    },
  },
];

let messages = [
  {
    role: "system",
    content: `
      영화를 추천해 달라는 요청이면 recommend_movies를 호출한다.
      검색 결과에서 요청에 맞는 영화 3편을 골라 줄거리를 근거로 한국어로 소개하고, 목록에 없는 영화는 지어내지 않는다.
      같은 감독 작품은 '이 감독의 다른 영화'로, 비슷한 영화는 주제 키워드가 겹쳐서 함께 나온 영화로 소개한다.
      `,
  },
];

const question = async () => {
  let answer = await rl.question("질문을 입력하세요 : ");
  if (!answer.trim()) return rl.close();
  messages.push({
    role: "user",
    content: `${answer}`,
  });
  ask(messages);
};

// 응답에 tool_calls가 있으면 답변이 아니라 도구 요청
// 앱이 검색 후 결과를 role: "tool" 메시지로 붙여 모델에게 다시 보냄 이 메시지는 모델에게 보여주는 용도라 화면에 출력되지 않음
// tool_calls 없이 content가 오면 사용자에게 하는 최종 답변이라, 출력하고 다음 질문을 받는다.
const ask = async (data) => {
  const res = await fetch(`${OLLAMA}/api/chat`, {
    method: "POST",
    body: JSON.stringify({ model: "qwen2.5", messages: data, tools, stream: false, options: { temperature: 0 } }),
  });
  if (!res.ok) {
    throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  }
  const { message } = await res.json();
  messages.push(message);

  if (message.tool_calls) {
    for (let i = 0; i < message.tool_calls.length; i++) {
      let query = message.tool_calls[i].function.arguments.query;
      console.log(`[recommend_movies] ${query}`);
      let result = await recommendHype(query).catch((e) => `검색 실패: ${e.message}`);
      messages.push({
        role: "tool",
        tool_name: message.tool_calls[i].function.name,
        content: result,
      });
    }
    return ask(messages);
  }

  console.log(`\n${message.content}\n`);
  return question();
};

rl.on("close", async () => {
  await driver.close();
  process.exit(0);
});

question();
