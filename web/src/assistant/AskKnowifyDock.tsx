import { useRef, useState } from 'react';
import { Mic, RotateCcw, Send, Square, X } from 'lucide-react';
import type { KnowifyApiClient } from '../api/client.ts';
import type { AtlasSnapshot, ViewCommand } from '../state/types.ts';

/**
 * Clean transport seam so v1.1 can plug in Gemini Live bidirectional streaming
 * without changing AskKnowifyDock or tool handlers.
 */
export interface VoiceTransport {
  start(): Promise<void>;
  stop(): Promise<Blob | null>;
}

class PushToTalkTransport implements VoiceTransport {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private stream: MediaStream | null = null;

  async start(): Promise<void> {
    this.chunks = [];
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    this.recorder = new MediaRecorder(this.stream);
    this.recorder.ondataavailable = (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    };
    this.recorder.start();
  }

  stop(): Promise<Blob | null> {
    return new Promise((resolve) => {
      const rec = this.recorder;
      if (!rec || rec.state === 'inactive') {
        this.cleanup();
        resolve(null);
        return;
      }
      rec.onstop = () => {
        const blob = new Blob(this.chunks, { type: rec.mimeType || 'audio/webm' });
        this.cleanup();
        resolve(blob);
      };
      rec.stop();
    });
  }

  private cleanup(): void {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.recorder = null;
  }
}

const STARTER_COMMANDS = [
  'Show people lifespans on Timeline',
  'Find blind spots',
  'Open World Map ancient',
  'Add Sapiens by Yuval Noah Harari',
];

interface AskKnowifyDockProps {
  api: KnowifyApiClient;
  onViewCommand: (cmd: ViewCommand) => void;
  onSnapshotUpdate: (snapshot: AtlasSnapshot, activitySummary?: string, activityId?: string) => void;
  onUndo: () => void;
  canUndo: boolean;
  lastToast: string | null;
}

export function AskKnowifyDock({
  api,
  onViewCommand,
  onSnapshotUpdate,
  onUndo,
  canUndo,
  lastToast,
}: AskKnowifyDockProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [speakReplies, setSpeakReplies] = useState(false);
  const transportRef = useRef<VoiceTransport>(new PushToTalkTransport());

  const runPrompt = async (params: { text?: string; audioBlob?: Blob }) => {
    setBusy(true);
    try {
      const res = await api.askKnowify(params);
      setReply(res.transcript ? `"${res.transcript}" — ${res.reply}` : res.reply);
      if (res.snapshot) {
        onSnapshotUpdate(res.snapshot, res.reply, res.activityId);
      }
      if (res.viewCommand) {
        onViewCommand(res.viewCommand);
      }
      if (speakReplies && typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(new SpeechSynthesisUtterance(res.reply));
      }
    } catch (err) {
      setReply(err instanceof Error ? err.message : 'Ask Knowify failed');
    } finally {
      setBusy(false);
    }
  };

  const toggleVoice = async () => {
    if (recording) {
      setRecording(false);
      const blob = await transportRef.current.stop();
      if (blob) await runPrompt({ audioBlob: blob });
    } else {
      try {
        await transportRef.current.start();
        setOpen(true);
        setRecording(true);
      } catch {
        setReply('Microphone access unavailable — type a command below instead.');
        setOpen(true);
      }
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 14,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 380,
        width: 'min(640px, calc(100vw - 24px))',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
        pointerEvents: 'none',
      }}
    >
      {/* Expanded Ask Knowify Command Card */}
      {open && (
        <div
          className="hud-panel"
          style={{
            width: '100%',
            padding: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            pointerEvents: 'auto',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span
                className="type-dot"
                style={{ background: recording ? 'var(--accent-red)' : 'var(--accent-warm)' }}
              />
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {recording ? 'Listening...' : 'Ask Knowify'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                className={`btn-pill ${speakReplies ? 'is-active' : ''}`}
                onClick={() => setSpeakReplies((s) => !s)}
                style={{ fontSize: 11 }}
              >
                {speakReplies ? 'Spoken Replies: On' : 'Spoken Replies: Off'}
              </button>
              <button type="button" className="btn-pill" onClick={() => setOpen(false)} aria-label="Collapse Ask Knowify">
                <X size={14} />
              </button>
            </div>
          </div>

          {reply && (
            <div
              style={{
                fontSize: 12,
                lineHeight: 1.45,
                color: 'var(--text-primary)',
                padding: '8px 11px',
                borderRadius: 12,
                background: 'rgba(255,255,255,0.04)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              {reply}
            </div>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {STARTER_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                className="btn-pill"
                style={{ borderColor: 'var(--border-subtle)', fontSize: 11 }}
                disabled={busy}
                onClick={() => void runPrompt({ text: cmd })}
              >
                {cmd}
              </button>
            ))}
          </div>

          <form
            style={{ display: 'flex', gap: 8, alignItems: 'center' }}
            onSubmit={(e) => {
              e.preventDefault();
              if (!input.trim() || busy) return;
              const q = input;
              setInput('');
              void runPrompt({ text: q });
            }}
          >
            <button
              type="button"
              className="btn-pill"
              style={{
                borderColor: recording ? 'var(--accent-red)' : 'var(--border-subtle)',
                color: recording ? 'var(--accent-red)' : 'var(--text-primary)',
                minHeight: 40,
              }}
              onClick={() => void toggleVoice()}
              aria-label={recording ? 'Stop recording' : 'Push to talk'}
            >
              {recording ? <Square size={14} /> : <Mic size={14} />}
            </button>
            <input
              type="text"
              className="field-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Add a book, ask for blind spots, or reshape any visualisation..."
              style={{ fontSize: 14, flex: 1 }}
            />
            <button type="submit" className="btn-cta" disabled={busy || !input.trim()} style={{ minHeight: 40 }}>
              <Send size={13} />
            </button>
          </form>
        </div>
      )}

      {/* Compact Always-Available Pill Bar */}
      <div
        className="hud-capsule"
        style={{
          padding: 5,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          pointerEvents: 'auto',
        }}
      >
        <button
          type="button"
          className="btn-cta"
          onClick={() => setOpen((o) => !o)}
          style={{ padding: '7px 15px', fontSize: 12 }}
        >
          <Mic size={13} />
          <span>Ask Knowify</span>
        </button>

        {lastToast && (
          <span
            style={{
              fontSize: 11,
              color: 'var(--text-secondary)',
              padding: '0 6px',
              maxWidth: 230,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {lastToast}
          </span>
        )}

        {canUndo && (
          <button
            type="button"
            className="btn-pill"
            style={{ color: 'var(--accent-warm)' }}
            onClick={onUndo}
          >
            <RotateCcw size={12} />
            <span>Undo</span>
          </button>
        )}
      </div>
    </div>
  );
}
