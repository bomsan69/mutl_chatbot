# Creating Advanced Chatbots Using Next.js with Groq, OpenAI, and Gemini

In this comprehensive guide, we'll build a sophisticated chatbot that leverages multiple AI providers (Groq, OpenAI, and Google Gemini) with real-time web search capabilities and intelligent response comparison. This project demonstrates how to create a production-ready chatbot with advanced features like auto-scrolling, provider switching, and comprehensive debug logging.

## Table of Contents
1. [Project Overview](#project-overview)
2. [Architecture](#architecture)
3. [Setting Up the Project](#setting-up-the-project)
4. [Building the Frontend](#building-the-frontend)
5. [Creating the API Layer](#creating-the-api-layer)
6. [Implementing Web Search](#implementing-web-search)
7. [AI Provider Integration](#ai-provider-integration)
8. [Response Comparison with Gemini](#response-comparison-with-gemini)
9. [Debug Logging System](#debug-logging-system)
10. [Deployment and Best Practices](#deployment-and-best-practices)

## Project Overview

Our chatbot features:
- **Multiple AI Providers**: Groq (Llama), OpenAI (GPT-4o-mini), and Google Gemini
- **Intelligent Comparison**: Gemini evaluates responses from Groq and OpenAI to provide the best answer
- **Real-time Web Search**: Automatically searches for current information when needed
- **Streaming Responses**: Real-time response streaming for better user experience
- **Auto-scroll**: Automatic scrolling to latest messages
- **Provider Selection**: Users can choose specific providers or comparison mode
- **Comprehensive Logging**: Debug logging for monitoring and analysis

## Architecture

```
┌─────────────────┐    ┌──────────────────┐    ┌─────────────────┐
│   Frontend      │    │   API Layer      │    │  AI Providers   │
│                 │    │                  │    │                 │
│ • React UI      │───▶│ • Route Handler  │───▶│ • Groq API      │
│ • Provider      │    │ • Search Service │    │ • OpenAI API    │
│   Selection     │    │ • Stream Handler │    │ • Gemini API    │
│ • Auto-scroll   │    │ • Debug Logger   │    │                 │
└─────────────────┘    └──────────────────┘    └─────────────────┘
                                │
                                ▼
                       ┌──────────────────┐
                       │   Web Search     │
                       │                  │
                       │ • DuckDuckGo     │
                       │ • Result Parser  │
                       │ • Fallback Logic │
                       └──────────────────┘
```

## Setting Up the Project

### 1. Initialize Next.js Project

```bash
npx create-next-app@latest chatbot --typescript --tailwind --eslint
cd chatbot
```

### 2. Install Dependencies

```bash
npm install @google/generative-ai groq-sdk openai axios cheerio
npm install --save-dev @types/cheerio
```

### 3. Environment Configuration

Create `.env.local`:

```env
GROQ_API_KEY=your_groq_api_key
OPENAI_API_KEY=your_openai_api_key
GEMINI_API_KEY=your_gemini_api_key
```

## Building the Frontend

### Main Chat Interface (`src/app/page.tsx`)

```tsx
'use client';

import { useState, useEffect, useRef } from 'react';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export default function Home() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [provider, setProvider] = useState<'groq' | 'openai' | 'compare'>('compare');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll functionality
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;

    const userMessage: Message = { role: 'user', content: input };
    const newMessages = [...messages, userMessage];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: newMessages.map(msg => ({ role: msg.role, content: msg.content })),
          provider,
        }),
      });

      if (!response.ok) throw new Error('Failed to send message');

      // Handle streaming response
      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantMessage = '';

      setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

      if (reader) {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;

          const chunk = decoder.decode(value);
          const lines = chunk.split('\n');

          for (const line of lines) {
            if (line.startsWith('data: ')) {
              const data = line.slice(6);
              if (data === '[DONE]') break;

              try {
                const parsed = JSON.parse(data);
                if (parsed.content) {
                  assistantMessage += parsed.content;
                  setMessages(prev => {
                    const updated = [...prev];
                    updated[updated.length - 1].content = assistantMessage;
                    return updated;
                  });
                }
              } catch (e) {
                console.error('Error parsing chunk:', e);
              }
            }
          }
        }
      }
    } catch (error) {
      console.error('Error:', error);
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: 'Sorry, I encountered an error. Please try again.' 
      }]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-4xl mx-auto py-8 px-4">
        {/* Header with Provider Selection */}
        <div className="flex items-center justify-between mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            AI Chatbot
          </h1>
          <div className="flex items-center space-x-2">
            <label htmlFor="provider" className="text-sm font-medium text-gray-700 dark:text-gray-300">
              Provider:
            </label>
            <select
              id="provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as 'groq' | 'openai' | 'compare')}
              className="px-3 py-1 border border-gray-300 dark:border-gray-600 rounded-md text-sm bg-white dark:bg-gray-700 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              disabled={isLoading}
            >
              <option value="compare">AI Comparison (Best Answer)</option>
              <option value="groq">Groq Only</option>
              <option value="openai">OpenAI Only</option>
            </select>
          </div>
        </div>
        
        {/* Chat Interface */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg overflow-hidden">
          <div className="h-96 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 ? (
              <div className="text-center text-gray-500 dark:text-gray-400 mt-20">
                Start a conversation with the AI assistant
              </div>
            ) : (
              messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
                      message.role === 'user'
                        ? 'bg-blue-500 text-white'
                        : 'bg-gray-200 dark:bg-gray-700 text-gray-900 dark:text-white'
                    }`}
                  >
                    <div className="whitespace-pre-wrap">{message.content}</div>
                  </div>
                </div>
              ))
            )}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-gray-200 dark:bg-gray-700 px-4 py-2 rounded-lg">
                  <div className="animate-pulse">Thinking...</div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
          
          {/* Input Area */}
          <div className="p-4 border-t border-gray-200 dark:border-gray-700">
            <div className="flex space-x-2">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    sendMessage();
                  }
                }}
                placeholder="Type your message..."
                className="flex-1 resize-none border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                rows={1}
                disabled={isLoading}
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || isLoading}
                className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
              >
                Send
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
```

## Creating the API Layer

### Core Types and Configuration

```typescript
// Types
interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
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

// Provider configurations
const PROVIDER_CONFIGS: Record<string, ProviderConfig> = {
  groq: {
    model: 'llama3-8b-8192',
    temperature: 0.7,
    max_tokens: 1000,
  },
  openai: {
    model: 'gpt-4o-mini',
    temperature: 0.7,
    max_tokens: 1000,
  },
  gemini: {
    model: 'gemini-1.5-flash',
    temperature: 0.7,
    max_tokens: 1000,
  },
};
```

## Implementing Web Search

### Web Search Client

```typescript
class WebSearchClient {
  static async search(query: string, limit: number = 5): Promise<SearchResult[]> {
    try {
      // Use DuckDuckGo HTML search (no API key required)
      const searchUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;
      
      const response = await axios.get(searchUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        },
        timeout: 10000
      });

      const $ = cheerio.load(response.data);
      const searchResults: SearchResult[] = [];

      // Parse search results
      $('.result').each((index, element) => {
        if (index >= limit) return false;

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

      return searchResults;
    } catch (error) {
      console.error('Web search error:', error);
      return await this.fallbackSearch(query, limit);
    }
  }

  private static async fallbackSearch(query: string, limit: number): Promise<SearchResult[]> {
    // Provide helpful fallback information
    if (query.toLowerCase().includes('weather') && query.toLowerCase().includes('new york')) {
      return [{
        title: 'New York Weather - Current Conditions',
        snippet: 'For real-time weather information, check AccuWeather, Weather.com, or the National Weather Service.',
        link: 'https://weather.com/weather/today/l/New+York+NY'
      }];
    }

    return [{
      title: `Search Results: ${query}`,
      snippet: `Web search encountered an issue. For current information about "${query}", please try again or check reliable sources directly.`,
      link: `https://www.google.com/search?q=${encodeURIComponent(query)}`
    }];
  }
}
```

### Search Service with Smart Detection

```typescript
class SearchService {
  static async searchGoogle(query: string): Promise<SearchResult[]> {
    const searchResults = await WebSearchClient.search(query, 5);
    await DebugLogger.logSearchResults(query, searchResults);
    return searchResults;
  }

  static shouldSearch(userMessage: string): boolean {
    const searchKeywords = [
      'latest', 'recent', 'current', 'today', 'now', 'this year', '2024', '2025',
      'news', 'update', 'what happened', 'breaking', 'price', 'stock',
      'weather', 'score', 'result', 'when did', 'who won', 'trending'
    ];
    
    return searchKeywords.some(keyword => 
      userMessage.toLowerCase().includes(keyword)
    );
  }

  static formatSearchResults(results: SearchResult[]): string {
    if (results.length === 0) return '';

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
```

## AI Provider Integration

### Groq Integration

```typescript
static async getGroqResponse(messages: ChatMessage[]): Promise<string> {
  try {
    const lastUserMessage = messages.filter(m => m.role === 'user').pop()?.content || '';
    let enhancedMessages = [...messages];
    let hadSearchResults = false;
    
    // Add web search if needed
    if (SearchService.shouldSearch(lastUserMessage)) {
      const searchResults = await SearchService.searchGoogle(lastUserMessage);
      const searchContext = SearchService.formatSearchResults(searchResults);
      
      if (searchContext) {
        hadSearchResults = true;
        enhancedMessages = [
          ...messages.slice(0, -1),
          {
            role: 'system',
            content: `Here is current information from the web: ${searchContext}`
          },
          messages[messages.length - 1]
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
    await DebugLogger.logModelResponse('Groq (llama3-8b-8192)', lastUserMessage, responseContent, hadSearchResults);
    
    return responseContent;
  } catch (error) {
    await DebugLogger.logError(error, 'Groq API error');
    throw new Error(`Groq API error: ${error instanceof Error ? error.message : 'Unknown error'}`);
  }
}
```

### OpenAI Integration

Similar implementation to Groq but using OpenAI's API:

```typescript
static async getOpenAIResponse(messages: ChatMessage[]): Promise<string> {
  // Similar structure to Groq but with OpenAI client
  const response = await openai.chat.completions.create({
    messages: enhancedMessages,
    model: PROVIDER_CONFIGS.openai.model,
    temperature: PROVIDER_CONFIGS.openai.temperature,
    max_tokens: PROVIDER_CONFIGS.openai.max_tokens,
    stream: false,
  });
  
  // Log and return response
}
```

## Response Comparison with Gemini

### Intelligent Comparison Logic

```typescript
static async compareWithGemini(question: string, groqResponse: string, openaiResponse: string): Promise<string> {
  try {
    const prompt = `You are an AI response evaluator with access to current information. Given a user's question and two AI responses, analyze and compare them to determine which provides the better answer.

User Question: "${question}"

Response A (Groq/Llama): "${groqResponse}"
Response B (OpenAI/GPT): "${openaiResponse}"

Evaluate based on:
1. Accuracy and factual correctness (especially for current events)
2. Use of up-to-date information and web search results
3. Completeness and thoroughness
4. Clarity and helpfulness
5. Relevance to the question

Provide the best answer by either:
- Selecting the better response
- Combining insights from both responses
- Creating an improved response with current information

Return only the final best answer without explanations.`;

    const result = await geminiModel.generateContent(prompt);
    const finalResponse = result.response.text();
    
    await DebugLogger.logComparison(groqResponse, openaiResponse, finalResponse, question);
    return finalResponse;
  } catch (error) {
    await DebugLogger.logError(error, 'Gemini API comparison error');
    throw error;
  }
}
```

## Debug Logging System

### Comprehensive Logging

```typescript
class DebugLogger {
  private static logPath = path.join(process.cwd(), 'log.txt');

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

  static async logComparison(groqResponse: string, openaiResponse: string, finalResponse: string, question: string): Promise<void> {
    await this.log({
      type: 'GEMINI_COMPARISON',
      question,
      groqResponse: groqResponse.substring(0, 500) + (groqResponse.length > 500 ? '...' : ''),
      openaiResponse: openaiResponse.substring(0, 500) + (openaiResponse.length > 500 ? '...' : ''),
      finalResponse: finalResponse.substring(0, 1000) + (finalResponse.length > 1000 ? '...' : ''),
      timestamp: new Date().toISOString()
    });
  }
}
```

## Main API Route Handler

### Request Processing

```typescript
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
      case 'openai':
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
    await DebugLogger.logError(error, 'Main POST handler error');
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
```

## Key Features Explained

### 1. Provider Comparison Mode
The comparison mode sends the same question to both Groq and OpenAI simultaneously, then uses Gemini to analyze both responses and provide the best answer.

### 2. Smart Web Search
The system automatically detects when questions require current information based on keywords like "latest", "today", "current", etc., and performs web searches to provide up-to-date context.

### 3. Streaming Responses
All responses are streamed in real-time using Server-Sent Events (SSE) for a smooth user experience.

### 4. Auto-scroll Functionality
The chat interface automatically scrolls to show new messages as they arrive.

### 5. Comprehensive Logging
Every interaction is logged for debugging and analysis, including questions, search results, individual model responses, and final answers.

## Deployment and Best Practices

### Environment Setup
```env
# Required API Keys
GROQ_API_KEY=your_groq_api_key
OPENAI_API_KEY=your_openai_api_key  
GEMINI_API_KEY=your_gemini_api_key

# Optional: Enable additional logging
NODE_ENV=production
```

### Performance Considerations

1. **Rate Limiting**: Implement rate limiting to prevent API abuse
2. **Caching**: Cache search results to reduce API calls
3. **Error Handling**: Robust error handling with fallbacks
4. **Response Streaming**: Use streaming for better perceived performance
5. **Connection Pooling**: Reuse HTTP connections for API calls

### Security Best Practices

1. **API Key Security**: Never expose API keys in client-side code
2. **Input Validation**: Validate all user inputs
3. **Rate Limiting**: Implement proper rate limiting
4. **CORS Configuration**: Configure CORS appropriately
5. **Error Messages**: Don't expose sensitive information in error messages

## Conclusion

This advanced chatbot demonstrates how to:
- Integrate multiple AI providers for better responses
- Implement real-time web search for current information
- Use AI to compare and select the best responses
- Create a smooth user experience with streaming and auto-scroll
- Implement comprehensive logging for debugging and analysis

The modular architecture makes it easy to add new AI providers, modify search functionality, or enhance the comparison logic. The logging system provides valuable insights into user interactions and system performance.

This implementation serves as a solid foundation for building production-ready chatbots with advanced AI capabilities and real-time information access.

## Next Steps

Consider adding:
- User authentication and conversation history
- Rate limiting and usage analytics  
- Additional AI providers (Claude, Cohere, etc.)
- Advanced search with multiple sources
- Conversation memory and context management
- Custom model fine-tuning capabilities
- Multi-language support
- Voice input/output functionality

The possibilities are endless with this flexible architecture!