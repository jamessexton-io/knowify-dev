import { useMemo, useState } from 'react';
import { KnowifyApiClient, signOutFirebase, type SessionCredentials } from '../api/client.ts';
import type { ThermalPaletteId } from '../pill-engine/index.ts';
import { PillWallHome } from '../wall/PillWallHome.tsx';
import { AtlasWorkspace } from './AtlasWorkspace.tsx';

export function App() {
  const [session, setSession] = useState<SessionCredentials | null>(null);
  const [palette, setPalette] = useState<ThermalPaletteId>('thermal');

  const api = useMemo(
    () => (session ? new KnowifyApiClient(session) : null),
    [session]
  );

  if (!session || !api) {
    return (
      <PillWallHome
        palette={palette}
        onPaletteChange={setPalette}
        onAuthenticate={(creds) => setSession(creds)}
      />
    );
  }

  return (
    <AtlasWorkspace
      api={api}
      initialPalette={palette}
      onPaletteChange={setPalette}
      onSignOut={() => {
        void signOutFirebase();
        setSession(null);
      }}
    />
  );
}
