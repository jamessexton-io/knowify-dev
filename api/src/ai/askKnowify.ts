import { config } from '../config.js';
import type {
  InverseOp,
  KnowledgeNode,
  ViewCommand,
} from '../domain/schemas.js';
import { CreateNodeInputSchema, ViewCommandSchema } from '../domain/schemas.js';
import type { GraphRepository } from '../storage/types.js';
import { getGeminiClient } from './client.js';

export interface AskKnowifyResult {
  reply: string;
  transcript?: string;
  viewCommand?: ViewCommand;
  mutatedNodeIds: string[];
  activityId?: string;
  engine: 'gemini' | 'local_router';
}

function parseJsonObject(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const str = fenced?.[1]?.trim() ?? trimmed;
  const start = str.indexOf('{');
  const end = str.lastIndexOf('}');
  if (start === -1 || end === -1) return null;
  try {
    return JSON.parse(str.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function runAskKnowify(params: {
  uid: string;
  repo: GraphRepository;
  text?: string;
  audioBuffer?: Buffer;
  audioMimeType?: string;
}): Promise<AskKnowifyResult> {
  const { uid, repo, text, audioBuffer, audioMimeType } = params;
  const snapshot = await repo.getSnapshot(uid);
  const ai = getGeminiClient();

  if (ai) {
    const nodeIndex = snapshot.nodes
      .slice(0, 80)
      .map((n) => `${n.id} [${n.type}${n.personal?.status ? `/${n.personal.status}` : ''}]: ${n.title}${n.region ? ` (${n.region})` : ''}`)
      .join('\n');

    const systemPrompt = `You are Ask Knowify, the built-in graph and visualisation assistant for knowify.dev.
Respond ONLY with a single JSON object matching this shape:
{
  "transcript": "optional verbatim speech transcript if audio was provided",
  "reply": "concise plain-English confirmation or insight (1-2 sentences, no emojis)",
  "viewCommand": {
    "lens": "graph" | "timeline" | "taxonomy" | "map" | "capture",
    "filterTypes": ["document" | "person" | "place" | "topic" | "note"],
    "filterStatus": "all" | "owned_unread" | "reading" | "finished" | "want_to_explore",
    "timelineGroupBy": "region" | "topic" | "status" | "creator",
    "timelineBarEntity": "document" | "person" | "topic" | "place",
    "mapEraWindow": [startYear, endYear] or null,
    "focusNodeId": "existing node id or null",
    "highlightNodeIds": ["node ids"],
    "searchQuery": "string",
    "reset": true
  },
  "createNodes": [
    {
      "type": "document" | "person" | "place" | "topic" | "note",
      "title": "...",
      "creator": "...",
      "mediaType": "book" | "film" | "article" | "podcast" | "paper",
      "eraStartYear": 1900,
      "eraEndYear": 1950,
      "region": "Mediterranean" | "Asia & Silk Road" | "Global & Tech",
      "lat": 41.9,
      "lng": 12.5,
      "synopsis": "...",
      "personal": { "status": "finished" | "reading" | "owned_unread" | "want_to_explore" },
      "linkToIds": ["existing node id"]
    }
  ]
}
Omit viewCommand or createNodes if not needed. Current user graph nodes:\n${nodeIndex}`;

    const parts: unknown[] = [{ text: systemPrompt }];
    if (audioBuffer && audioMimeType) {
      parts.push({
        inlineData: {
          mimeType: audioMimeType,
          data: audioBuffer.toString('base64'),
        },
      });
    }
    if (text) {
      parts.push({ text: `User request: ${text}` });
    }

    const res = await ai.models.generateContent({
      model: config.geminiModel,
      contents: [{ role: 'user', parts: parts as never }],
    });

    const parsed = parseJsonObject(res.text ?? '');
    if (parsed) {
      const inverseOps: InverseOp[] = [];
      const mutatedNodeIds: string[] = [];

      const toCreate = Array.isArray(parsed.createNodes) ? parsed.createNodes : [];
      for (const rawNode of toCreate) {
        if (typeof rawNode !== 'object' || rawNode === null) continue;
        const { linkToIds, ...rest } = rawNode as Record<string, unknown>;
        const validated = CreateNodeInputSchema.safeParse(rest);
        if (!validated.success) continue;
        const created = await repo.createNode(uid, validated.data);
        mutatedNodeIds.push(created.id);
        inverseOps.push({ op: 'delete_node', nodeId: created.id });

        if (Array.isArray(linkToIds)) {
          for (const targetId of linkToIds) {
            if (typeof targetId === 'string' && snapshot.nodes.some((n) => n.id === targetId)) {
              const edge = await repo.createEdge(uid, {
                sourceId: created.id,
                targetId,
                relation: 'related_to',
              });
              inverseOps.push({ op: 'delete_edge', edgeId: edge.id });
            }
          }
        }
      }

      let activityId: string | undefined;
      if (inverseOps.length > 0) {
        const act = await repo.recordActivity(
          uid,
          `Ask Knowify added ${mutatedNodeIds.length} item${mutatedNodeIds.length > 1 ? 's' : ''}`,
          'ask_knowify',
          inverseOps
        );
        activityId = act.id;
      }

      const vcParsed = parsed.viewCommand ? ViewCommandSchema.safeParse(parsed.viewCommand) : null;
      const viewCommand = vcParsed?.success ? vcParsed.data : undefined;
      if (viewCommand && mutatedNodeIds[0] && !viewCommand.focusNodeId) {
        viewCommand.focusNodeId = mutatedNodeIds[0];
      }

      return {
        reply: typeof parsed.reply === 'string' ? parsed.reply : 'Updated your atlas.',
        transcript: typeof parsed.transcript === 'string' ? parsed.transcript : undefined,
        viewCommand,
        mutatedNodeIds,
        activityId,
        engine: 'gemini',
      };
    }
  }

  // Deterministic local router for zero-key development so every lens and mutation flow works offline.
  return runLocalCommandRouter(uid, repo, snapshot.nodes, text ?? '', Boolean(audioBuffer));
}

async function runLocalCommandRouter(
  uid: string,
  repo: GraphRepository,
  nodes: KnowledgeNode[],
  rawInput: string,
  wasAudio: boolean
): Promise<AskKnowifyResult> {
  if (wasAudio && !rawInput.trim()) {
    return {
      reply:
        'Voice recording captured. Set GEMINI_API_KEY in api/.env to transcribe and execute live audio commands, or type a command below in local mode.',
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  const q = rawInput.trim();
  const lower = q.toLowerCase();

  // Handle "add <title> [by <author>]"
  const addMatch = q.match(/^(?:add|log|finished|reading)\s+(.+)$/i);
  if (addMatch?.[1]) {
    const body = addMatch[1].trim();
    const parts = body.split(/\s+by\s+/i);
    const title = (parts[0] ?? body).replace(/^["']|["']$/g, '').trim();
    const creator = parts[1]?.replace(/^["']|["']$/g, '').trim();
    const status = lower.startsWith('finished')
      ? 'finished'
      : lower.startsWith('reading')
      ? 'reading'
      : 'owned_unread';

    const created = await repo.createNode(uid, {
      type: 'document',
      mediaType: 'book',
      title,
      creator,
      region: 'Global & Tech',
      eraStartYear: 1900,
      eraEndYear: 2024,
      synopsis: creator ? `${title} by ${creator}.` : `Added via Ask Knowify.`,
      personal: { status, shelfLabel: 'Ask Knowify' },
    });

    const inverseOps: InverseOp[] = [{ op: 'delete_node', nodeId: created.id }];
    const defaultTopic = nodes.find((n) => n.type === 'topic');
    if (defaultTopic) {
      const edge = await repo.createEdge(uid, {
        sourceId: created.id,
        targetId: defaultTopic.id,
        relation: 'covers_topic',
      });
      inverseOps.push({ op: 'delete_edge', edgeId: edge.id });
    }

    const act = await repo.recordActivity(
      uid,
      `Ask Knowify added "${title}"`,
      'ask_knowify',
      inverseOps
    );

    return {
      reply: `Added "${title}" (${status.replace('_', ' ')}) and focused it in your atlas.`,
      viewCommand: {
        focusNodeId: created.id,
        highlightNodeIds: [created.id],
      },
      mutatedNodeIds: [created.id],
      activityId: act.id,
      engine: 'local_router',
    };
  }

  if (lower.includes('reset') || lower.includes('clear')) {
    return {
      reply: 'Reset all filters, highlights, and era windows.',
      viewCommand: { reset: true },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  if (lower.includes('gap') || lower.includes('blind spot') || lower.includes('bridge')) {
    const unreadOrWant = nodes
      .filter((n) => n.personal?.status === 'want_to_explore' || n.type === 'note')
      .map((n) => n.id);
    return {
      reply:
        'Your Timeline has a clear 800 to 1400 gap between Byzantium and Venetian trade — highlighting your reading notes and bridge books.',
      viewCommand: {
        lens: 'timeline',
        timelineGroupBy: 'region',
        timelineBarEntity: 'document',
        highlightNodeIds: unreadOrWant,
      },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  if (lower.includes('timeline')) {
    const barEntity = lower.includes('people') || lower.includes('author') || lower.includes('lifespan')
      ? 'person'
      : lower.includes('topic')
      ? 'topic'
      : 'document';
    const groupBy = lower.includes('topic')
      ? 'topic'
      : lower.includes('status')
      ? 'status'
      : 'region';
    const matches = lower.includes('history')
      ? nodes.filter((n) => n.region === 'Mediterranean' || n.region === 'Asia & Silk Road').map((n) => n.id)
      : undefined;

    return {
      reply: `Switched to Timeline showing ${barEntity}s grouped by ${groupBy}.`,
      viewCommand: {
        lens: 'timeline',
        timelineGroupBy: groupBy,
        timelineBarEntity: barEntity,
        highlightNodeIds: matches,
      },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  if (lower.includes('map') || lower.includes('world') || lower.includes('mediterranean')) {
    const eraWindow: [number, number] | undefined = lower.includes('ancient')
      ? [-800, 500]
      : lower.includes('modern')
      ? [1800, 2026]
      : undefined;
    return {
      reply: eraWindow
        ? `Opened World Map scrubbed to ${eraWindow[0]} – ${eraWindow[1]}.`
        : 'Crossfaded into the World Map view.',
      viewCommand: {
        lens: 'map',
        mapEraWindow: eraWindow ?? null,
      },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  if (lower.includes('taxonomy') || lower.includes('tree')) {
    return {
      reply: 'Switched to Topic Taxonomy view.',
      viewCommand: { lens: 'taxonomy' },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  if (lower.includes('scan') || lower.includes('capture') || lower.includes('bulk')) {
    return {
      reply: 'Opened the Bulk Capture Studio.',
      viewCommand: { lens: 'capture' },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  if (lower.includes('unread')) {
    return {
      reply: 'Filtered your atlas to books currently unread on your shelf.',
      viewCommand: { filterStatus: 'owned_unread' },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  // Fuzzy highlight match across titles and synopses
  const matching = nodes.filter(
    (n) =>
      n.title.toLowerCase().includes(lower) ||
      (n.synopsis ?? '').toLowerCase().includes(lower) ||
      (n.region ?? '').toLowerCase().includes(lower)
  );
  if (matching.length > 0) {
    return {
      reply: `Highlighted ${matching.length} matching pill${matching.length > 1 ? 's' : ''} for "${q}".`,
      viewCommand: {
        lens: 'graph',
        highlightNodeIds: matching.map((n) => n.id),
        focusNodeId: matching[0]?.id ?? null,
      },
      mutatedNodeIds: [],
      engine: 'local_router',
    };
  }

  return {
    reply: `Try commands like "Show people on Timeline", "Open World Map ancient", "Find blind spots", or "Add Sapiens by Yuval Noah Harari".`,
    mutatedNodeIds: [],
    engine: 'local_router',
  };
}
