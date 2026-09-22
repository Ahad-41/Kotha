import { tool } from '@langchain/core/tools';
import { z } from 'zod';

export interface SearchResult {
  title: string;
  snippet: string;
  link: string;
}

/**
 * Searches the web using DuckDuckGo HTML / Instant Answers.
 * Does not require any external paid API keys.
 */
export async function searchDuckDuckGo(
  query: string,
  maxResults = 4,
): Promise<SearchResult[]> {
  try {
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
    const response = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
    });

    if (!response.ok) {
      return [];
    }

    const html = await response.text();
    const results: SearchResult[] = [];

    // Parse DuckDuckGo HTML results with regex
    const resultBlocks = html.split('<div class="result results_links');

    for (
      let i = 1;
      i < resultBlocks.length && results.length < maxResults;
      i++
    ) {
      const block = resultBlocks[i];

      // Extract title & link
      const linkMatch = block.match(
        /<a class="result__url"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
      );
      const titleMatch =
        block.match(
          /<a class="result__snippet[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
        ) ||
        block.match(
          /<a class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i,
        );

      // Extract snippet
      const snippetMatch = block.match(
        /<a class="result__snippet[^>]*>([\s\S]*?)<\/a>/i,
      );

      if (titleMatch) {
        const cleanTitle = (titleMatch[2] || '').replace(/<[^>]+>/g, '').trim();
        const rawUrl = titleMatch[1] || linkMatch?.[1] || '';
        // Extract real destination from DDG uddg parameter if present
        const realUrlMatch = rawUrl.match(/uddg=([^&]+)/);
        const link = realUrlMatch
          ? decodeURIComponent(realUrlMatch[1])
          : rawUrl;
        const snippet = (snippetMatch?.[1] || '')
          .replace(/<[^>]+>/g, '')
          .trim();

        if (cleanTitle && snippet) {
          results.push({
            title: cleanTitle,
            snippet,
            link,
          });
        }
      }
    }

    // Fallback: If HTML parser found 0, check DuckDuckGo Instant Answer API
    if (results.length === 0) {
      const jsonRes = await fetch(
        `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1`,
      );
      if (jsonRes.ok) {
        const data = (await jsonRes.json()) as {
          Abstract?: string;
          AbstractURL?: string;
          Heading?: string;
          RelatedTopics?: Array<{ Text?: string; FirstURL?: string }>;
        };
        if (data.Abstract) {
          results.push({
            title: data.Heading || query,
            snippet: data.Abstract,
            link: data.AbstractURL || '',
          });
        }
        if (data.RelatedTopics && data.RelatedTopics.length > 0) {
          for (const topic of data.RelatedTopics.slice(
            0,
            maxResults - results.length,
          )) {
            if (topic.Text && topic.FirstURL) {
              results.push({
                title: topic.Text.slice(0, 60),
                snippet: topic.Text,
                link: topic.FirstURL,
              });
            }
          }
        }
      }
    }

    return results;
  } catch {
    return [];
  }
}

export const createWebSearchTool = () =>
  tool(
    async ({ query }: { query: string }) => {
      const results = await searchDuckDuckGo(query, 4);
      if (results.length === 0) {
        return `No live web results found for "${query}".`;
      }

      const formatted = results
        .map(
          (r, idx) =>
            `[${idx + 1}] ${r.title}\n${r.snippet}\nSource: ${r.link}`,
        )
        .join('\n\n');

      return `Search results for "${query}":\n\n${formatted}`;
    },
    {
      name: 'web_search',
      description:
        'Searches the live web for up-to-date information, news, documentation, facts, or technical answers.',
      schema: z.object({
        query: z.string().describe('The web search query'),
      }),
    },
  );
