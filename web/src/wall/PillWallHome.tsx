import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, LogIn, UserPlus, X } from 'lucide-react';
import { Pill, PillStage, usePillCamera, type PillPose, type ThermalPaletteId } from '../pill-engine/index.ts';
import { PALETTES } from '../state/palettes.ts';
import { isFirebaseAuthConfigured, signInWithGoogleFirebase, type SessionCredentials } from '../api/client.ts';

type WallAuthMode = 'wall' | 'login' | 'signup';

interface WallSlot {
  id: string;
  row: number;
  col: number;
  role:
    | 'ambient'
    | 'brand'
    | 'login_trigger'
    | 'login_email'
    | 'login_pass'
    | 'login_google'
    | 'login_enter'
    | 'signup_trigger'
    | 'signup_header'
    | 'signup_back'
    | 'signup_name'
    | 'signup_email'
    | 'signup_seed'
    | 'signup_enter';
  label: string;
  baseW: number;
  baseZ: number;
  swatchIdx: number;
}

const LIVE_TOPICS = [
  'The Silk Roads', 'Constantinople', 'SPQR', 'Ada Lovelace', 'Samarkand',
  'Byzantium', 'Chip War', 'The Information', 'Shogun', 'Justinian I',
  'Meditations', 'Kyoto', 'Stoicism', 'Sapiens', 'Alexandria', 'Edo Japan',
  'Claude Shannon', 'Industrial Age', 'Dune', 'Baghdad 830', 'Venice',
  'Marcus Aurelius', 'Babbage Engine', 'Trade Routes', 'Florence', 'Printing Press',
  'Rome 44 BCE', 'Quantum Theory', 'Ottoman Empire', 'Alan Turing', 'Age of Sail',
  'Carthage', 'Geopolitics', 'Semiconductors', 'Persia', 'Renaissance',
  'Maps of Time', 'Enlightenment', 'Timbuktu', 'Tang Dynasty', 'Hagia Sophia',
  'Venetian Navy', 'House of Wisdom', 'Antikythera', 'Bell Labs', 'Marco Polo',
  'Feudal Kyoto', 'Library of Pergamum', 'Bronze Age', 'Information Theory',
];

const SEED_TOPICS = ['History & Empires', 'Computing & Silicon', 'Philosophy & Strategy'];

const TOTAL_ROWS = 9;
const COLS_PER_ROW = 14;

// Focal center of Sector 0: rows 3, 4, 5 around cols 4..6
// Focal center of Sector 1 (Sign up pan right): rows 3, 4, 5 around cols 10..11
const SPECIALS: Record<string, { role: WallSlot['role']; label: string; w: number; z: number }> = {
  '3-5': { role: 'brand', label: 'knowify.dev', w: 224, z: 54 },
  '4-4': { role: 'login_trigger', label: 'Log in', w: 146, z: 68 },
  '4-5': { role: 'login_email', label: 'The Silk Roads', w: 162, z: 24 },
  '4-6': { role: 'signup_trigger', label: 'Sign up', w: 152, z: 68 },
  '5-4': { role: 'login_pass', label: 'Constantinople', w: 154, z: 22 },
  '5-5': { role: 'login_google', label: 'Ada Lovelace', w: 148, z: 28 },
  '5-6': { role: 'login_enter', label: 'Chip War', w: 132, z: 20 },

  // Sector 1 (Sign Up cluster to the right on the exact same 3D tilted wall)
  '3-10': { role: 'signup_header', label: 'Claim your Me pill', w: 220, z: 56 },
  '3-11': { role: 'signup_back', label: 'Back', w: 112, z: 48 },
  '4-10': { role: 'signup_name', label: 'Samarkand', w: 148, z: 24 },
  '4-11': { role: 'signup_email', label: 'Byzantium', w: 148, z: 22 },
  '5-10': { role: 'signup_seed', label: 'Stoicism', w: 144, z: 20 },
  '5-11': { role: 'signup_enter', label: 'Launch Atlas', w: 168, z: 54 },
};

function createInitialWall(): WallSlot[] {
  const out: WallSlot[] = [];
  let cursor = 0;

  for (let r = 0; r < TOTAL_ROWS; r++) {
    for (let c = 0; c < COLS_PER_ROW; c++) {
      const key = `${r}-${c}`;
      const sp = SPECIALS[key];
      const label = sp?.label ?? LIVE_TOPICS[cursor++ % LIVE_TOPICS.length]!;
      // ~75% lush vibrant palette pills, ~25% deep obsidian carbon pills for contrast
      const seed = (r * 17 + c * 11) % 12;
      const swatchIdx = seed < 3 ? 0 : 1 + ((r * 3 + c * 5) % 7);
      const baseW = sp?.w ?? Math.max(98, Math.min(196, label.length * 8 + 42 + ((r + c) % 3) * 16));
      const baseZ = sp?.z ?? (((r * 23 + c * 37) % 78) - 42);
      out.push({
        id: `wall-${r}-${c}`,
        row: r,
        col: c,
        role: sp?.role ?? 'ambient',
        label,
        baseW,
        baseZ,
        swatchIdx,
      });
    }
  }
  return out;
}

interface PillWallInnerProps {
  palette: ThermalPaletteId;
  onPaletteChange: (p: ThermalPaletteId) => void;
  onAuthenticate: (creds: SessionCredentials) => void;
}

function PillWallInner({ palette, onPaletteChange, onAuthenticate }: PillWallInnerProps) {
  const camera = usePillCamera();
  const [mode, setMode] = useState<WallAuthMode>('wall');
  const [slots, setSlots] = useState<WallSlot[]>(() => createInitialWall());
  const [driftSec, setDriftSec] = useState(0);
  const [email, setEmail] = useState('james@knowify.dev');
  const [password, setPassword] = useState('••••••••••');
  const [displayName, setDisplayName] = useState('James');
  const [seedIdx, setSeedIdx] = useState(0);
  const [authError, setAuthError] = useState<string | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const pal = PALETTES[palette];
  const isCompactMobile = camera.viewport.width < 640;

  // Slow, hypnotic alternating horizontal row drift (smoothed to 60fps by PillStage springs)
  useEffect(() => {
    if (camera.reducedMotion) return;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      if (document.hidden) return;
      setDriftSec((performance.now() - t0) / 1000);
    }, 65);
    return () => window.clearInterval(id);
  }, [camera.reducedMotion]);

  // Subtle Google Trends live label swap every 4s on background ambient rows
  useEffect(() => {
    if (camera.reducedMotion) return;
    const timer = window.setInterval(() => {
      if (mode !== 'wall' || document.hidden) return;
      setSlots((prev) => {
        const ambients = prev.filter((s) => s.role === 'ambient');
        const pick = ambients[Math.floor(Math.random() * ambients.length)];
        if (!pick) return prev;
        const nextLabel = LIVE_TOPICS[Math.floor(Math.random() * LIVE_TOPICS.length)]!;
        const nextW = Math.max(98, Math.min(196, nextLabel.length * 8 + 42));
        return prev.map((s) => (s.id === pick.id ? { ...s, label: nextLabel, baseW: nextW } : s));
      });
    }, 4000);
    return () => window.clearInterval(timer);
  }, [mode, camera.reducedMotion]);

  // Escape cancels in-flight Login or Sign Up cleanly
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mode !== 'wall') {
        setMode('wall');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  // 3D spatial camera pan for Sign Up vs. Login focus
  useEffect(() => {
    if (mode === 'signup') {
      camera.panTo({ x: isCompactMobile ? 760 : 880, y: 0, z: 34 }, 'hero');
    } else if (mode === 'login') {
      const kbShift = camera.viewport.keyboardInset > 0 ? camera.viewport.keyboardInset * 0.35 : 0;
      camera.panTo({ x: 0, y: kbShift, z: 42 }, 'morph');
    } else {
      camera.panTo({ x: 0, y: 0, z: 0 }, 'hero');
    }
  }, [mode, isCompactMobile, camera.viewport.keyboardInset, camera]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      if (isFirebaseAuthConfigured()) {
        const creds = await signInWithGoogleFirebase();
        if (creds) {
          onAuthenticate(creds);
          return;
        }
      }
      onAuthenticate({ email: email.trim() || 'james@knowify.dev', displayName: displayName.trim() || 'James' });
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in failed');
    }
  };

  const handleEmailSubmit = () => {
    setAuthError(null);
    onAuthenticate({
      email: email.trim() || 'james@knowify.dev',
      displayName: displayName.trim() || email.split('@')[0] || 'James',
    });
  };

  // Full-bleed edge-to-edge horizontal rows that shift dynamically when Email/Password pills expand!
  const poses = useMemo(() => {
    const W = camera.viewport.width;
    const H = camera.viewport.height;
    const map = new Map<string, PillPose>();
    const gapX = 12;
    // Slightly tighter than H / TOTAL_ROWS so top and bottom rows bleed organically past viewport edges
    const rowH = Math.max(60, Math.min(82, (H + 90) / TOTAL_ROWS));
    const startY = H * 0.5 - ((TOTAL_ROWS - 1) * rowH) * 0.5;

    const widthFor = (s: WallSlot): number => {
      if (mode === 'login') {
        if (s.role === 'login_email') return isCompactMobile ? Math.min(W - 32, 340) : 316;
        if (s.role === 'login_pass') return isCompactMobile ? Math.min(W - 32, 340) : 254;
        if (s.role === 'login_google') return isCompactMobile ? Math.min((W - 44) * 0.52, 174) : 168;
        if (s.role === 'login_enter') return isCompactMobile ? Math.min((W - 44) * 0.48, 164) : 172;
        if (s.role === 'login_trigger') return 132;
      }
      if (mode === 'signup') {
        if (s.role === 'signup_name') return isCompactMobile ? Math.min(W - 32, 340) : 230;
        if (s.role === 'signup_email') return isCompactMobile ? Math.min(W - 32, 340) : 290;
        if (s.role === 'signup_seed') return 208;
        if (s.role === 'signup_enter') return 184;
        if (s.role === 'signup_header') return 226;
      }
      return s.baseW;
    };

    for (let r = 0; r < TOTAL_ROWS; r++) {
      const rowSlots = slots.filter((s) => s.row === r);
      const widths = rowSlots.map(widthFor);

      // Anchor column 5 dead-center horizontally so expanding pills in row 4 & 5 push BOTH left and right neighbors outward!
      const leftPrefixW = widths.slice(0, 5).reduce((acc, w) => acc + w + gapX, 0);
      const centerW = widths[5] ?? 150;
      const baseAnchorX = W * 0.5 - leftPrefixW - centerW * 0.5;

      // Slow alternating horizontal row drift (center auth rows pause smoothly when auth is active)
      const isInteractiveRow = r === 3 || r === 4 || r === 5;
      const dir = r % 2 === 0 ? 1 : -1;
      const speed = 0.16 + (r % 3) * 0.04;
      const amplitude = isInteractiveRow
        ? mode === 'wall'
          ? 24
          : 0
        : 155;
      const driftX = Math.sin(driftSec * speed + r * 1.15) * amplitude * dir;

      let cursorX = baseAnchorX + driftX + (r % 2 === 0 ? -18 : 22);
      const y = startY + r * rowH;

      rowSlots.forEach((s, idx) => {
        const w = widths[idx]!;
        const isLoginActive =
          mode === 'login' &&
          (s.role === 'login_trigger' ||
            s.role === 'login_email' ||
            s.role === 'login_pass' ||
            s.role === 'login_google' ||
            s.role === 'login_enter' ||
            s.role === 'brand');

        const isSignupActive =
          mode === 'signup' &&
          (s.role === 'signup_header' ||
            s.role === 'signup_back' ||
            s.role === 'signup_name' ||
            s.role === 'signup_email' ||
            s.role === 'signup_seed' ||
            s.role === 'signup_enter');

        const isForeground = isLoginActive || isSignupActive;
        const isReceded = (mode === 'login' && !isLoginActive) || (mode === 'signup' && !isSignupActive);
        const isHeroAnchor = s.role === 'login_trigger' || s.role === 'signup_trigger' || s.role === 'brand';

        let x = cursorX + w / 2;
        let finalY = y;

        // Compact mobile 3-row upper-third stack above iOS Safari keyboard
        if (isCompactMobile && mode === 'login' && isLoginActive) {
          const topBase = Math.max(96, H * 0.2);
          if (s.role === 'brand') { x = W * 0.34; finalY = topBase; }
          if (s.role === 'login_trigger') { x = W * 0.78; finalY = topBase; }
          if (s.role === 'login_email') { x = W * 0.5; finalY = topBase + 58; }
          if (s.role === 'login_pass') { x = W * 0.5; finalY = topBase + 114; }
          if (s.role === 'login_google') { x = W * 0.5 - w / 2 - 5; finalY = topBase + 170; }
          if (s.role === 'login_enter') { x = W * 0.5 + w / 2 + 5; finalY = topBase + 170; }
        }

        map.set(s.id, {
          x,
          y: finalY,
          z: isForeground ? 82 : isReceded ? -135 : s.baseZ,
          w,
          h: isForeground ? 54 : isHeroAnchor ? 52 : 44,
          opacity: isReceded ? 0.3 : 1,
          visible: true,
        });

        cursorX += w + gapX;
      });
    }

    return map;
  }, [slots, mode, driftSec, camera.viewport.width, camera.viewport.height, isCompactMobile]);

  const activeModeLabel =
    mode === 'login'
      ? 'Email and Password pills expanded in-row — press Esc or tap background to collapse'
      : mode === 'signup'
      ? 'Sign up sector — claim your Me node'
      : 'Click Log in or Sign up directly in the pill wall';

  return (
    <>
      {/* Minimal floating palette switcher */}
      <div
        style={{
          position: 'fixed',
          top: 14,
          right: 14,
          zIndex: 400,
          display: 'flex',
          gap: 4,
          padding: 4,
        }}
        className="hud-capsule"
      >
        {(['thermal', 'mineral', 'trends'] as ThermalPaletteId[]).map((pid) => (
          <button
            key={pid}
            type="button"
            className={`btn-pill ${palette === pid ? 'is-active' : ''}`}
            onClick={() => onPaletteChange(pid)}
          >
            {PALETTES[pid].label}
          </button>
        ))}
      </div>

      {slots.map((s) => {
        const pose = poses.get(s.id)!;
        const isReceded = (pose.opacity ?? 1) < 0.5;
        const isInteractiveRow = s.row === 3 || s.row === 4 || s.row === 5;
        const pillSpring = isInteractiveRow ? 'morph' : 'snappy';

        // Luminous Brand Pill
        if (s.role === 'brand') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={mode === 'wall' ? 1.0 : 0.6}
              spring="morph"
              swatch={pal.brand}
              onPress={() => setMode('wall')}
              ariaLabel="knowify.dev home"
            >
              <span className="type-dot" style={{ background: '#ffe49e', width: 8, height: 8 }} />
              <span style={{ fontWeight: 700, fontSize: 17, letterSpacing: '-0.025em' }}>knowify.dev</span>
            </Pill>
          );
        }

        // Unmistakable High-Contrast Log in Pill
        if (s.role === 'login_trigger') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={mode === 'login' ? 0.95 : 0.72}
              spring="morph"
              swatch={pal.cta}
              receded={isReceded}
              onPress={() => {
                const next = mode === 'login' ? 'wall' : 'login';
                setMode(next);
                if (next === 'login') {
                  window.setTimeout(() => emailInputRef.current?.focus(), 80);
                }
              }}
            >
              {mode === 'login' ? <X size={15} strokeWidth={2.5} /> : <LogIn size={15} strokeWidth={2.4} />}
              <span style={{ fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em' }}>
                {mode === 'login' ? 'Close' : 'Log in'}
              </span>
            </Pill>
          );
        }

        // Unmistakable Fiery Thermal Sign up Pill
        if (s.role === 'signup_trigger') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={mode === 'wall' ? 0.86 : 0}
              spring="morph"
              swatch={pal.accentCta}
              receded={isReceded}
              onPress={() => {
                setMode('signup');
                window.setTimeout(() => nameInputRef.current?.focus(), 240);
              }}
            >
              <UserPlus size={15} strokeWidth={2.4} />
              <span style={{ fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em' }}>Sign up</span>
            </Pill>
          );
        }

        // Polymorphic In-Row Login Pills (expand and push row neighbors!)
        if (mode === 'login' && s.role === 'login_email') {
          return (
            <Pill key={s.id} id={s.id} role="input" pose={pose} heat={0.85} spring="morph" swatch={pal.input}>
              <span className="mono" style={{ fontSize: 10, opacity: 0.72, textTransform: 'uppercase', color: '#ffd27d' }}>
                Email
              </span>
              <input
                ref={emailInputRef}
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleEmailSubmit()}
                placeholder="you@domain.com"
                className="pill-inline-input"
              />
            </Pill>
          );
        }

        if (mode === 'login' && s.role === 'login_pass') {
          return (
            <Pill key={s.id} id={s.id} role="input" pose={pose} heat={0.72} spring="morph" swatch={pal.input}>
              <span className="mono" style={{ fontSize: 10, opacity: 0.72, textTransform: 'uppercase', color: '#ffd27d' }}>
                Pass
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleEmailSubmit()}
                placeholder="Password"
                className="pill-inline-input"
              />
            </Pill>
          );
        }

        if (mode === 'login' && s.role === 'login_google') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={0.55}
              spring="morph"
              swatch={{ bg: 'linear-gradient(135deg, #21304f 0%, #141e33 100%)', fg: '#f4f8ff', border: 'rgba(148,186,255,0.52)' }}
              onPress={() => void handleGoogleSignIn()}
            >
              <span style={{ fontSize: 13, fontWeight: 600 }}>1-Click Google</span>
            </Pill>
          );
        }

        if (mode === 'login' && s.role === 'login_enter') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={1.0}
              spring="morph"
              swatch={pal.accentCta}
              onPress={handleEmailSubmit}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>Enter Atlas</span>
              <ArrowRight size={15} strokeWidth={2.5} />
            </Pill>
          );
        }

        // Polymorphic Sign Up Sector Pills
        if (mode === 'signup' && s.role === 'signup_header') {
          return (
            <Pill key={s.id} id={s.id} role="action" pose={pose} heat={0.9} spring="morph" swatch={pal.cta}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>Claim your Me pill</span>
            </Pill>
          );
        }

        if (mode === 'signup' && s.role === 'signup_back') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              spring="morph"
              swatch={{ bg: '#1b2232', fg: '#e6edf8', border: 'rgba(255,255,255,0.34)' }}
              onPress={() => setMode('wall')}
            >
              <ArrowLeft size={14} />
              <span style={{ fontSize: 13, fontWeight: 600 }}>Back</span>
            </Pill>
          );
        }

        if (mode === 'signup' && s.role === 'signup_name') {
          return (
            <Pill key={s.id} id={s.id} role="input" pose={pose} heat={0.75} spring="morph" swatch={pal.input}>
              <span className="mono" style={{ fontSize: 10, opacity: 0.72, textTransform: 'uppercase', color: '#ffd27d' }}>
                Name
              </span>
              <input
                ref={nameInputRef}
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="pill-inline-input"
              />
            </Pill>
          );
        }

        if (mode === 'signup' && s.role === 'signup_email') {
          return (
            <Pill key={s.id} id={s.id} role="input" pose={pose} heat={0.68} spring="morph" swatch={pal.input}>
              <span className="mono" style={{ fontSize: 10, opacity: 0.72, textTransform: 'uppercase', color: '#ffd27d' }}>
                Email
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handleEmailSubmit()}
                className="pill-inline-input"
              />
            </Pill>
          );
        }

        if (mode === 'signup' && s.role === 'signup_seed') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={0.5}
              spring="morph"
              swatch={pal.nodeSwatches.topic}
              onPress={() => setSeedIdx((i) => (i + 1) % SEED_TOPICS.length)}
            >
              <span className="mono" style={{ fontSize: 10, opacity: 0.75 }}>SEED</span>
              <span style={{ fontSize: 13, fontWeight: 600 }}>{SEED_TOPICS[seedIdx]}</span>
            </Pill>
          );
        }

        if (mode === 'signup' && s.role === 'signup_enter') {
          return (
            <Pill
              key={s.id}
              id={s.id}
              role="action"
              pose={pose}
              heat={1.0}
              spring="morph"
              swatch={pal.accentCta}
              onPress={handleEmailSubmit}
            >
              <span style={{ fontSize: 14, fontWeight: 700 }}>Launch Atlas</span>
              <ArrowRight size={15} strokeWidth={2.5} />
            </Pill>
          );
        }

        // Rich cohesive multi-colored wall pill (hoverable with subtle thermal catch!)
        const sw = pal.wallSwatches[s.swatchIdx % pal.wallSwatches.length]!;
        return (
          <Pill
            key={s.id}
            id={s.id}
            role="ambient"
            pose={pose}
            heat={0}
            spring={pillSpring}
            swatch={sw}
            receded={isReceded}
          >
            <span style={{ fontSize: 13, fontWeight: 600, letterSpacing: '-0.015em' }}>{s.label}</span>
          </Pill>
        );
      })}

      {/* Quiet bottom hint capsule */}
      <div
        className="hud-capsule"
        style={{
          position: 'fixed',
          bottom: 16,
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 400,
          padding: '7px 14px',
          fontSize: 12,
          color: authError ? 'var(--accent-red)' : 'var(--text-primary)',
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          maxWidth: '92vw',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        <span className="type-dot" style={{ background: authError ? 'var(--accent-red)' : pal.nodeDots.document }} />
        <span>{authError ?? activeModeLabel}</span>
      </div>
    </>
  );
}

export function PillWallHome(props: PillWallInnerProps) {
  return (
    <PillStage palette={props.palette} baseTiltX={13} baseTiltY={-5} tiltStrength={5.5}>
      <PillWallInner {...props} />
    </PillStage>
  );
}
