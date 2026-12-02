import "./env.js";

const OLLAMA = process.env.OLLAMA_URL;

export async function generate(prompt, json = false) {
  const res = await fetch(`${OLLAMA}/api/generate`, {
    method: "POST",
    body: JSON.stringify({ model: "gemma2", prompt, stream: false, format: json ? "json" : undefined }),
  });
  const { response } = await res.json();
  return json ? JSON.parse(response) : response;
}

export async function embed(texts) {
  const res = await fetch(`${OLLAMA}/api/embed`, {
    method: "POST",
    body: JSON.stringify({ model: "embeddinggemma", input: texts }),
  });
  const { embeddings } = await res.json();
  return embeddings;
}
