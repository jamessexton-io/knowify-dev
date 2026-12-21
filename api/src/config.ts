import 'dotenv/config';

export interface AppConfig {
  port: number;
  corsOrigin: string;
  storageMode: 'local' | 'firestore';
  localDataDir: string;
  authMode: 'dev' | 'firebase';
  allowedEmails: string[];
  googleCloudProject: string;
  firebaseServiceAccountJson: string;
  geminiApiKey: string;
  geminiModel: string;
  geminiUseVertex: boolean;
  geminiVertexLocation: string;
}

export const config: AppConfig = {
  port: Number(process.env.PORT ?? 8787),
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  storageMode: process.env.STORAGE_MODE === 'firestore' ? 'firestore' : 'local',
  localDataDir: process.env.LOCAL_DATA_DIR ?? '.local-data',
  authMode: process.env.AUTH_MODE === 'firebase' ? 'firebase' : 'dev',
  allowedEmails: (process.env.ALLOWED_EMAILS ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean),
  googleCloudProject: process.env.GOOGLE_CLOUD_PROJECT ?? '',
  firebaseServiceAccountJson: process.env.FIREBASE_SERVICE_ACCOUNT_JSON ?? '',
  geminiApiKey: process.env.GEMINI_API_KEY ?? '',
  geminiModel: process.env.GEMINI_MODEL ?? 'gemini-2.5-flash',
  geminiUseVertex: process.env.GEMINI_USE_VERTEX === 'true',
  geminiVertexLocation: process.env.GEMINI_VERTEX_LOCATION ?? 'us-central1',
};
