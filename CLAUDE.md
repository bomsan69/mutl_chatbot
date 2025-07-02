# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Start production server
npm start

# Run linting
npm run lint
```

The development server runs on http://localhost:3000

## Project Architecture

This is a Next.js 15 chatbot application using the App Router pattern with the following structure:

### Core Components
- **Frontend**: React 19 with TypeScript, using Tailwind CSS v4 for styling
- **Backend**: Next.js API routes with streaming responses
- **AI Integration**: Groq SDK for chat completions using the llama3-8b-8192 model

### Key Files
- `src/app/page.tsx`: Main chat interface with streaming message handling
- `src/app/api/chat/route.ts`: API endpoint that handles chat requests and streams responses from Groq
- `src/app/layout.tsx`: Root layout with Geist font configuration

### Architecture Patterns
- **Streaming Chat**: The app implements real-time streaming using Server-Sent Events (SSE) for chat responses
- **State Management**: Uses React useState for local chat state management
- **API Design**: RESTful API with POST /api/chat endpoint that accepts messages array and returns streamed responses

### Environment Requirements
- `GROQ_API_KEY`: Required environment variable for Groq API access

### TypeScript Configuration
- Uses strict mode with Next.js plugin
- Path alias `@/*` maps to `./src/*`
- Targets ES2017 with DOM libraries