# Project Overview

This is a Next.js project that provides a chatbot interface. The chatbot can use multiple large language models (LLMs) including Groq, OpenAI, and Gemini. It has a "compare" mode that uses Gemini to evaluate the responses from Groq and OpenAI and select the best one.

The project also includes a `servers` directory with several servers that implement the Model Context Protocol (MCP). These servers provide various tools and services that can be used by the chatbot, including a comprehensive "everything" server that showcases all the features of the MCP SDK, and a secure filesystem server for interacting with the local filesystem.

## Building and Running

To build and run the project, use the following commands:

```bash
npm install
npm run dev
```

This will start the Next.js development server on `http://localhost:3000`.

To run the filesystem server:

```bash
npx tsx servers/src/filesystem/index.ts <allowed-directory>
```

## Development Conventions

The project uses TypeScript and ESLint for code quality. The code is well-structured and follows standard Next.js and Node.js conventions.

### API Route

The main chatbot logic is in `src/app/api/chat/route.ts`. This file handles requests from the client, interacts with the various LLM providers, and streams responses back to the client.

### MCP Servers

The MCP servers in the `servers` directory are implemented using the `@modelcontextprotocol/sdk`. Each server is a standalone application that can be run from the command line.

The `everything` server in `servers/src/everything` is a comprehensive example of how to build an MCP server with a wide range of features.

The `filesystem` server in `servers/src/filesystem` is a secure tool for interacting with the local filesystem. It demonstrates how to build a secure MCP server that only allows access to a pre-approved list of directories.
