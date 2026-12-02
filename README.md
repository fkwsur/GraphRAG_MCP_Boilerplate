## Description

This boilerplate shows how to build a GraphRAG MCP server on Neo4j 5.22, using movie recommendation as the example. Movies, directors and genres are stored as a graph, and their embeddings from embeddinggemma live in the same database, so vector search and graph traversal run in a single query without a separate vector store. When a user asks for a movie in Korean, Gemma2 cleans up the request with query rewriting, vector search finds the closest matches, and the graph connects them to other films by the same director. This gives the answer context that vector search alone cannot provide. Both HyDE and HyPE are included for the search step, so the two can be tested side by side.

## Graph

```
(:Person)-[:DIRECTED]->(:Movie)-[:HAS_GENRE]->(:Genre)
(:Question)-[:ABOUT]->(:Movie)
```

Genres are separate nodes, so movies that share a genre are linked through the same node.

## Search

 - HyDE : writes a fake plot for the request and compares it with movie plots
 - HyPE : compares the request with questions generated for each movie in advance (used by the MCP server)

HyDE matches plot against plot. HyPE matches question against question.

With 300 movies, HyPE put the right movies higher for requests about a subject or setting, such as a magic school or a prison escape. HyDE did better when the request reads like a plot, such as being stranded alone in space, but it needs one more Gemma2 call per request. The better choice depends on the data and on what users tend to ask, so test both before extending this.

## Structure

```
app.js                      MCP server
lib/                        Neo4j driver, Ollama client, .env loader
services/
  recommend-hype.js
  recommend-hyde.js
ingest/
  hype.js                   builds the graph with plot and question indexes (HyPE)
  hyde.js                   builds the graph with the plot index only (HyDE)
data/
  movies.csv
  questions.json            cached HyPE questions
```

## Run

```bash
ollama pull gemma2
ollama pull embeddinggemma
npm install
node ingest/hype.js
npm run inspect
```

Requires Neo4j 5.11+ and Ollama. Connection settings are in `.env`.

## MCP

```bash
claude mcp add movie-rag -- node /path/to/GraphRAG-MCP-Boilerplate/app.js
```

The MCP server uses HyPE by default. To use HyDE, import `recommendHyde` from `services/recommend-hyde.js` in `app.js` and call it instead of `recommendHype`.

Running `ingest/hyde.js` removes the question nodes' links, so run `ingest/hype.js` again before using the MCP server.

## Example

![Result](./테스트%20결과.png)

## Note

 - The dataset ends in 2017.
 - Other works by the same director are listed because they share the director, not because their stories are similar.
