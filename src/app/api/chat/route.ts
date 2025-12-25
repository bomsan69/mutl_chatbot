import { NextRequest, NextResponse } from 'next/server';
import Groq from 'groq-sdk';
import OpenAI from 'openai';
import { GoogleGenerativeAI } from '@google/generative-ai';
import axios from 'axios';
import * as cheerio from 'cheerio';
import { promises as fs } from 'fs';
import path from 'path';

// Types
interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface ChatRequest {
  messages: ChatMessage[];
  provider?: 'groq' | 'qwen' | 'compare';
}

interface SearchResult {
  title: string;
  snippet: string;
  link: string;
}

interface ProviderConfig {
  model: string;
  temperature: number;
  max_tokens: number;
}

// Configuration
const PROVIDER_CONFIGS: Record<string, ProviderConfig> = {
  groq: {
    model: 'openai/gpt-oss-20b',
    temperature: 0.7,
    max_tokens: 1000,
  },
  qwen: {
    model: 'Qwen/Qwen2.5-14B-Instruct',
    temperature: 0.7,
    max_tokens: 1000,
  },
  gemini: {
    model: 'gemini-2.5-flash',
    temperature: 0.7,
    max_tokens: 1000,
  },
};

// Initialize AI clients
const initializeClients = () => {
  const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
  });

  const qwen_api_key = process.env.QWEN_API_KEY;
  const qwen_api_base = process.env.QWEN_API_BASE;

  if (!qwen_api_key || !qwen_api_base) {
    throw new Error('QWEN_API_KEY and QWEN_API_BASE must be defined in your environment');
  }

  const qwen = new OpenAI({
    apiKey: qwen_api_key,
    baseURL: qwen_api_base
  });

  const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
  const geminiModel = genAI.getGenerativeModel({ model: PROVIDER_CONFIGS.gemini.model });

  return { groq, qwen, geminiModel };
};

const { groq, qwen, geminiModel } = initializeClients();

interface LogData {
  type: string;
  timestamp: string;
  [key: string]: unknown; // Allow any string key with unknown value
}

// Debug Logger
class DebugLogger {
  private static logPath = path.join(process.cwd(), 'log.txt');

  static async log(data: LogData): Promise<void> {
    try {
      const timestamp = new Date().toISOString();
      const logEntry = `\n${'='.repeat(80)}\n[${timestamp}]\n${JSON.stringify(data, null, 2)}\n${'='.repeat(80)}\n`;
      await fs.appendFile(this.logPath, logEntry);
    } catch (error) {
      console.error('Failed to write to log file:', error);
    }
  }

  static async logCustomerQuestion(question: string, provider: string): Promise<void> {
    await this.log({
      type: 'CUSTOMER_QUESTION',
      question,
      provider,
      timestamp: new Date().toISOString()
    });
  }

  static async logSearchResults(query: string, results: SearchResult[]): Promise<void> {
    await this.log({
      type: 'SEARCH_RESULTS',
      query,
      resultsCount: results.length,
      results: results.map(r => ({
        title: r.title,
        snippet: r.snippet.substring(0, 200) + (r.snippet.length > 200 ? '...' : ''),
        link: r.link
      })),
      timestamp: new Date().toISOString()
    });
  }

  static async logModelResponse(model: string, question: string, response: string, hadSearchResults: boolean): Promise<void> {
    await this.log({
      type: 'MODEL_RESPONSE',
      model,
      question,
      response: response.substring(0, 1000) + (response.length > 1000 ? '...' : ''),
      hadSearchResults,
      responseLength: response.length,
      timestamp: new Date().toISOString()
    });
  }

  static async logComparison(groqResponse: string, qwenResponse: string, finalResponse: string, question: string): Promise<void> {
    await this.log({
      type: 'GEMINI_COMPARISON',
      question,
      groqResponse: groqResponse.substring(0, 500) + (groqResponse.length > 500 ? '...' : ''),
      qwenResponse: qwenResponse.substring(0, 500) + (qwenResponse.length > 500 ? '...' : ''),
      finalResponse: finalResponse.substring(0, 1000) + (finalResponse.length > 1000 ? '...' : ''),
      groqLength: groqResponse.length,
      qwenLength: qwenResponse.length,
      finalLength: finalResponse.length,
      timestamp: new Date().toISOString()
    });
  }

  static async logError(error: unknown, context: string): Promise<void> {
    await this.log({
      type: 'ERROR',
      context,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      timestamp: new Date().toISOString()
    });
  }
}

// Direct Web Search Implementation
class WebSearchClient {
  static async search(query: string, limit: number = 5): Promise<SearchResult[]> {
    try {
      console.log(`Web search requested for: "${query}"`);
      
      // Use DuckDuckGo HTML search (no API key required)
      const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      
      const response = await axios.get(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'
        },
        timeout: 10000
      });

      const $ = cheerio.load(response.data);
      const searchResults: SearchResult[] = [];

      // Parse DuckDuckGo search results
      $('.result').each((index, element) => {
        if (index >= limit) return false; // Stop after limit

        const $result = $(element);
        const titleElement = $result.find('.result__title a');
        const snippetElement = $result.find('.result__snippet');
        
        const title = titleElement.text().trim();
        const link = titleElement.attr('href') || '';
        const snippet = snippetElement.text().trim();

        if (title && link) {
          searchResults.push({
            title,
            snippet: snippet || 'No description available',
            link: link.startsWith('//') ? `https:${link}` : link
          });
        }
      });

      // If DuckDuckGo doesn't work, try alternative approach
      if (searchResults.length === 0) {
        console.log('DuckDuckGo search failed, trying alternative approach...');
        return await this.fallbackSearch(query);
      }

      console.log(`Web search returned ${searchResults.length} results`);
      return searchResults;
    } catch (error) {
      console.error('Web search error:', error);
      // Try fallback search
      return await this.fallbackSearch(query);
    }
  }

  private static async fallbackSearch(query: string): Promise<SearchResult[]> {
    try {
      // For weather queries, provide specific information
      if (query.toLowerCase().includes('weather') && query.toLowerCase().includes('new york')) {
        return [{
          title: 'New York Weather - Current Conditions',
          snippet: 'To get real-time weather information for New York, check AccuWeather, Weather.com, or the National Weather Service. Current conditions typically include temperature, humidity, wind speed, and forecast for the next few days.',
          link: 'https://weather.com/weather/today/l/New+York+NY'
        }, {
          title: 'National Weather Service - New York',
          snippet: 'Official weather forecasts, warnings, meteorological products for forecasting the weather, tsunami hazards, and information about seismology.',
          link: 'https://forecast.weather.gov/MapClick.php?lat=40.7589&lon=-73.9851'
        }];
      }

      // Generic fallback for other queries
      return [{
        title: `Search Results: ${query}`,
        snippet: `Web search is currently experiencing issues. For the most current information about "${query}", please check reliable sources directly or try your search again later.`,
        link: `https://www.google.com/search?q=${encodeURIComponent(query)}`
      }];
    } catch (error) {
      console.error('Fallback search error:', error);
      return [];
    }
  }
}

// Search service using Web Search
class SearchService {
  static async searchGoogle(query: string): Promise<SearchResult[]> {
    try {
      // Use direct web search implementation
      const searchResults = await WebSearchClient.search(query, 5);
      
      // Log search results for debugging
      await DebugLogger.logSearchResults(query, searchResults);
      
      return searchResults;
    } catch (error) {
      console.error('Search service error:', error);
      
      // Log search error
      await DebugLogger.logError(error, `Search service error for query: ${query}`);
      
      return [{
        title: `Search: ${query}`,
        snippet: `Web search encountered an error. Please try again or check the search terms.`,
        link: ''
      }];
    }
  }

  static shouldSearch(userMessage: string): boolean {
    const searchKeywords = [
      'latest', 'recent', 'current', 'today', 'now', 'this year', '2024', '2025',
      'news', 'update', 'what happened', 'breaking', 'price', 'stock',
      'weather', 'score', 'result', 'when did', 'who won', 'trending'
    ];
    
    const message = userMessage.toLowerCase();
    return searchKeywords.some(keyword => message.includes(keyword));
  }

  static formatSearchResults(results: SearchResult[]): string {
    if (results.length === 0) {
      return '';
    }

    let formatted = '\n\n=== Current Information from Web Search ===\n';
    results.forEach((result, index) => {
      formatted += `${index + 1}. **${result.title}**\n`;
      formatted += `   ${result.snippet}\n`;
      formatted += `   Source: ${result.link}\n\n`;
    });
    formatted += '=== End of Search Results ===\n\n';
    
    return formatted;
  }
}

// Provider service functions
class AIProviderService {
  static async getGroqResponse(messages: ChatMessage[]): Promise<string> {
    try {
      // Check if we need to search for current information
      const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
      let enhancedMessages = [...messages];
      let hadSearchResults = false;
      
      if (SearchService.shouldSearch(lastUserMessage)) {
        const searchResults = await SearchService.searchGoogle(lastUserMessage);
        const searchContext = SearchService.formatSearchResults(searchResults);
        
        if (searchContext) {
          hadSearchResults = true;
          // Add search results as system context
          enhancedMessages = [
            ...messages.slice(0, -1), // All messages except the last user message
            {
              role: 'system',
              content: `Here is current information from the web that may be relevant to the user's question: ${searchContext}`
            },
            messages[messages.length - 1] // The last user message
          ];
        }
      }

      const response = await groq.chat.completions.create({
        messages: enhancedMessages,
        model: PROVIDER_CONFIGS.groq.model,
        temperature: PROVIDER_CONFIGS.groq.temperature,
        max_tokens: PROVIDER_CONFIGS.groq.max_tokens,
        stream: false,
      });
      
      const responseContent = response.choices[0]?.message?.content || '';
      
      // Log Groq response for debugging
      await DebugLogger.logModelResponse('Groq (llama3-8b-8192)', lastUserMessage, responseContent, hadSearchResults);
      
      return responseContent;
    } catch (error) {
      console.error('Groq API error:', error);
      await DebugLogger.logError(error, 'Groq API error');
      throw new Error(`Groq API error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  static async getQwenResponse(messages: ChatMessage[]): Promise<string> {
    try {
      // Check if we need to search for current information
      const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
      let enhancedMessages = [...messages];
      let hadSearchResults = false;
      
      if (SearchService.shouldSearch(lastUserMessage)) {
        const searchResults = await SearchService.searchGoogle(lastUserMessage);
        const searchContext = SearchService.formatSearchResults(searchResults);
        
        if (searchContext) {
          hadSearchResults = true;
          // Add search results as system context
          enhancedMessages = [
            ...messages.slice(0, -1), // All messages except the last user message
            {
              role: 'system',
              content: `Here is current information from the web that may be relevant to the user's question: ${searchContext}`
            },
            messages[messages.length - 1] // The last user message
          ];
        }
      }

      const response = await qwen.chat.completions.create({
        messages: enhancedMessages,
        model: PROVIDER_CONFIGS.qwen.model,
        temperature: PROVIDER_CONFIGS.qwen.temperature,
        max_tokens: PROVIDER_CONFIGS.qwen.max_tokens,
        stream: false,
      });
      
      const responseContent = response.choices[0]?.message?.content || '';
      
      // Log Qwen response for debugging
      await DebugLogger.logModelResponse('Qwen', lastUserMessage, responseContent, hadSearchResults);
      
      return responseContent;
    } catch (error) {
      console.error('Qwen API error:', error);
      await DebugLogger.logError(error, 'Qwen API error');
      throw new Error(`Qwen API error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  static async compareWithGemini(question: string, groqResponse: string, qwenResponse: string): Promise<string> {
    try {
      const prompt = this.buildComparisonPrompt(question, groqResponse, qwenResponse);
      const result = await geminiModel.generateContent(prompt);
      const response = result.response;
      const finalResponse = response.text();
      
      // Log comparison results for debugging
      await DebugLogger.logComparison(groqResponse, qwenResponse, finalResponse, question);
      
      return finalResponse;
    } catch (error) {
      console.error('Gemini API error:', error);
      await DebugLogger.logError(error, 'Gemini API comparison error');
      throw new Error(`Gemini API error: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  private static buildComparisonPrompt(question: string, groqResponse: string, qwenResponse: string): string {
    return `You are an AI response evaluator with access to current information. Given a user's question and two AI responses, analyze and compare them to determine which provides the better answer. Then provide the best response or a combination of both if beneficial.

User Question: "${question}"

Response A (Groq/Llama): "${groqResponse}"

Response B (Qwen): "${qwenResponse}"

Please evaluate both responses based on:
1. Accuracy and factual correctness (especially for current events and recent information)
2. Use of up-to-date information and web search results
3. Completeness and thoroughness
4. Clarity and helpfulness
5. Relevance to the question

Provide the best answer by either:
- Selecting the better response (if one clearly uses more current/accurate information)
- Combining insights from both responses
- Creating an improved response that incorporates the most current and accurate information from both

If the question requires current information and both responses include web search results, prioritize the response that better utilizes this current data.

Return only the final best answer without explanations of your evaluation process.`;
  }
}

// Streaming utilities
class StreamingService {
  static createSSEStream(content: string, logContext?: { type: string, question: string }): Response {
    // Log final response for debugging
    if (logContext) {
      DebugLogger.log({
        type: 'FINAL_RESPONSE',
        responseType: logContext.type,
        question: logContext.question,
        response: content.substring(0, 1000) + (content.length > 1000 ? '...' : ''),
        responseLength: content.length,
        timestamp: new Date().toISOString()
      }).catch(err => console.error('Failed to log final response:', err));
    }

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      start(controller) {
        const data = `data: ${JSON.stringify({ content })}\n\n`;
        controller.enqueue(encoder.encode(data));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  }

  static async createProviderStream(provider: 'groq' | 'qwen', messages: ChatMessage[]): Promise<Response> {
    const encoder = new TextEncoder();
    let stream;

    // Check if we need to search for current information
    const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
    let enhancedMessages = [...messages];
    let hadSearchResults = false;
    
    if (SearchService.shouldSearch(lastUserMessage)) {
      const searchResults = await SearchService.searchGoogle(lastUserMessage);
      const searchContext = SearchService.formatSearchResults(searchResults);
      
      if (searchContext) {
        hadSearchResults = true;
        // Add search results as system context
        enhancedMessages = [
          ...messages.slice(0, -1), // All messages except the last user message
          {
            role: 'system',
            content: `Here is current information from the web that may be relevant to the user's question: ${searchContext}`
          },
          messages[messages.length - 1] // The last user message
        ];
      }
    }

    if (provider === 'qwen') {
      stream = await qwen.chat.completions.create({
        messages: enhancedMessages,
        model: PROVIDER_CONFIGS.qwen.model,
        temperature: PROVIDER_CONFIGS.qwen.temperature,
        max_tokens: PROVIDER_CONFIGS.qwen.max_tokens,
        stream: true,
      });
    } else {
      stream = await groq.chat.completions.create({
        messages: enhancedMessages,
        model: PROVIDER_CONFIGS.groq.model,
        temperature: PROVIDER_CONFIGS.groq.temperature,
        max_tokens: PROVIDER_CONFIGS.groq.max_tokens,
        stream: true,
      });
    }

    // Collect streaming response for logging
    let fullResponse = '';

    const readable = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            const content = chunk.choices[0]?.delta?.content || '';
            if (content) {
              fullResponse += content;
              const data = `data: ${JSON.stringify({ content })}\n\n`;
              controller.enqueue(encoder.encode(data));
            }
          }
          
          // Log the complete streaming response
          await DebugLogger.log({
            type: 'FINAL_RESPONSE',
            responseType: `SINGLE_PROVIDER_${provider.toUpperCase()}`,
            question: lastUserMessage,
            response: fullResponse.substring(0, 1000) + (fullResponse.length > 1000 ? '...' : ''),
            responseLength: fullResponse.length,
            hadSearchResults,
            timestamp: new Date().toISOString()
          }).catch(err => console.error('Failed to log streaming response:', err));
          
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        } catch (error) {
          console.error('Streaming error:', error);
          await DebugLogger.logError(error, `Streaming error for ${provider}`);
          controller.error(error);
        }
      },
    });

    return new Response(readable, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  }
}

// Request handlers
class ChatRequestHandler {
  static async handleComparisonMode(messages: ChatMessage[]): Promise<Response> {
    try {
      const latestUserMessage = messages
        .filter(m => m.role === 'user')
        .pop()?.content || '';
      
      const [groqResponse, qwenResponse] = await Promise.all([
        AIProviderService.getGroqResponse(messages)
          .catch(err => `Error getting Groq response: ${err.message}`),
        AIProviderService.getQwenResponse(messages)
          .catch(err => `Error getting Qwen response: ${err.message}`)
      ]);

      const bestResponse = await AIProviderService.compareWithGemini(
        latestUserMessage, 
        groqResponse, 
        qwenResponse
      );

      return StreamingService.createSSEStream(bestResponse, {
        type: 'AI_COMPARISON',
        question: latestUserMessage
      });
    } catch (error) {
      console.error('Comparison mode error:', error);
      await DebugLogger.logError(error, 'Comparison mode handler error');
      throw error;
    }
  }

  static async handleSingleProviderMode(provider: 'groq' | 'qwen', messages: ChatMessage[]): Promise<Response> {
    try {
      return await StreamingService.createProviderStream(provider, messages);
    } catch (error) {
      console.error(`${provider} provider error:`, error);
      throw error;
    }
  }
}

interface RequestBody {
  messages: ChatMessage[];
  provider?: 'groq' | 'qwen' | 'compare';
}

// Request validation
function validateRequest(body: RequestBody): ChatRequest {
  const { messages, provider = 'compare' } = body;

  if (!messages || !Array.isArray(messages)) {
    throw new Error('Messages array is required');
  }

  if (!['groq', 'qwen', 'compare'].includes(provider)) {
    throw new Error('Invalid provider specified');
  }

  return { messages, provider };
}

// Main POST handler
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { messages, provider } = validateRequest(body);

    // Log customer question
    const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
    await DebugLogger.logCustomerQuestion(lastUserMessage, provider || 'compare');

    let response: Response;
    
    switch (provider) {
      case 'compare':
        response = await ChatRequestHandler.handleComparisonMode(messages);
        break;
      
      case 'groq':
      case 'qwen':
        response = await ChatRequestHandler.handleSingleProviderMode(provider, messages);
        break;
      
      default:
        return NextResponse.json(
          { error: 'Invalid provider specified' },
          { status: 400 }
        );
    }

    return response;
  } catch (error) {
    console.error('Chat API error:', error);
    
    // Log the error
    await DebugLogger.logError(error, 'Main POST handler error');
    
    const errorMessage = error instanceof Error ? error.message : 'Unknown error occurred';
    
    if (errorMessage.includes('required') || errorMessage.includes('Invalid')) {
      return NextResponse.json(
        { error: errorMessage },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}