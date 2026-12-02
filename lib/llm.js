import "./env.js";

const OLLAMA = process.env.OLLAMA_URL;

export async function generate(prompt, json = false) {
  const res = await fetch(`${OLLAMA}/api/generate`, {
    method: "POST",
    body: JSON.stringify({ model: "gemma2", prompt, stream: false, format: json ? "json" : undefined }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  const { response } = await res.json();
  return json ? JSON.parse(response) : response;
}

export async function embed(texts) {
  const res = await fetch(`${OLLAMA}/api/embed`, {
    method: "POST",
    body: JSON.stringify({ model: "embeddinggemma", input: texts }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  const { embeddings } = await res.json();
  return embeddings;
}
