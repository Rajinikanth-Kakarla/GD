import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import { getPublicQuestionsForRole, gradeAssessmentOnServer } from './server/assessmentBank.ts';
import type { RoleType } from './src/types/domain.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

app.use(express.json({ limit: '1mb' }));

// Shared server-side Gemini client (never exposed to browser)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const roleSchema = z.string().trim().min(1).max(40);

const gradeSchema = z.object({
  projectId: z.string().min(1).max(64),
  roleType: roleSchema,
  answers: z.record(z.string(), z.number().int().min(0).max(10)),
});

const querySchema = z.object({
  prompt: z.string().trim().min(3).max(2000),
});

const mapsSchema = z.object({
  prompt: z.string().trim().min(3).max(1000),
  latitude: z.number().min(-90).max(90).optional(),
  longitude: z.number().min(-180).max(180).optional(),
});

// 1. Server-side Assessment Delivery (strips correctIndex)
app.get('/api/assessments/:projectId/:roleType', (req, res) => {
  const parsedRole = roleSchema.safeParse(decodeURIComponent(req.params.roleType));
  const projectId = String(req.params.projectId || '').trim().slice(0, 64);
  if (!parsedRole.success || !projectId) {
    res.status(400).json({ ok: false, error: 'Invalid projectId or roleType.' });
    return;
  }
  const questions = getPublicQuestionsForRole(projectId, parsedRole.data as RoleType);
  res.json({ ok: true, questions });
});

// 2. Server-side Assessment Grading
app.post('/api/assessments/grade', (req, res) => {
  const parsed = gradeSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Invalid assessment submission payload.' });
    return;
  }
  const result = gradeAssessmentOnServer(parsed.data.roleType as RoleType, parsed.data.answers);
  res.json({ ok: true, result });
});

function requireGeminiKey(res: express.Response): boolean {
  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      ok: false,
      error: 'GEMINI_API_KEY is not configured. Check the Settings > Secrets panel.',
    });
    return false;
  }
  return true;
}

// 3. Google Search Grounding (gemini-helium + google_search)
app.post('/api/ai/search', async (req, res) => {
  if (!requireGeminiKey(res)) return;
  const parsed = querySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Please enter a valid research query (3-2000 characters).' });
    return;
  }
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: parsed.data.prompt,
      system_instruction:
        'You are an engineering research assistant for Garuda Dynamics. Provide concise, accurate, structured technical briefings backed by current web sources.',
      tools: [{ type: 'google_search' }],
      store: false,
    });

    const sources: Array<{ url: string; title?: string }> = [];
    const seen = new Set<string>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
                seen.add(ann.url);
                sources.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    res.json({
      ok: true,
      text: interaction.output_text ?? '',
      sources,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Search grounding request failed.';
    res.status(502).json({ ok: false, error: msg });
  }
});

// 4. Google Maps Grounding (gemini-helium + google_maps; markdown only, no JSON format)
app.post('/api/ai/maps', async (req, res) => {
  if (!requireGeminiKey(res)) return;
  const parsed = mapsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Please enter a valid location query.' });
    return;
  }
  try {
    const mapsTool: { type: 'google_maps'; latitude?: number; longitude?: number } = {
      type: 'google_maps',
    };
    if (typeof parsed.data.latitude === 'number' && typeof parsed.data.longitude === 'number') {
      mapsTool.latitude = parsed.data.latitude;
      mapsTool.longitude = parsed.data.longitude;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: parsed.data.prompt,
      system_instruction:
        'You help remote software engineers find real coworking spaces, tech hubs, developer meetups, and quiet work cafes. Return clean Markdown.',
      tools: [mapsTool],
      store: false,
    });

    const placesByUrl = new Map<string, { name?: string; url: string; reviewSnippets?: string[] }>();
    for (const step of interaction.steps ?? []) {
      if (step.type === 'google_maps_result') {
        for (const resultItem of step.result ?? []) {
          for (const place of resultItem.places ?? []) {
            if (place.url && !placesByUrl.has(place.url)) {
              const snippets = Array.isArray(place.review_snippets)
                ? place.review_snippets.map((s) => (typeof s === 'string' ? s : JSON.stringify(s))).slice(0, 2)
                : undefined;
              placesByUrl.set(place.url, {
                name: place.name,
                url: place.url,
                reviewSnippets: snippets,
              });
            }
          }
        }
      } else if (step.type === 'model_output') {
        for (const block of step.content ?? []) {
          if (block.type === 'text') {
            for (const ann of block.annotations ?? []) {
              if (ann.type === 'place_citation' && ann.url && !placesByUrl.has(ann.url)) {
                const snippets = Array.isArray(ann.review_snippets)
                  ? ann.review_snippets.map((s) => (typeof s === 'string' ? s : JSON.stringify(s))).slice(0, 2)
                  : undefined;
                placesByUrl.set(ann.url, {
                  name: ann.name,
                  url: ann.url,
                  reviewSnippets: snippets,
                });
              } else if (ann.type === 'url_citation' && ann.url && !placesByUrl.has(ann.url)) {
                placesByUrl.set(ann.url, {
                  name: ann.title,
                  url: ann.url,
                });
              }
            }
          }
        }
      }
    }

    res.json({
      ok: true,
      text: interaction.output_text ?? '',
      places: Array.from(placesByUrl.values()),
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Maps grounding request failed.';
    res.status(502).json({ ok: false, error: msg });
  }
});

// 5. High-Thinking Architecture Analysis (gemini-helium + thinking_level: "high")
app.post('/api/ai/think', async (req, res) => {
  if (!requireGeminiKey(res)) return;
  const parsed = querySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ ok: false, error: 'Please describe your engineering problem (3-2000 characters).' });
    return;
  }
  try {
    const interaction = await ai.interactions.create({
      model: 'gemini-helium',
      input: parsed.data.prompt,
      system_instruction:
        'You are a principal systems architect at Garuda Dynamics. Provide deep, first-principles architectural analysis covering trade-offs, security boundaries, failure modes, and a concrete implementation plan in clear Markdown.',
      generation_config: {
        thinking_level: 'high',
      },
      store: false,
    });

    const thoughtSummary = (interaction.steps ?? [])
      .filter((s) => s.type === 'thought')
      .map((s) =>
        (s.summary ?? [])
          .filter((c) => c.type === 'text')
          .map((c) => c.text)
          .join(''),
      )
      .filter(Boolean)
      .join('\n\n');

    res.json({
      ok: true,
      text: interaction.output_text ?? '',
      thoughtSummary,
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Deep reasoning request failed.';
    res.status(502).json({ ok: false, error: msg });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'Garuda Dynamics API' });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Garuda Dynamics server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
