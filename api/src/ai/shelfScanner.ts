import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { config } from '../config.js';
import type { KnowledgeNode, ScanCandidate } from '../domain/schemas.js';
import { ScanCandidateSchema } from '../domain/schemas.js';
import { getGeminiClient } from './client.js';

export function flagDuplicates(
  candidates: ScanCandidate[],
  existingNodes: KnowledgeNode[]
): ScanCandidate[] {
  const byTitle = new Map<string, string>();
  for (const n of existingNodes) {
    byTitle.set(n.title.trim().toLowerCase(), n.id);
  }
  return candidates.map((c) => ({
    ...c,
    duplicateOfNodeId: byTitle.get(c.title.trim().toLowerCase()) ?? null,
  }));
}

function extractJsonArray(raw: string): unknown[] {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced?.[1]?.trim() ?? trimmed;
  const start = candidate.indexOf('[');
  const end = candidate.lastIndexOf(']');
  if (start === -1 || end === -1) return [];
  try {
    const parsed = JSON.parse(candidate.slice(start, end + 1));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function scanMediaFile(
  filePath: string,
  mimeType: string,
  existingNodes: KnowledgeNode[]
): Promise<{ candidates: ScanCandidate[]; engine: 'gemini' | 'local_unconfigured'; note?: string }> {
  const ai = getGeminiClient();

  try {
    if (!ai) {
      return {
        candidates: [],
        engine: 'local_unconfigured',
        note: 'Set GEMINI_API_KEY in api/.env to run live multimodal bookshelf video and photo spine extraction. Raw upload was deleted immediately.',
      };
    }

    const prompt = `Inspect this bookshelf video or photo carefully. Read every visible book spine or media cover across frames, deduplicate partial or repeated views, and return ONLY a JSON array of objects with fields:
- title (string, canonical book/media title)
- creator (string, author or director if known)
- mediaType ("book" | "film" | "article" | "podcast" | "paper")
- confidence ("high" | "medium" | "low")
- frameHint (short note like "0:04 top shelf" or "left stack")
- publishedYear (integer, optional)
- eraStartYear (integer historical start year covered by the work, negative for BCE, optional)
- eraEndYear (integer historical end year covered by the work, optional)
- region (one of "Mediterranean", "Asia & Silk Road", "Global & Tech", "Americas", "Africa", "Europe", optional)
- lat (number latitude of primary setting, optional)
- lng (number longitude of primary setting, optional)
- synopsis (1 concise sentence, optional)
- suggestedTopics (array of 1-2 short topic names)
- suggestedPeople (array of 0-2 key historical figures or author)
- suggestedPlaces (array of 0-2 key cities or regions)`;

    const fileBytes = await fs.readFile(filePath);
    let contentPart: unknown;

    // Videos or large files (>10MB) upload cleanly through Gemini Files API and get deleted after scan.
    let uploadedName: string | null = null;
    if (mimeType.startsWith('video/') || fileBytes.byteLength > 10 * 1024 * 1024) {
      const uploaded = await ai.files.upload({
        file: filePath,
        config: { mimeType },
      });
      uploadedName = uploaded.name ?? null;
      // Wait briefly if video is still processing
      let state = uploaded.state;
      let attempts = 0;
      while (state === 'PROCESSING' && uploadedName && attempts < 20) {
        await new Promise((r) => setTimeout(r, 1500));
        const polled = await ai.files.get({ name: uploadedName });
        state = polled.state;
        attempts++;
      }
      contentPart = { fileData: { fileUri: uploaded.uri, mimeType } };
    } else {
      contentPart = {
        inlineData: {
          mimeType,
          data: fileBytes.toString('base64'),
        },
      };
    }

    try {
      const response = await ai.models.generateContent({
        model: config.geminiModel,
        contents: [
          {
            role: 'user',
            parts: [contentPart as never, { text: prompt }],
          },
        ],
      });

      const rawItems = extractJsonArray(response.text ?? '');
      const parsed: ScanCandidate[] = [];
      for (const item of rawItems) {
        const res = ScanCandidateSchema.safeParse({
          tempId: `cand-${crypto.randomUUID().slice(0, 8)}`,
          ...(typeof item === 'object' && item !== null ? item : {}),
        });
        if (res.success) parsed.push(res.data);
      }

      return {
        candidates: flagDuplicates(parsed, existingNodes),
        engine: 'gemini',
      };
    } finally {
      if (uploadedName) {
        await ai.files.delete({ name: uploadedName }).catch(() => undefined);
      }
    }
  } finally {
    // Always delete temporary raw video/photo from local disk immediately after processing.
    await fs.unlink(filePath).catch(() => undefined);
  }
}

export async function parseAndEnrichBatchLines(
  rawText: string,
  existingNodes: KnowledgeNode[]
): Promise<{ candidates: ScanCandidate[]; engine: 'gemini' | 'local_parser' }> {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 40);

  if (lines.length === 0) {
    return { candidates: [], engine: 'local_parser' };
  }

  const ai = getGeminiClient();
  if (ai) {
    const prompt = `Enrich each book, film, article URL, podcast, or ISBN below into structured knowledge atlas metadata. Return ONLY a JSON array matching:
[{ title, creator, mediaType, confidence: "high", publishedYear, eraStartYear, eraEndYear, region, lat, lng, synopsis, suggestedTopics: [...], suggestedPeople: [...], suggestedPlaces: [...] }]

Items:
${lines.map((l, i) => `${i + 1}. ${l}`).join('\n')}`;

    const response = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
    });

    const rawItems = extractJsonArray(response.text ?? '');
    const parsed: ScanCandidate[] = [];
    for (const item of rawItems) {
      const res = ScanCandidateSchema.safeParse({
        tempId: `cand-${crypto.randomUUID().slice(0, 8)}`,
        ...(typeof item === 'object' && item !== null ? item : {}),
      });
      if (res.success) parsed.push(res.data);
    }
    if (parsed.length > 0) {
      return { candidates: flagDuplicates(parsed, existingNodes), engine: 'gemini' };
    }
  }

  // Deterministic structured parser for zero-key local development ("Title - Author" or URLs)
  const localCandidates: ScanCandidate[] = lines.map((line) => {
    const isUrl = /^https?:\/\//i.test(line);
    if (isUrl) {
      let host = 'Web Article';
      try {
        host = new URL(line).hostname.replace(/^www\./, '');
      } catch {
        // ignore invalid URL
      }
      return {
        tempId: `cand-${crypto.randomUUID().slice(0, 8)}`,
        title: host,
        creator: line,
        mediaType: 'article',
        confidence: 'medium',
        publishedYear: new Date().getFullYear(),
        eraStartYear: new Date().getFullYear(),
        eraEndYear: new Date().getFullYear(),
        region: 'Global & Tech',
        synopsis: `Captured link from ${line}. Configure GEMINI_API_KEY for automatic full subgraph enrichment.`,
        suggestedTopics: ['Computing & Silicon'],
        suggestedPeople: [],
        suggestedPlaces: [],
      };
    }

    const parts = line.split(/\s+[-–—|]\s+|\s+by\s+/i);
    const title = (parts[0] ?? line).trim();
    const creator = parts[1]?.trim();

    return {
      tempId: `cand-${crypto.randomUUID().slice(0, 8)}`,
      title,
      creator,
      mediaType: 'book',
      confidence: 'high',
      region: 'Global & Tech',
      synopsis: creator
        ? `${title} by ${creator}.`
        : `${title} — added via Bulk Capture.`,
      suggestedTopics: ['History & Empires'],
      suggestedPeople: creator ? [creator] : [],
      suggestedPlaces: [],
    };
  });

  return {
    candidates: flagDuplicates(localCandidates, existingNodes),
    engine: 'local_parser',
  };
}
