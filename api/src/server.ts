import cors from 'cors';
import express from 'express';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { authMiddleware } from './auth/middleware.js';
import { config } from './config.js';
import { createAtlasRouter } from './routes/atlas.js';
import { FirestoreRepository } from './storage/firestoreStore.js';
import { LocalJsonRepository } from './storage/localStore.js';
import type { GraphRepository } from './storage/types.js';

function initFirebaseIfNeeded(): void {
  if (config.storageMode !== 'firestore' && config.authMode !== 'firebase') return;
  if (getApps().length > 0) return;

  if (config.firebaseServiceAccountJson) {
    const serviceAccount = JSON.parse(config.firebaseServiceAccountJson);
    initializeApp({ credential: cert(serviceAccount) });
  } else {
    initializeApp({ projectId: config.googleCloudProject || undefined });
  }
}

export function createRepository(): GraphRepository {
  initFirebaseIfNeeded();
  if (config.storageMode === 'firestore') {
    return new FirestoreRepository(getFirestore());
  }
  return new LocalJsonRepository(config.localDataDir);
}

export function createApp(repo: GraphRepository = createRepository()): express.Express {
  const app = express();
  app.use(cors({ origin: config.corsOrigin === '*' ? true : config.corsOrigin }));
  app.use(express.json({ limit: '4mb' }));

  app.use('/api', (req, res, next) => {
    if (req.path === '/health') {
      next();
      return;
    }
    void authMiddleware(req, res, next);
  });

  app.use('/api', createAtlasRouter(repo));

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const msg = err instanceof Error ? err.message : 'Unexpected server error';
    res.status(500).json({ error: msg });
  });

  return app;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const app = createApp();
  app.listen(config.port, '::', () => {
    console.log(
      `knowify-api listening on port ${config.port} (storage=${config.storageMode}, auth=${config.authMode})`
    );
  });
}
