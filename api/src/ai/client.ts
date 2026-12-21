import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

let cachedClient: GoogleGenAI | null | undefined;

export function getGeminiClient(): GoogleGenAI | null {
  if (cachedClient !== undefined) return cachedClient;

  if (config.geminiUseVertex && config.googleCloudProject) {
    cachedClient = new GoogleGenAI({
      vertexai: true,
      project: config.googleCloudProject,
      location: config.geminiVertexLocation,
    });
    return cachedClient;
  }

  if (config.geminiApiKey) {
    cachedClient = new GoogleGenAI({ apiKey: config.geminiApiKey });
    return cachedClient;
  }

  cachedClient = null;
  return null;
}

export function hasLiveGemini(): boolean {
  return getGeminiClient() !== null;
}
