# Multi-Provider AI Chatbot

This is a [Next.js](https://nextjs.org) chatbot application that can use multiple large language models (LLMs) including Groq, Qwen, and Google Gemini. It features a "compare" mode that uses Gemini to evaluate the responses from the other models and select the best one.

## Features

- **Multi-Provider Support**: Switch between Groq, Qwen, or a comparison mode on the fly.
- **Comparison Mode**: Get the best possible answer by having Gemini evaluate and choose between responses from Groq and Qwen.
- **Built-in Web Search**: The chatbot can perform web searches for queries that require up-to-date information.
- **Streaming Responses**: Responses from the AI are streamed back to the user for a real-time experience.

## Getting Started

### 1. Environment Setup

This project requires API keys for Groq, Qwen, and Google Gemini.

First, create a `.env.local` file in the root of the project by copying the `env.sample` file:

```bash
cp env.sample .env.local
```

Next, open `.env.local` and add your API keys:

```env
# Qwen API settings
QWEN_API_KEY=your_qwen_api_key
QWEN_API_BASE=http://openai.aifreechatbot.com/v1

# Groq API settings
GROQ_API_KEY=your_groq_api_key

# Gemini API settings
GEMINI_API_KEY=your_gemini_api_key
```

### 2. Install Dependencies

Install the necessary dependencies using npm:

```bash
npm install
```

### 3. Run the Development Server

Start the Next.js development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## How It Works

The main chatbot logic is in `src/app/api/chat/route.ts`. This API route handles requests from the client, interacts with the various LLM providers based on the selected mode, and streams responses back to the client.

- In **single-provider mode** (`Groq Only` or `Qwen Only`), the request is sent directly to the selected provider.
- In **compare mode** (`AI Comparison`), the user's prompt is sent to both Groq and Qwen. Their responses are then sent to Gemini, which evaluates them and provides a final, synthesized answer.