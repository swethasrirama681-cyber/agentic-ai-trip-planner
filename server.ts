import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL = 'gemini-helium';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

function sanitizeText(value: unknown, maxLen = 160): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function clampTravelers(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(12, Math.round(n)));
}

function diffNights(startDate: string, endDate: string): number {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 3;
  const days = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, Math.min(30, days));
}

function buildTransitBookingUrl(
  mode: 'flight' | 'train' | 'bus',
  origin: string,
  destination: string,
  startDate: string
): string {
  if (mode === 'flight') {
    const q = encodeURIComponent(
      `flights from ${origin} to ${destination}${startDate ? ` on ${startDate}` : ''}`
    );
    return `https://www.google.com/travel/flights?q=${q}`;
  }
  const orig = encodeURIComponent(origin);
  const dest = encodeURIComponent(destination);
  return `https://www.google.com/maps/dir/?api=1&origin=${orig}&destination=${dest}&travelmode=transit`;
}

function buildStayBookingUrl(name: string, destination: string, startDate: string, endDate: string): string {
  const q = encodeURIComponent(
    `${name} ${destination}${startDate && endDate ? ` ${startDate} to ${endDate}` : ''}`
  );
  return `https://www.google.com/travel/search?q=${q}`;
}

function buildMapsPlaceUrl(name: string, destination: string): string {
  const q = encodeURIComponent(`${name} ${destination}`);
  return `https://www.google.com/maps/search/?api=1&query=${q}`;
}

function handleApiError(res: Response, err: unknown, label: string): void {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`[${label}]`, message);
  const lower = message.toLowerCase();
  if (!process.env.GEMINI_API_KEY) {
    res.status(500).json({ error: 'API key missing. Check Settings > Secrets.' });
    return;
  }
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid')) {
    res.status(403).json({ error: 'API key invalid. Check Settings > Secrets.' });
    return;
  }
  if (lower.includes('429') || lower.includes('resource_exhausted')) {
    res.status(429).json({ error: 'Rate limit reached. Try again in a moment.' });
    return;
  }
  res.status(502).json({ error: `Unable to load ${label}. Please retry.` });
}

const app = express();
app.use(express.json({ limit: '1mb' }));

// 1. Transit Options (Flights, Trains, Buses) via gemini-helium structured output
app.post('/api/transit', async (req: Request, res: Response) => {
  try {
    const origin = sanitizeText(req.body?.origin, 100);
    const destination = sanitizeText(req.body?.destination, 100);
    const startDate = sanitizeText(req.body?.startDate, 30);
    const travelers = clampTravelers(req.body?.travelers);
    const note = sanitizeText(req.body?.note, 200);

    if (!origin || !destination) {
      res.status(400).json({ error: 'Origin and destination are required.' });
      return;
    }

    const prompt = [
      `List realistic, currently operating transit options from "${origin}" to "${destination}" for ${travelers} traveler(s)${startDate ? ` around ${startDate}` : ''}.`,
      note ? `Preference: ${note}.` : '',
      `Include up to 3 realistic flights (real airline & route code), up to 3 trains (only if rail operates between them), and up to 2 intercity buses (only if road coach operates between them). Omit impractical modes (e.g. transoceanic train/bus).`,
      `Use accurate airport/station codes, typical real schedules, durations, and realistic approximate USD fares per person. Keep every text field very concise.`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are an accurate travel planner. Provide realistic operating carriers, typical schedules, and approximate USD fares. Keep text minimal.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            currency: { type: 'string' },
            options: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  mode: { type: 'string', enum: ['flight', 'train', 'bus'] },
                  operator: { type: 'string' },
                  code: { type: 'string' },
                  from: { type: 'string' },
                  to: { type: 'string' },
                  departTime: { type: 'string' },
                  arriveTime: { type: 'string' },
                  duration: { type: 'string' },
                  stops: { type: 'string' },
                  pricePerPerson: { type: 'number' },
                  availability: { type: 'string' },
                },
                required: [
                  'mode',
                  'operator',
                  'code',
                  'from',
                  'to',
                  'departTime',
                  'arriveTime',
                  'duration',
                  'stops',
                  'pricePerPerson',
                  'availability',
                ],
              },
            },
          },
          required: ['currency', 'options'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text ?? '{}') as {
      currency?: string;
      options?: Array<Record<string, unknown>>;
    };

    const rawOptions = Array.isArray(parsed.options) ? parsed.options : [];
    const options = rawOptions
      .map((item, idx) => {
        const modeRaw = String(item.mode ?? '').toLowerCase();
        const mode: 'flight' | 'train' | 'bus' =
          modeRaw === 'train' || modeRaw === 'bus' ? modeRaw : 'flight';
        const operator = sanitizeText(item.operator, 60);
        if (!operator) return null;
        const priceNum = Number(item.pricePerPerson);
        const pricePerPerson = Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum) : 0;
        const from = sanitizeText(item.from, 40) || origin;
        const to = sanitizeText(item.to, 40) || destination;
        const formatTime = (raw: unknown): string => {
          const str = sanitizeText(raw, 30);
          const m = str.match(/(\d{1,2}:\d{2})/);
          return m ? m[1] : str || '—';
        };
        return {
          id: `${mode}-${idx}-${Date.now()}`,
          mode,
          operator,
          code: sanitizeText(item.code, 24) || mode.toUpperCase(),
          from,
          to,
          departTime: formatTime(item.departTime),
          arriveTime: formatTime(item.arriveTime),
          duration: sanitizeText(item.duration, 24) || '—',
          stops: sanitizeText(item.stops, 24) || 'Direct',
          pricePerPerson,
          currency: sanitizeText(parsed.currency, 6) || 'USD',
          availability: sanitizeText(item.availability, 32) || 'Typical schedule',
          bookingUrl: buildTransitBookingUrl(mode, origin, destination, startDate),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 9);

    res.json({
      options,
      sources: [
        {
          title: 'Google Flights',
          url: buildTransitBookingUrl('flight', origin, destination, startDate),
        },
        {
          title: 'Transit Directions',
          url: buildTransitBookingUrl('train', origin, destination, startDate),
        },
      ],
      currency: sanitizeText(parsed.currency, 6) || 'USD',
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleApiError(res, err, 'transit options');
  }
});

// 2. Hotel & Stay Suggestions via gemini-helium structured output (verified on Map via Places API New)
app.post('/api/stays', async (req: Request, res: Response) => {
  try {
    const destination = sanitizeText(req.body?.destination, 100);
    const startDate = sanitizeText(req.body?.startDate, 30);
    const endDate = sanitizeText(req.body?.endDate, 30);
    const travelers = clampTravelers(req.body?.travelers);
    const note = sanitizeText(req.body?.note, 200);

    if (!destination) {
      res.status(400).json({ error: 'Destination is required.' });
      return;
    }

    const nights = diffNights(startDate, endDate);

    const prompt = [
      `Suggest 5 well-known, real hotels or stays in "${destination}" for ${travelers} guest(s)${startDate && endDate ? ` (${nights} nights, ${startDate} to ${endDate})` : ''}.`,
      note ? `Preference: ${note}.` : '',
      `Include 1 budget/value, 2 mid-range, 1 boutique, 1 upscale property. Provide exact real property names, neighborhood, typical approximate nightly USD rate, and a 3-5 word highlight. Do NOT invent fake properties.`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction:
        'You are an accurate hotel planner. Suggest only well-known real hotels with realistic approximate nightly rates. Keep wording minimal.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            currency: { type: 'string' },
            stays: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  area: { type: 'string' },
                  pricePerNight: { type: 'number' },
                  availability: { type: 'string' },
                  highlight: { type: 'string' },
                },
                required: ['name', 'area', 'pricePerNight', 'availability', 'highlight'],
              },
            },
          },
          required: ['currency', 'stays'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text ?? '{}') as {
      currency?: string;
      stays?: Array<Record<string, unknown>>;
    };

    const rawStays = Array.isArray(parsed.stays) ? parsed.stays : [];
    const stays = rawStays
      .map((item, idx) => {
        const name = sanitizeText(item.name, 80);
        if (!name) return null;
        const priceNum = Number(item.pricePerNight);
        const pricePerNight = Number.isFinite(priceNum) && priceNum >= 0 ? Math.round(priceNum) : 0;
        return {
          id: `stay-${idx}-${Date.now()}`,
          name,
          area: sanitizeText(item.area, 50) || destination,
          pricePerNight,
          currency: sanitizeText(parsed.currency, 6) || 'USD',
          availability: sanitizeText(item.availability, 32) || 'Check live',
          highlight: sanitizeText(item.highlight, 64) || 'Central stay',
          bookingUrl: buildStayBookingUrl(name, destination, startDate, endDate),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 6);

    res.json({
      stays,
      sources: [
        {
          title: 'Check live rates',
          url: buildStayBookingUrl('hotels', destination, startDate, endDate),
        },
      ],
      currency: sanitizeText(parsed.currency, 6) || 'USD',
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleApiError(res, err, 'hotel options');
  }
});

// 3. Curated Destination Place Queries (live coordinates/ratings resolved via Google Maps Places API New on map)
app.post('/api/places', async (req: Request, res: Response) => {
  try {
    const destination = sanitizeText(req.body?.destination, 100);
    const note = sanitizeText(req.body?.note, 200);

    if (!destination) {
      res.status(400).json({ error: 'Destination is required.' });
      return;
    }

    const prompt = [
      `Suggest 6 famous, real must-visit landmarks, viewpoints, or food neighborhoods in "${destination}".`,
      note ? `Focus on: ${note}.` : '',
      `Provide exact place name and a crisp 3-5 word reason to visit.`,
    ]
      .filter(Boolean)
      .join(' ');

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction: 'List real, well-known attractions with minimal text.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            places: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  name: { type: 'string' },
                  snippet: { type: 'string' },
                },
                required: ['name', 'snippet'],
              },
            },
          },
          required: ['places'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text ?? '{}') as {
      places?: Array<{ name?: string; snippet?: string }>;
    };

    const places = (Array.isArray(parsed.places) ? parsed.places : [])
      .map((p) => {
        const name = sanitizeText(p.name, 80);
        if (!name) return null;
        return {
          name,
          url: buildMapsPlaceUrl(name, destination),
          snippet: sanitizeText(p.snippet, 80),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .slice(0, 8);

    res.json({
      summary: '',
      places,
      queries: places.map((p) => `${p.name} ${destination}`),
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleApiError(res, err, 'destination places');
  }
});

// 4. Minimal Day-by-Day Itinerary Synthesis
app.post('/api/itinerary', async (req: Request, res: Response) => {
  try {
    const origin = sanitizeText(req.body?.origin, 100);
    const destination = sanitizeText(req.body?.destination, 100);
    const startDate = sanitizeText(req.body?.startDate, 30);
    const endDate = sanitizeText(req.body?.endDate, 30);
    const travelers = clampTravelers(req.body?.travelers);
    const note = sanitizeText(req.body?.note, 200);
    const placeNames = Array.isArray(req.body?.placeNames)
      ? req.body.placeNames.map((p: unknown) => sanitizeText(p, 80)).filter(Boolean).slice(0, 12)
      : [];

    if (!destination) {
      res.status(400).json({ error: 'Destination is required.' });
      return;
    }

    const nights = diffNights(startDate, endDate);
    const totalDays = Math.min(7, nights + 1);

    const prompt = [
      `Build a minimal, realistic ${totalDays}-day itinerary for ${destination}${origin ? ` (arriving from ${origin})` : ''} for ${travelers} traveler(s)${startDate ? ` starting ${startDate}` : ''}.`,
      placeNames.length > 0 ? `Include these places when fitting: ${placeNames.join(', ')}.` : '',
      note ? `User adjustment: ${note}.` : '',
      `Ultra-minimal text: each stop has time (e.g. "09:30"), title (2-4 words), note (3-6 words max), and query (place name + city). Include 3-4 stops per day.`,
    ]
      .filter(Boolean)
      .join('\n');

    const interaction = await ai.interactions.create({
      model: MODEL,
      input: prompt,
      system_instruction: 'Create concise, geographically sensible travel itineraries. Minimal words only.',
      generation_config: { thinking_level: 'low' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            days: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  day: { type: 'integer' },
                  label: { type: 'string' },
                  stops: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        time: { type: 'string' },
                        title: { type: 'string' },
                        note: { type: 'string' },
                        query: { type: 'string' },
                      },
                      required: ['time', 'title', 'note', 'query'],
                    },
                  },
                },
                required: ['day', 'label', 'stops'],
              },
            },
          },
          required: ['title', 'days'],
        },
      },
    });

    const parsed = JSON.parse(interaction.output_text ?? '{}') as {
      title?: string;
      days?: Array<{
        day?: number;
        label?: string;
        stops?: Array<{ time?: string; title?: string; note?: string; query?: string }>;
      }>;
    };

    const days = Array.isArray(parsed.days)
      ? parsed.days.slice(0, 7).map((d, idx) => ({
          day: Number(d.day) || idx + 1,
          label: sanitizeText(d.label, 40) || `Day ${idx + 1}`,
          stops: Array.isArray(d.stops)
            ? d.stops.slice(0, 5).map((s) => ({
                time: sanitizeText(s.time, 12) || '10:00',
                title: sanitizeText(s.title, 48) || 'Stop',
                note: sanitizeText(s.note, 64) || '',
                query: sanitizeText(s.query, 90) || `${sanitizeText(s.title, 48)} ${destination}`,
              }))
            : [],
        }))
      : [];

    res.json({
      title: sanitizeText(parsed.title, 60) || destination,
      nights,
      days,
      checkedAt: new Date().toISOString(),
    });
  } catch (err) {
    handleApiError(res, err, 'itinerary');
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Waygo server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
