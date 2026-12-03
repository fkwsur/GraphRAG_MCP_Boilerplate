## Description

This boilerplate shows how to build a GraphRAG MCP server on Neo4j 5.22, using movie recommendation as the example. Movies, directors and genres are stored as a graph, and their embeddings from embeddinggemma live in the same database, so vector search and graph traversal run in a single query without a separate vector store. When a user asks for a movie in Korean, Gemma2 cleans up the request with query rewriting, vector search finds the closest matches, and the graph connects them to other films by the same director and to films that share the same topics. This gives the answer context that vector search alone cannot provide. Both HyDE and HyPE are included for the search step, so the two can be tested side by side.

## Graph

```
(:Person)-[:DIRECTED]->(:Movie)-[:HAS_GENRE]->(:Genre)
(:Question)-[:ABOUT]->(:Movie)
(:Movie)-[:HAS_KEYWORD]->(:Keyword)
```

Genres are separate nodes, so movies that share a genre are linked through the same node.

Keywords work the same way. Gemma2 picks 3-5 topic keywords for each movie, and movies that share two or more keywords are listed as similar movies. Keywords used by more than 20 movies, such as action or crime, are skipped because they work like genres. Chappie, for example, is linked to I, Robot through "robot" and "artificial intelligence", while the same director's District 9 is not.

## Search

 - HyDE : writes a fake plot for the request and compares it with movie plots
 - HyPE : compares the request with questions generated for each movie in advance (used by the MCP server)

HyDE matches plot against plot. HyPE matches question against question.

HyPE adds EmbeddingGemma's `task: sentence similarity | query:` prefix to both the request and the stored questions. In testing, this put more of the right movies in the top five. HyDE showed no difference with the matching `title: none | text:` prefix, so it is left without one.

With 300 movies, HyPE put the right movies higher for requests about a subject or setting, such as a magic school or a prison escape. HyDE did better when the request reads like a plot, such as being stranded alone in space, but it needs one more Gemma2 call per request. The better choice depends on the data and on what users tend to ask, so test both before extending this.

## Structure

```
app.js                      MCP server
chat.js                     function calling chat in the terminal
lib/                        Neo4j driver, Ollama client, .env loader
services/
  recommend-hype.js
  recommend-hyde.js
  find-by-director.js
  find-similar.js
ingest/
  hype.js                   builds the graph with plot and question indexes and keywords (HyPE)
  hyde.js                   builds the graph with the plot index and keywords (HyDE)
data/
  movies.csv
  questions.json            cached HyPE questions
  keywords.json             cached keywords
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

The MCP server has three tools.

 - recommend_movies : searches by mood, setting or theme and returns the matched movies with their directors' other works, similar movies and plots
 - find_by_director : returns the movies made by a director
 - find_similar : returns movies that share keywords with a given movie, most shared first

recommend_movies takes requests about mood or story, so Gemma2 rewrites them before the vector search. find_by_director and find_similar only need a director's name or a movie title, so they skip that step.

The client model such as Claude decides which tool to call from the request, and can call more than one when needed. Asked for movies like Inside Out, for example, it looks for movies that share its keywords and also searches by its theme. It then writes the answer from the results.

recommend_movies uses HyPE by default. To use HyDE, import `recommendHyde` from `services/recommend-hyde.js` in `app.js` and call it instead of `recommendHype`.

Running `ingest/hyde.js` removes the question nodes' links, so run `ingest/hype.js` again before using the MCP server.

## Function Calling

```bash
ollama pull qwen2.5
node chat.js
```

The same search also works without MCP. `chat.js` registers `recommendHype` as a tool for qwen2.5 and runs it in the same process when the model calls it. Gemma2 is not used here because Ollama does not support tool calling for it. Press Enter on an empty line to quit.

## Example

Recommending by mood (recommend_movies)

![Recommend](./data/mcp_recommend.png)

Other works by the same director in the results (recommend_movies)

![Director works](./data/mcp_director_works.png)

Other movies by a director (find_by_director)

![Director](./data/mcp_director.png)

Movies like Inside Out (find_similar and recommend_movies)

![Similar](./data/mcp_similar.png)

Function calling with qwen2.5

![Function calling](./data/function_calling.png)

## Note

 - The dataset ends in 2017.
 - Other works by the same director are listed because they share the director, not because their stories are similar.
 - The earlier version, without keywords and with Gemma2 writing the answer, is on the `basic` branch.
