import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, Terminal, Copy, Check } from 'lucide-react';
import type { LogEvent } from '../../services/wrx-client';

interface MetricsBarProps {
  status: 'idle' | 'running' | 'success' | 'error';
  errorMessage?: string;
  matchedStage?: string;
  conceptualUri?: string;
  tripleCount: number;
  linkCount?: number;
  profileCount?: number;
  durationMs: number;
  currentUri?: string;
  liveLogs?: LogEvent[];
}

export default function MetricsBar({
  status,
  errorMessage,
  matchedStage,
  conceptualUri,
  tripleCount,
  linkCount = 0,
  profileCount = 0,
  durationMs,
  currentUri = '',
  liveLogs = [],
}: MetricsBarProps) {
  const [copiedCli, setCopiedCli] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);

  useEffect(() => {
    if (status !== 'running') {
      setElapsedMs(0);
      return;
    }
    const started = performance.now();
    const id = window.setInterval(() => {
      setElapsedMs(Math.round(performance.now() - started));
    }, 100);
    return () => window.clearInterval(id);
  }, [status]);

  if (status === 'idle') return null;

  if (status === 'running') {
    const recentLogs = liveLogs.slice(-3);
    const latest = recentLogs[recentLogs.length - 1];

    return (
      <div
        className="glass-card"
        style={{
          padding: '14px 18px',
          marginBottom: '20px',
          borderColor: 'var(--border-focus)',
        }}
        role="status"
        aria-live="polite"
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <Loader2
              size={16}
              className="animate-spin"
              color="var(--accent-cyan)"
              aria-hidden="true"
              style={{ flexShrink: 0 }}
            />
            <div style={{ fontSize: '0.86rem', fontWeight: 600, color: 'var(--text-primary)' }}>
              {latest ? latest.msg : 'Starting cascading discovery...'}
            </div>
          </div>

          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.75rem',
              color: 'var(--text-muted)',
              flexShrink: 0,
            }}
          >
            <span
              className="animate-pulse-dot"
              style={{
                width: '7px',
                height: '7px',
                borderRadius: '50%',
                background: 'var(--accent-cyan)',
                display: 'inline-block',
              }}
            />
            <span>{(elapsedMs / 1000).toFixed(1)}s</span>
            <span>·</span>
            <span>{liveLogs.length} fetch events</span>
          </div>
        </div>

        {recentLogs.length > 0 && (
          <div
            className="text-mono"
            style={{
              marginTop: '10px',
              paddingTop: '8px',
              borderTop: '1px solid var(--border-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '3px',
              fontSize: '0.74rem',
              color: 'var(--text-secondary)',
            }}
          >
            {recentLogs.map((ev, idx) => {
              const target = ev.url || ev.uri;
              return (
                <div
                  key={`${ev.time}-${idx}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                    opacity: idx === recentLogs.length - 1 ? 1 : 0.65,
                    overflow: 'hidden',
                  }}
                >
                  <span style={{ color: 'var(--accent-cyan)', flexShrink: 0 }}>
                    {ev.stage ? `[S${ev.stage}]` : '[WRX]'}
                  </span>
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {ev.msg}
                  </span>
                  {target && !ev.msg.includes(String(target)) && (
                    <span
                      style={{
                        color: 'var(--text-muted)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      ({String(target)})
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  if (status === 'error') {
    const isCorsLikely =
      !errorMessage ||
      errorMessage.toLowerCase().includes('cors') ||
      errorMessage.toLowerCase().includes('fetch') ||
      errorMessage.toLowerCase().includes('failed to fetch');

    const cliCommand = `bunx wrx ${currentUri || 'https://marineinfo.org/doc/person/38476'}`;

    const handleCopyCli = () => {
      navigator.clipboard.writeText(cliCommand);
      setCopiedCli(true);
      setTimeout(() => setCopiedCli(false), 2000);
    };

    return (
      <div
        className="glass-card"
        style={{
          padding: '16px 20px',
          marginBottom: '24px',
          borderLeft: '3px solid var(--accent-rose)',
          background: 'oklch(0.68 0.22 25 / 8%)',
        }}
        role="alert"
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', color: 'var(--accent-rose)', fontWeight: 600, fontSize: '0.9rem' }}>
          <AlertCircle size={16} aria-hidden="true" />
          <span>Client-Side Extraction Notice</span>
        </div>

        <p style={{ color: 'var(--text-secondary)', fontSize: '0.84rem', marginTop: '6px', lineHeight: 1.5 }}>
          {isCorsLikely
            ? 'Browser Cross-Origin Restriction (CORS): Browsers block cross-origin requests unless the target server sets permissive headers.'
            : errorMessage}
        </p>

        {/* Actionable Terminal Alternative */}
        <div
          style={{
            marginTop: '12px',
            padding: '10px 14px',
            background: 'var(--bg-code)',
            borderRadius: 'var(--radius-xs)',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
            <Terminal size={14} color="var(--accent-cyan)" aria-hidden="true" />
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              Run without browser CORS limits in your terminal:
            </span>
            <code className="text-mono" style={{ fontSize: '0.82rem', color: 'var(--accent-cyan)' }}>
              {cliCommand}
            </code>
          </div>

          <button
            onClick={handleCopyCli}
            className="btn-ghost"
            style={{ padding: '4px 8px', fontSize: '0.75rem' }}
            aria-label="Copy terminal command"
          >
            {copiedCli ? (
              <>
                <Check size={13} color="var(--accent-emerald)" aria-hidden="true" />
                <span style={{ color: 'var(--accent-emerald)' }}>Copied!</span>
              </>
            ) : (
              <>
                <Copy size={13} aria-hidden="true" />
                <span>Copy Command</span>
              </>
            )}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="glass-card"
      style={{
        padding: '12px 18px',
        marginBottom: '24px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: '12px',
      }}
      role="region"
      aria-label="Extraction Results Metrics"
    >
      {/* Left side: status & stage */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
        <span className="badge badge-emerald">
          <CheckCircle2 size={12} aria-hidden="true" />
          <span>200 OK</span>
        </span>

        {matchedStage && (
          <span className="badge badge-cyan" style={{ fontSize: '0.72rem' }}>
            {matchedStage}
          </span>
        )}

        {conceptualUri && (
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
            <span style={{ color: 'var(--text-muted)' }}>rel="self":</span>
            <a
              href={conceptualUri}
              target="_blank"
              rel="noopener noreferrer"
              className="text-mono"
              style={{
                color: 'var(--accent-violet)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
              }}
              title={`Resolved Conceptual Identity URI: ${conceptualUri}`}
            >
              <span>{conceptualUri.length > 45 ? conceptualUri.slice(0, 42) + '...' : conceptualUri}</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        )}
      </div>

      {/* Right side: counts & latency */}
      <div
        className="tabular-nums"
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '14px',
          fontSize: '0.82rem',
          flexWrap: 'wrap',
        }}
      >
        <div>
          <span style={{ color: 'var(--text-muted)' }}>Triples: </span>
          <strong style={{ color: 'var(--accent-cyan)' }}>{tripleCount}</strong>
        </div>
        <div style={{ color: 'var(--border-subtle)' }}>|</div>
        <div>
          <span style={{ color: 'var(--text-muted)' }}>WebLinks: </span>
          <strong style={{ color: 'var(--accent-emerald)' }}>{linkCount}</strong>
        </div>
        <div style={{ color: 'var(--border-subtle)' }}>|</div>
        <div>
          <span style={{ color: 'var(--text-muted)' }}>Profiles: </span>
          <strong style={{ color: 'var(--accent-violet)' }}>{profileCount}</strong>
        </div>
        <div style={{ color: 'var(--border-subtle)' }}>|</div>
        <div>
          <span style={{ color: 'var(--text-muted)' }}>Latency: </span>
          <strong style={{ color: 'var(--text-primary)' }}>{durationMs}ms</strong>
        </div>
      </div>
    </div>
  );
}
