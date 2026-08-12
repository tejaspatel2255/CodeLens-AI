# CodeLens AI — Production Code Intelligence & Execution Visualization Platform

**CodeLens AI** is an enterprise-grade, full-stack web application designed for interactive code execution step-tracing, memory state visualization, static defect auditing, and automated polyglot transpilation. Powered by high-throughput LLM engines (**Groq Llama-3.3-70B** with **OpenRouter failover support**), CodeLens AI translates static source code into granular step-by-step memory mutations and voice-narrated execution paths.

🌐 **Live Deployment**: [https://code-lens-ai-gray.vercel.app](https://code-lens-ai-gray.vercel.app)

---

## 📌 1. Executive Summary

CodeLens AI bridges the gap between static code reading and dynamic execution understanding. By simulating call stack transitions, heap/stack variable assignments, and asymptotic growth bounds ($O(N)$, $O(N \log N)$), it provides developers, educators, and students with deep insight into runtime code behavior across standard algorithms.

---

## 🌟 2. Core Functional Modules (Point-by-Point)

### 2.1 Dynamic Execution Tracing & Line Synchronization
- **Line-by-Line Execution Engine**: Maps code statements to step-by-step state changes, memory allocation events, and CPU instructions.
- **Hover-Sync Highlighting**: Instant bidirectional highlighting between analysis step cards and exact code lines in the Monaco-inspired code editor.
- **Stack & Heap Memory Visualizer**: Tracks variable bindings, pointers, and array indices at each point in execution.

### 2.2 Voice AI Tutor & Dynamic Narration
- **Multi-Speed Audio Playback**: Adjust narration speed dynamically between `1.0x`, `1.25x`, and `1.5x`.
- **Mid-Playback Position Preservation**: Employs word-boundary tracking (`onboundary`) to maintain the current sentence position when toggling playback speed without restarting from step 1.
- **Local Engine Prioritization**: Selects local browser speech synthesis engines to guarantee strict playback rate scaling.

### 2.3 Comprehensive Export Suite
- **PDF Document Export**: Generates clean, print-formatted PDF reports containing asymptotic metrics, code listings, bug audits, and execution breakdowns.
- **Markdown (`.md`) & JSON Trace Dumps**: Export structured execution reports for documentation or raw JSON for program analysis.
- **Mermaid.js Sequence Diagrams**: Generates `.mmd` diagrams depicting control flow and function call hierarchies.

### 2.4 Multi-Language Transpilation & Zip Import
- **Polyglot Code Transpiler**: Converts source code seamlessly between C, C++, Java, Python, and JavaScript while preserving algorithmic logic.
- **Project Zip & Repository Scanner**: Extracts `.zip` source archives or public GitHub repositories directly into the workspace.

### 2.5 Defect Detection & Automated Unit Testing
- **Static Bug Audit**: Identifies edge cases, memory leaks, off-by-one errors, and division-by-zero vulnerabilities.
- **1-Click Bug Repair**: Applies suggested code corrections directly to the active editor with one click.
- **Automated Assertion Suite**: Generates standard and edge-case unit test scenarios for input validation.

---

## 🛠️ 3. Technology Stack & Architecture

| Layer | Component / Technology | Specification |
| :--- | :--- | :--- |
| **Frontend Framework** | React 18 + Vite | Modular UI, Client-Side Routing, Context API |
| **Styling & Icons** | Tailwind CSS + Lucide React | Custom Tokio Night theme, Glassmorphic UI design |
| **Backend Runtime** | Node.js + Express | RESTful API Architecture, AbortController Timeouts |
| **Database & Auth** | Supabase (PostgreSQL) | JWT Session Management, Row Level Security |
| **Primary AI Engine** | Groq API (`llama-3.3-70b-versatile`) | Ultra-low latency chat completion engine |
| **Failover AI Engine**| OpenRouter API (`llama-3.3-70b-instruct`)| Automatic failover engine triggered on HTTP 429 / 5xx |
| **Mail Gateway** | Brevo REST API | Transactional OTP Verification over HTTPS (Port 443) |

---

## ⚡ 4. AI Provider Failover Architecture

CodeLens AI implements a dual-provider failover system to ensure 99.9% uptime and zero service disruption during peak traffic or rate-limiting events:

1. **Primary Request**: Requests are dispatched to **Groq API** for low-latency JSON response generation.
2. **Automatic Detection**: If Groq returns rate-limit errors (`HTTP 429`), token exhaustion warnings, or server errors (`HTTP 5xx`), the server catches the exception without aborting the request.
3. **Fallback Execution**: The request is instantly routed to **OpenRouter API**, returning the completed analysis payload to the user seamlessly.

```text
[Client Request] ──► [Express API Gateway]
                           │
                           ├──► (1) Groq API (Primary: llama-3.3-70b)
                           │         │
                           │         ▼ (HTTP 429 / Error)
                           │
                           └──► (2) OpenRouter API (Fallback: llama-3.3-70b-instruct)
                                     │
                                     ▼
                           [Valid Analysis JSON returned to User]
```

---

## 🚀 5. Installation & Environment Configuration

### 5.1 Prerequisites
- **Node.js**: v18.0.0 or higher
- **Package Manager**: `npm` v9.0.0 or higher
- **Groq API Key**: Obtained from [Groq Console](https://console.groq.com/)
- **OpenRouter API Key** *(Optional for Fallover)*: Obtained from [OpenRouter AI](https://openrouter.ai/)

### 5.2 Repository Setup

```bash
# 1. Clone the repository
git clone https://github.com/tejaspatel2255/CodeLens-AI.git
cd CodeLens-AI

# 2. Install all client and server dependencies
npm run install-all
```

### 5.3 Environment Variables Setup

Create a `.env` file in the `server` directory using the provided template:

```env
# Mandatory API Keys
GROQ_API_KEY=gsk_your_groq_api_key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
JWT_SECRET=your_secure_jwt_secret_key

# Optional OpenRouter Automatic Failover
OPENROUTER_API_KEY=sk-or-v1-your-openrouter-api-key
OPENROUTER_MODEL=meta-llama/llama-3.3-70b-instruct

# Server Settings
PORT=5000
ALLOWED_ORIGINS=http://localhost:5173,https://code-lens-ai-gray.vercel.app

# Performance Tuning
GROQ_MAX_TOKENS=2048
GROQ_GENERATE_REVIEW=false
```

### 5.4 Execution Commands

```bash
# Start development servers (Client: http://localhost:5173, Server: http://localhost:5000)
npm run dev

# Build client production bundle
npm run --prefix client build
```

---

## 🔒 6. Security & Production Hardening

- **Payload Validation**: Hard memory ceiling enforcing a 60,000 character limit per input to prevent payload denial-of-service.
- **Environment Isolation**: `.env` files, production build artifacts, and local configuration files are strictly excluded via `.gitignore`.
- **JWT Authentication**: User session state, historical analysis logs, and shared traces are isolated per authenticated user session.
- **Sanitized Exception Handling**: Server-side errors sanitize internal call stacks to prevent infrastructure disclosure.

---

## 📄 7. License & Rights

Distributed under the **MIT License**. See `LICENSE` for full details.

Copyright (c) 2026 CodeLens AI Development Team.
