# LLM Integration Service

A local-first LLM integration using **LangChain.js** + **Ollama** (Mistral 7B or Llama 3) for structured event preference extraction and recommendation generation. No cloud API keys required.

---

## Architecture

```
services/llm/
├── llmClient.js          # LangChain client factory (Ollama / HuggingFace)
├── preferenceExtractor.js # Extracts structured JSON preferences from chat input
├── recommendationEngine.js# Generates event recommendations from preferences
├── prompts.js             # Centralized LangChain PromptTemplates
├── index.js               # Barrel export + runnable demo
└── __tests__/
    └── preferenceExtractor.test.js
```

---

## Prerequisites

### 1. Install Node.js ≥ 18
```bash
node --version   # should print v18+
```

### 2. Install & Start Ollama

Download from [https://ollama.com](https://ollama.com), then pull a model:

```bash
# Option A — Mistral 7B (recommended, faster)
ollama pull mistral

# Option B — Llama 3 (higher quality, more RAM)
ollama pull llama3
```

Verify Ollama is running:
```bash
curl http://localhost:11434/api/tags
```

### 3. Install Dependencies

```bash
cd /Users/singlatushar/LouderWorldAssignment/Assignment_2
npm install
```

---

## Configuration

```bash
cp .env.example .env
```

Edit `.env` as needed:

| Variable             | Default                      | Description                               |
|----------------------|------------------------------|-------------------------------------------|
| `LLM_PROVIDER`       | `ollama`                     | `ollama` or `huggingface`                 |
| `LLM_MODEL`          | `mistral`                    | Model name (e.g., `llama3`, `mistral`)    |
| `OLLAMA_BASE_URL`    | `http://localhost:11434`     | Ollama server URL                         |
| `LLM_TEMPERATURE`    | `0`                          | 0 = deterministic (best for JSON output)  |
| `HUGGINGFACE_API_TOKEN` | *(empty)*                 | Required only if `LLM_PROVIDER=huggingface` |

---

## Usage

### Import in Your Code

```js
import { extractPreferences, getRecommendations } from './services/llm/index.js';

const userMessage = "I'm looking for a jazz concert this Saturday outdoors, budget $40, family-friendly.";

// Step 1: Extract structured preferences
const preferences = await extractPreferences(userMessage);
console.log(preferences);
// {
//   genres:             ["jazz"],
//   budget:             40,
//   preferredDates:     ["2025-03-15"],
//   locationPreference: "outdoor",
//   crowdType:          "family"
// }

// Step 2: Get recommendations
const recommendations = await getRecommendations(preferences);
console.log(recommendations);
// [
//   { name: "Jazz in the Park", genre: "jazz", estimatedCost: 35, date: "2025-03-15", location: "City Park", crowdType: "family" },
//   ...
// ]
```

### Run the Demo

```bash
node services/llm/index.js
```

---

## Preference Extraction Output Schema

The `extractPreferences()` function **always** returns this exact shape — no extra fields, no hallucinations:

```json
{
  "genres":             ["string"],
  "budget":             0,
  "preferredDates":     ["YYYY-MM-DD"],
  "locationPreference": "string",
  "crowdType":          "string"
}
```

| Field               | Type       | Default | Description                                 |
|---------------------|------------|---------|---------------------------------------------|
| `genres`            | `string[]` | `[]`    | Music/event genres (e.g., `["jazz", "pop"]`) |
| `budget`            | `number`   | `0`     | Max spend (0 = unspecified)                 |
| `preferredDates`    | `string[]` | `[]`    | ISO 8601 dates (YYYY-MM-DD)                 |
| `locationPreference`| `string`   | `"any"` | Area/venue type (e.g., `"outdoor"`)         |
| `crowdType`         | `string`   | `"any"` | Target audience (e.g., `"family"`)          |

### Safety Guarantees

- ✅ **Strict JSON only** — prompt instructs the model to output nothing else
- ✅ **No hallucinated fields** — Zod schema strips any unexpected keys
- ✅ **Safe fallback** — returns default object if LLM output cannot be parsed
- ✅ **Markdown fence handling** — cleans up ` ```json ``` ` wrapping from model output

---

## Running Tests

Tests mock the LLM — **Ollama does not need to be running**.

```bash
npm test
```

Test coverage includes:
- ✅ Valid JSON response → correctly parsed
- ✅ JSON in markdown fences → correctly extracted
- ✅ Hallucinated/extra fields → stripped by Zod
- ✅ Malformed LLM output → safe fallback returned
- ✅ Empty/blank user input → no LLM call, safe fallback
- ✅ LLM connection error → safe fallback returned
- ✅ Missing optional fields → Zod defaults applied
- ✅ Invalid field types (e.g. budget as string) → safe fallback

---

## Switching to HuggingFace

If you don't want to run Ollama locally, set in `.env`:

```env
LLM_PROVIDER=huggingface
LLM_MODEL=mistralai/Mistral-7B-Instruct-v0.2
HUGGINGFACE_API_TOKEN=hf_your_token_here
```

Get a free token at [https://huggingface.co/settings/tokens](https://huggingface.co/settings/tokens).

---

## Tech Stack

| Library | Purpose |
|---------|---------|
| `langchain` | Orchestration framework |
| `@langchain/community` | Ollama + HuggingFace LLM adapters |
| `@langchain/core` | PromptTemplate, LLM base types |
| `zod` | JSON schema validation & field stripping |
| `dotenv` | Environment configuration |
| `jest` | Unit testing (LLM-mocked) |
