import "./env.js";

const OLLAMA = process.env.OLLAMA_URL;

export const generate = async (prompt, json = false) => {
  const res = await fetch(`${OLLAMA}/api/generate`, {
    method: "POST",
    body: JSON.stringify({
      model: "gemma2",
      prompt: prompt,
      stream: false,
      format: json ? "json" : undefined,
    }),
  });
  if (!res.ok) {
    throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  if (json) {
    return JSON.parse(data.response);
  }
  return data.response;
};

export const embed = async (texts) => {
  const res = await fetch(`${OLLAMA}/api/embed`, {
    method: "POST",
    body: JSON.stringify({
      model: "embeddinggemma",
      input: texts,
    }),
  });
  if (!res.ok) {
    throw new Error(`Ollama ${res.status}: ${await res.text()}`);
  }
  const data = await res.json();
  return data.embeddings;
};
