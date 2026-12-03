import { JsonOutputParser } from "@langchain/core/output_parsers";
import { PromptTemplate } from "@langchain/core/prompts";
import { Neo4jVectorStore } from "@langchain/neo4j";
import { ChatOllama, OllamaEmbeddings } from "@langchain/ollama";
import { GENRES } from "../lib/db.js";
import "../lib/env.js";

const llm = new ChatOllama({
  baseUrl: process.env.OLLAMA_URL,
  model: "gemma2",
  format: "json",
});

const embeddings = new OllamaEmbeddings({
  baseUrl: process.env.OLLAMA_URL,
  model: "embeddinggemma",
});

const prompt = PromptTemplate.fromTemplate(`Turn this movie request into JSON.
Request:{query}
- "genres": 0-3 genres chosen ONLY from{genres}
- "question": the request rewritten as one clear, short Korean sentence`);

const rewrite = prompt.pipe(llm).pipe(new JsonOutputParser());

export const recommendLangchain = async (query) => {
  const spec = await rewrite.invoke({
    query: query,
    genres: JSON.stringify(GENRES),
  });

  const store = await Neo4jVectorStore.fromExistingIndex(embeddings, {
    url: process.env.NEO4J_URI,
    username: process.env.NEO4J_USER,
    password: process.env.NEO4J_PASSWORD,
    indexName: "question_embedding",
    nodeLabel: "Question",
    textNodeProperty: "text",
    embeddingNodeProperty: "embedding",
    retrievalQuery: `MATCH (node)-[:ABOUT]->(m:Movie)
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
     RETURN m.overview AS text, score, { title: m.title, director: d.name, others: others, similar: similar } AS metadata
     ORDER BY score DESC`,
  });

  try {
    const vector = await embeddings.embedQuery(
      `task: sentence similarity | query: ${spec.question}`,
    );
    const results = await store.similaritySearchVectorWithScore(
      vector,
      60,
      spec.question,
      {
        genres: spec.genres,
      },
    );

    return results
      .map(([doc, score]) => {
        const movie = doc.metadata;
        return `-${movie.title} (${score.toFixed(3)})
  감독: ${movie.director}
  이 감독의 다른 영화: ${movie.others.join(", ") || "없음"}
  비슷한 영화: ${movie.similar.join(", ") || "없음"}
  줄거리: ${doc.pageContent}`;
      })
      .join("\n\n");
  } finally {
    await store.close();
  }
};
