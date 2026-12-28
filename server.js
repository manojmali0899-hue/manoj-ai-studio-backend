import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";

const app = express();
const port = Number(process.env.PORT || 3000);

app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_ORIGIN === "*" || !process.env.CLIENT_ORIGIN
    ? true
    : process.env.CLIENT_ORIGIN.split(",").map(x => x.trim())
}));
app.use(express.json({ limit: "1mb" }));

app.get("/", (_req, res) => {
  res.json({
    name: "Manoj AI Studio API",
    status: "online",
    endpoints: ["/health", "/api/chat", "/api/writing", "/api/coding", "/api/video", "/api/image"]
  });
});

app.get("/health", (_req, res) => res.json({ ok: true }));

function requireConfig(res) {
  if (!process.env.AI_API_KEY) {
    res.status(503).json({
      error: "AI provider is not configured. Add AI_API_KEY to the backend environment."
    });
    return false;
  }
  return true;
}

async function askProvider({ messages, temperature = 0.7, max_tokens = 1200 }) {
  const base = (process.env.AI_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const response = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.AI_API_KEY}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: process.env.AI_MODEL || "gpt-4o-mini",
      messages,
      temperature,
      max_tokens
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data?.error?.message || data?.message || `AI provider returned HTTP ${response.status}`;
    const error = new Error(message);
    error.status = response.status === 429 ? 429 : 502;
    throw error;
  }
  return data?.choices?.[0]?.message?.content?.trim() || "The AI provider returned an empty response.";
}

function cleanText(value, max = 12000) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function getHistory(history) {
  if (!Array.isArray(history)) return [];
  return history.slice(-12).map(item => {
    const role = item?.role === "assistant" ? "assistant" : item?.role === "user" ? "user" : null;
    const content = cleanText(item?.content, 5000);
    return role && content ? { role, content } : null;
  }).filter(Boolean);
}

async function handleAI(req, res, systemPrompt, userText) {
  if (!requireConfig(res)) return;
  const message = cleanText(userText);
  if (!message) return res.status(400).json({ error: "Please provide a message." });

  try {
    const history = getHistory(req.body?.history);
    const reply = await askProvider({
      messages: [
        { role: "system", content: systemPrompt },
        ...history,
        { role: "user", content: message }
      ]
    });
    res.json({ reply });
  } catch (error) {
    console.error("AI request failed:", error.message);
    res.status(error.status || 502).json({ error: "AI request failed. Check your provider settings and account quota." });
  }
}

app.post("/api/chat", (req, res) => {
  handleAI(
    req, res,
    "You are Manoj AI Studio, a helpful, clear, friendly assistant. Answer accurately. If you are unsure, say so.",
    req.body?.message
  );
});

app.post("/api/writing", (req, res) => {
  handleAI(
    req, res,
    "You are an expert writing assistant. Produce polished, useful writing that follows the user's requested format, tone and language.",
    req.body?.message
  );
});

app.post("/api/coding", (req, res) => {
  handleAI(
    req, res,
    "You are a senior software engineer and patient coding tutor. Provide correct, secure code, explain important decisions, and mention assumptions.",
    req.body?.message
  );
});

app.post("/api/video", (req, res) => {
  handleAI(
    req, res,
    "You are a professional film director and text-to-video prompt writer. Turn the request into a detailed video-generation prompt with subject, action, setting, camera movement, lighting, style, duration suggestion and shot sequence. Do not claim to render a video.",
    req.body?.message
  );
});

app.post("/api/image", (req, res) => {
  handleAI(
    req, res,
    "You are an expert text-to-image prompt engineer. Produce a detailed image prompt with subject, composition, lighting, style, aspect ratio suggestion and a concise negative prompt. Do not claim to generate an image.",
    req.body?.message
  );
});

// Friendly JSON error for malformed requests.
app.use((err, _req, res, _next) => {
  console.error(err.message);
  res.status(400).json({ error: "Invalid request body." });
});

app.listen(port, () => {
  console.log(`Manoj AI Studio backend listening on port ${port}`);
});
