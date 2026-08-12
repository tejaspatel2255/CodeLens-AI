# CodeLens AI 🔎

**CodeLens AI** is a full-stack AI-powered code intelligence platform for students and professionals. It provides step-by-step code analysis, an interactive memory sandbox, AI code generation, voice narration, PDF/Markdown report exports, and automatic AI provider failover — backed by **Groq API** (Llama-3.3-70b), **OpenRouter API**, and **Supabase PostgreSQL**.

🌐 **Live Demo**: [https://code-lens-ai-gray.vercel.app](https://code-lens-ai-gray.vercel.app)

[![Node.js](https://img.shields.io/badge/Node.js-18+-green?style=flat-square&logo=node.js)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-blue?style=flat-square&logo=react)](https://react.dev/)
[![Groq](https://img.shields.io/badge/Groq-LLM-orange?style=flat-square)](https://console.groq.com/)
[![OpenRouter](https://img.shields.io/badge/OpenRouter-Failover-purple?style=flat-square)](https://openrouter.ai/)
[![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL-teal?style=flat-square&logo=supabase)](https://supabase.com/)
[![License](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat-square)](LICENSE)

---

## ✨ Features & Architecture

### 🧠 Step-by-Step Code Explainer & Memory State
Paste any C, C++, Java, Python, or JavaScript code snippet to receive:
- **Execution Step Traces**: Memory allocation, call stack, CPU behavior, and relatable analogies for every step.
- **Live Variable Memory Visualizer**: Real-time stack frame grid showing variable name/value bindings per line of execution.
- **Real-Time Line Sync**: Hovering over any step card highlights the corresponding line statement inside the code editor.

### 🎙️ Voice AI Tutor with Speed Control
- **Narrate Summary & Detailed Monologue**: Listen to clear voice walkthroughs of your execution flow.
- **Dynamic Speed Selector**: Toggle speed between `⚡ 1.0x`, `1.25x`, and `1.5x`.
- **Seamless Resume**: Word-boundary tracking (`onboundary`) lets you adjust speed mid-narration without restarting from line 1.

### 📄 Professional Export Suite (PDF, Markdown, JSON, Mermaid)
- **High-Fidelity PDF Reports**: Generates downloadable print-ready reports with complexity badges ($O(N)$ CPU / RAM bounds), defect audits, and source code.
- **Markdown & JSON Dumps**: Export structured `.md` files or raw `.json` execution traces.
- **Mermaid.js Diagrams**: Export interactive control-flow diagrams (`.mmd`).

### 🛡️ Automatic OpenRouter Failover
- **Zero Downtime**: If Groq API rate limits (HTTP 429) or runs out of tokens, the backend automatically routes requests to **OpenRouter** (`meta-llama/llama-3.3-70b-instruct`) with seamless failover logging.

### 🐛 Defect Scanner & 1-Click Fix
- Detects bugs, unexpected side-effects, and off-by-one errors.
- **1-Click Apply Fix**: Click the fix button directly inside the defect card to swap in the correction and instantly re-run the trace.

### 🧪 Automated Unit Test & Edge Case Generator
- Generates input/output boundary assertions (Standard case vs. empty/null/max edge conditions) displayed under a dedicated **Test Cases** tab panel.

### 📦 Multi-File Project Import & Zip Scanner
- Upload local `.zip` archives or specify a public GitHub repository link (`owner/repo`).
- Automatically unzips and extracts source code files (`.js`, `.ts`, `.py`, `.java`, `.cpp`, etc.), combining them into a unified workspace.

### 🔀 Multi-Language Code Transpiler
- Translates source code seamlessly across C++, Java, Python, and JavaScript directly from the Code Editor toolbar without losing logic context.

---

## 🛠️ Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, Vite, Tailwind CSS, Framer Motion, Lucide React |
| **Backend** | Node.js, Express, Nodemailer, bcryptjs, JSON Web Tokens |
| **Database** | Supabase (PostgreSQL) |
| **AI Engines** | Groq API (`llama-3.3-70b-versatile`) + OpenRouter Fallback (`llama-3.3-70b-instruct`) |

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) v18 or higher
- A free [Groq API key](https://console.groq.com/keys)
- An optional [OpenRouter API key](https://openrouter.ai/keys) for fallback failover
- A free [Supabase](https://supabase.com/) project

---

### 1. Clone the repository

```bash
git clone https://github.com/tejaspatel2255/CodeLens-AI.git
cd CodeLens-AI
```

### 2. Configure Environment Variables

Create `.env` in the `server` directory based on `.env.example`:

```env
GROQ_API_KEY=gsk_your_groq_key_here
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
JWT_SECRET=your_jwt_secret

# Automatic Failover (Optional Backup)
OPENROUTER_API_KEY=sk-or-v1-your-openrouter-key-here
OPENROUTER_MODEL=meta-llama/llama-3.3-70b-instruct
```

### 3. Install & Start

```bash
# Install dependencies
npm run install-all

# Run development servers concurrently
npm run dev
```

- **Frontend** → [http://localhost:5173](http://localhost:5173)
- **Backend** → [http://localhost:5000](http://localhost:5000)

---

## 🔒 Security & Privacy

- **Sanitized Secrets**: `.env` files and private keys are excluded via `.gitignore`.
- **JWT Authorization**: User data and execution logs are isolated per session.
- **Masked Errors**: Sanitized API error mappings prevent user enumeration or internal stack leaks.

---

## 📄 License

MIT License — feel free to fork, extend, and build on top of CodeLens AI.
