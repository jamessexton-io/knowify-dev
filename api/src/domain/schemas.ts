import { z } from 'zod';

export const NodeTypeSchema = z.enum([
  'me',
  'topic',
  'person',
  'place',
  'document',
  'note',
]);
export type NodeType = z.infer<typeof NodeTypeSchema>;

export const MediaTypeSchema = z.enum([
  'book',
  'film',
  'article',
  'podcast',
  'paper',
]);
export type MediaType = z.infer<typeof MediaTypeSchema>;

export const ReadingStatusSchema = z.enum([
  'owned_unread',
  'reading',
  'finished',
  'want_to_explore',
]);
export type ReadingStatus = z.infer<typeof ReadingStatusSchema>;

export const EdgeRelationSchema = z.enum([
  'authored_by',
  'set_in',
  'lived_in',
  'covers_topic',
  'about_person',
  'related_to',
  'personal_note_on',
]);
export type EdgeRelation = z.infer<typeof EdgeRelationSchema>;

export const PersonalStateSchema = z.object({
  status: ReadingStatusSchema.optional(),
  rating: z.number().int().min(1).max(5).optional(),
  dateFinished: z.string().max(40).optional(),
  shelfLabel: z.string().max(80).optional(),
  notes: z.string().max(4000).optional(),
});
export type PersonalState = z.infer<typeof PersonalStateSchema>;

export const KnowledgeNodeSchema = z.object({
  id: z.string().min(1).max(120),
  type: NodeTypeSchema,
  title: z.string().min(1).max(200),
  subtitle: z.string().max(240).optional(),
  synopsis: z.string().max(4000).optional(),
  // Topic hierarchy (single parent for clean default taxonomy)
  parentId: z.string().max(120).nullable().optional(),
  // Document canonical metadata
  mediaType: MediaTypeSchema.optional(),
  creator: z.string().max(200).optional(),
  isbn: z.string().max(40).optional(),
  url: z.string().max(1000).optional(),
  publishedYear: z.number().int().min(-5000).max(2200).optional(),
  // Timeline span metadata (books: era covered; people: lifespan; topics: historical span)
  eraStartYear: z.number().int().min(-100000).max(2200).optional(),
  eraEndYear: z.number().int().min(-100000).max(2200).optional(),
  // Geographic metadata
  region: z.string().max(100).optional(),
  geoType: z.enum(['continent', 'country', 'region', 'city']).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  // Person metadata
  nationality: z.string().max(100).optional(),
  // Separated personal state (status, rating, shelf, personal takeaways)
  personal: PersonalStateSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type KnowledgeNode = z.infer<typeof KnowledgeNodeSchema>;

export const CreateNodeInputSchema = KnowledgeNodeSchema.omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  id: z.string().min(1).max(120).optional(),
});
export type CreateNodeInput = z.infer<typeof CreateNodeInputSchema>;

export const UpdateNodeInputSchema = CreateNodeInputSchema.partial();
export type UpdateNodeInput = z.infer<typeof UpdateNodeInputSchema>;

export const KnowledgeEdgeSchema = z.object({
  id: z.string().min(1).max(120),
  sourceId: z.string().min(1).max(120),
  targetId: z.string().min(1).max(120),
  relation: EdgeRelationSchema,
  label: z.string().max(80).optional(),
  createdAt: z.string(),
});
export type KnowledgeEdge = z.infer<typeof KnowledgeEdgeSchema>;

export const CreateEdgeInputSchema = KnowledgeEdgeSchema.omit({
  id: true,
  createdAt: true,
});
export type CreateEdgeInput = z.infer<typeof CreateEdgeInputSchema>;

export const ScanCandidateSchema = z.object({
  tempId: z.string(),
  title: z.string().min(1),
  creator: z.string().optional(),
  mediaType: MediaTypeSchema.default('book'),
  confidence: z.enum(['high', 'medium', 'low']),
  frameHint: z.string().optional(),
  duplicateOfNodeId: z.string().nullable().optional(),
  eraStartYear: z.number().int().optional(),
  eraEndYear: z.number().int().optional(),
  publishedYear: z.number().int().optional(),
  region: z.string().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  synopsis: z.string().optional(),
  suggestedTopics: z.array(z.string()).default([]),
  suggestedPeople: z.array(z.string()).default([]),
  suggestedPlaces: z.array(z.string()).default([]),
});
export type ScanCandidate = z.infer<typeof ScanCandidateSchema>;

export const ScanSessionSchema = z.object({
  id: z.string(),
  shelfLabel: z.string().optional(),
  sourceType: z.enum(['video', 'photo', 'batch_text']),
  status: z.enum(['pending_review', 'committed']),
  candidates: z.array(ScanCandidateSchema),
  createdAt: z.string(),
});
export type ScanSession = z.infer<typeof ScanSessionSchema>;

export const InverseOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('delete_node'), nodeId: z.string() }),
  z.object({ op: z.literal('restore_node'), node: KnowledgeNodeSchema }),
  z.object({ op: z.literal('delete_edge'), edgeId: z.string() }),
  z.object({ op: z.literal('restore_edge'), edge: KnowledgeEdgeSchema }),
]);
export type InverseOp = z.infer<typeof InverseOpSchema>;

export const ActivityEntrySchema = z.object({
  id: z.string(),
  summary: z.string(),
  source: z.enum(['manual', 'scan', 'ask_knowify', 'bulk_drop']),
  inverseOps: z.array(InverseOpSchema),
  createdAt: z.string(),
  undoneAt: z.string().nullable().optional(),
});
export type ActivityEntry = z.infer<typeof ActivityEntrySchema>;

export const UserProfileSchema = z.object({
  uid: z.string(),
  email: z.string(),
  displayName: z.string(),
  rootMeNodeId: z.string(),
  palette: z.enum(['thermal', 'mineral', 'trends']).default('thermal'),
  createdAt: z.string(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const ViewCommandSchema = z.object({
  lens: z.enum(['graph', 'timeline', 'taxonomy', 'map', 'capture']).optional(),
  filterTypes: z.array(NodeTypeSchema).optional(),
  filterStatus: z.enum(['all', 'owned_unread', 'reading', 'finished', 'want_to_explore']).optional(),
  timelineGroupBy: z.enum(['region', 'topic', 'status', 'creator']).optional(),
  timelineBarEntity: z.enum(['document', 'person', 'topic', 'place']).optional(),
  mapEraWindow: z.tuple([z.number(), z.number()]).nullable().optional(),
  focusNodeId: z.string().nullable().optional(),
  highlightNodeIds: z.array(z.string()).optional(),
  searchQuery: z.string().optional(),
  reset: z.boolean().optional(),
});
export type ViewCommand = z.infer<typeof ViewCommandSchema>;
