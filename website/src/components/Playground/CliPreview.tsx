import React, { useMemo, useState } from 'react';
import { Terminal, Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';
import {
  buildCliCommand,
  type LogEvent,
  type PlaygroundCliFlags,
  type PlaygroundExecutionResult,
} from '../../services/wrx-client';

interface CliPreviewProps {
  uri: string;
  cliFlags: PlaygroundCliFlags;
  status: 'idle' | 'running' | 'success' | 'error';
  liveLogs: LogEvent[];
  resultData: PlaygroundExecutionResult | null;
  errorMessage?: string;
}

function formatLogTime(ts: number): string {
  try {
    return new Date(ts).toISOString().split('T')[1].slice(0, -1);
  } catch {
    return '00:00:00.000';
  }
}

function levelColor(level: string): string {
  switch (level.toLowerCase()) {
    case 'debug':
      return '#38bdf8';
    case 'info':
      return '#34d399';
    case 'warn':
      return '#fbbf24';
    case 'error':
      return '#f87171';
    default:
      return '#e4e4e7';
  }
}

export default function CliPreview({
  uri,
  cliFlags,
  status,
  liveLogs,
  resultData,
  errorMessage,
}: CliPreviewProps) {
  const [streamView, setStreamView] = useState<'combined' | 'stdout' | 'stderr'>('combined');
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [copiedStdout, setCopiedStdout] = useState(false);
  const [expandedStdout, setExpandedStdout] = useState(false);

  const trimmedUri = uri.trim() || 'https://marineinfo.org/doc/person/38476';
  const activeFlags = resultData?.cliFlags ?? cliFlags;

  const commandString = useMemo(
    () => buildCliCommand(trimmedUri, activeFlags),
    [trimmedUri, activeFlags]
  );

  const logsToRender = useMemo(() => {
    const sourceLogs = resultData?.logs ?? liveLogs;
    return sourceLogs.filter((l) => activeFlags.verbose || l.level.toLowerCase() !== 'debug');
  }, [resultData, liveLogs, activeFlags.verbose]);

  const stdoutPreview = resultData?.cliStdout ?? '';

  const handleCopyCommand = () => {
    navigator.clipboard.writeText(commandString);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  const handleCopyStdout = () => {
    if (!stdoutPreview) return;
    navigator.clipboard.writeText(stdoutPreview);
    setCopiedStdout(true);
    setTimeout(() => setCopiedStdout(false), 1800);
  };

  if (status === 'idle') return null;

  const isTruncated = stdoutPreview.length > 1800 && !expandedStdout;
  const displayedStdout = isTruncated
    ? stdoutPreview.slice(0, 1800) + '\n# ... (truncated in preview — click Expand)'
    : stdoutPreview;

  const activeFlagBadges = [
    activeFlags.all && '--all',
    activeFlags.profile && '--profile',
    activeFlags.provenance && '-p',
    activeFlags.extendLinks && '--extend-links',
    activeFlags.verbose && '-v',
  ].filter(Boolean) as string[];

  const showStderr = streamView === 'combined' || streamView === 'stderr';
  const showStdout = streamView === 'combined' || streamView === 'stdout';

  return (
    <div
      className="glass-panel"
      style={{
        marginBottom: '28px',
        overflow: 'hidden',
        border: '1px solid var(--border-subtle)',
      }}
      role="region"
      aria-label="CLI Execution Terminal Clone"
    >
      {/* Terminal Top Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '10px',
          padding: '10px 16px',
          background: 'var(--bg-subtle)',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          <Terminal size={15} color="var(--accent-cyan)" aria-hidden="true" />
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            CLI Terminal Clone
          </span>
          {activeFlagBadges.length > 0 ? (
            activeFlagBadges.map((flag) => (
              <span
                key={flag}
                className="text-mono badge badge-cyan"
                style={{ fontSize: '0.68rem', padding: '1px 6px' }}
              >
                {flag}
              </span>
            ))
          ) : (
            <span className="text-mono badge" style={{ fontSize: '0.68rem', padding: '1px 6px' }}>
              first-hit
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {(
            [
              { id: 'combined', label: 'Combined' },
              { id: 'stdout', label: 'stdout (RDF)' },
              { id: 'stderr', label: 'stderr (logs)' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setStreamView(mode.id)}
              className="btn-ghost text-mono"
              style={{
                padding: '3px 8px',
                fontSize: '0.71rem',
                borderRadius: 'var(--radius-xs)',
                background: streamView === mode.id ? 'var(--accent-cyan-dim)' : 'transparent',
                color: streamView === mode.id ? 'var(--accent-cyan)' : 'var(--text-muted)',
                border:
                  '1px solid ' +
                  (streamView === mode.id ? 'var(--accent-cyan-border)' : 'var(--border-subtle)'),
              }}
              aria-pressed={streamView === mode.id}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </div>

      {/* Command Prompt Strip */}
      <div
        style={{
          background: 'var(--bg-code)',
          padding: '10px 16px',
          borderBottom: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
        }}
      >
        <code
          className="text-mono"
          style={{
            fontSize: '0.8rem',
            color: '#f4f4f5',
            overflowX: 'auto',
            whiteSpace: 'nowrap',
          }}
        >
          <span style={{ color: '#38bdf8' }}>$ </span>
          {commandString}
        </code>
        <button
          type="button"
          onClick={handleCopyCommand}
          className="btn-ghost"
          style={{
            padding: '4px 8px',
            fontSize: '0.72rem',
            color: copiedCmd ? '#34d399' : '#e4e4e7',
            background: 'rgba(255,255,255,0.08)',
            flexShrink: 0,
          }}
          aria-label="Copy CLI command"
        >
          {copiedCmd ? (
            <>
              <Check size={12} aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy size={12} aria-hidden="true" />
              <span>Copy Cmd</span>
            </>
          )}
        </button>
      </div>

      {/* Terminal Output Body (stderr + stdout) */}
      <div
        className="text-mono"
        style={{
          background: 'var(--bg-code)',
          color: 'var(--bg-code-text)',
          padding: '14px 16px',
          fontSize: '0.76rem',
          lineHeight: 1.55,
          maxHeight: '420px',
          overflowY: 'auto',
        }}
      >
        {showStderr && (
          <div>
            <div style={{ color: '#71717a', fontSize: '0.7rem', marginBottom: '6px', letterSpacing: '0.04em' }}>
              stderr ({logsToRender.length} log line{logsToRender.length === 1 ? '' : 's'})
            </div>

            {logsToRender.map((ev, i) => {
              const meta: Record<string, unknown> = {};
              for (const [k, v] of Object.entries(ev)) {
                if (!['level', 'msg', 'time', 'v'].includes(k) && v !== undefined) {
                  meta[k] = v;
                }
              }
              const metaStr = Object.keys(meta).length > 0 ? ' ' + JSON.stringify(meta) : '';
              return (
                <div key={i} style={{ color: '#a1a1aa', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                  <span>[{formatLogTime(ev.time)}] </span>
                  <span style={{ color: levelColor(ev.level), fontWeight: 700 }}>
                    {ev.level.toUpperCase()}
                  </span>
                  <span>: {ev.msg}</span>
                  {metaStr && <span style={{ color: '#71717a' }}>{metaStr}</span>}
                </div>
              );
            })}

            {status === 'running' && (
              <div style={{ color: '#38bdf8', marginTop: '4px' }}>
                &gt; Executing {activeFlags.profile ? '--profile' : activeFlags.all ? '--all' : 'first-hit'} discovery in browser...
              </div>
            )}

            {status === 'error' && (
              <div style={{ marginTop: '6px' }}>
                <div style={{ color: '#f87171' }}>
                  [BROWSER CORS] Cross-origin fetch blocked in browser sandbox ({errorMessage || 'CORS policy'}).
                </div>
                <div style={{ color: '#a1a1aa', marginTop: '6px' }}>
                  Running the command above in Bun executes natively without CORS restrictions and pipes RDF to stdout:
                </div>
                <div style={{ color: '#34d399', marginTop: '4px', whiteSpace: 'pre-wrap' }}>
                  {`  Step 1: Direct Content Negotiation -> ${trimmedUri}\n  Step 2: HTTP Link Header, RFC 9264 Linksets & Cite-As PID Fallback\n  Step 3: HTML Signposting & Embedded RDF Scripts\n  Step 4: Domain /robots.txt, ResourceSync Sitemaps & api-catalog\n  Step 5: Recursive Profile Harvesting (schema:hasPart, prof:isProfileOf)`}
                </div>
              </div>
            )}
          </div>
        )}

        {showStdout && status === 'success' && (
          <div
            style={{
              marginTop: showStderr ? '12px' : 0,
              paddingTop: showStderr ? '10px' : 0,
              borderTop: showStderr ? '1px dashed rgba(255,255,255,0.14)' : 'none',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: '6px',
                color: '#71717a',
                fontSize: '0.7rem',
                letterSpacing: '0.04em',
              }}
            >
              <span>
                stdout (
                {stdoutPreview
                  ? `${stdoutPreview.length} bytes · valid RDF`
                  : 'empty — 0 bytes'}
                )
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {stdoutPreview && (
                  <button
                    type="button"
                    onClick={handleCopyStdout}
                    className="btn-ghost"
                    style={{ padding: '2px 6px', fontSize: '0.7rem', color: copiedStdout ? '#34d399' : '#a1a1aa' }}
                  >
                    {copiedStdout ? 'Copied stdout' : 'Copy stdout'}
                  </button>
                )}
                {stdoutPreview.length > 1800 && (
                  <button
                    type="button"
                    onClick={() => setExpandedStdout((v) => !v)}
                    className="btn-ghost"
                    style={{ padding: '2px 6px', fontSize: '0.7rem', color: '#38bdf8' }}
                  >
                    {expandedStdout ? (
                      <>
                        <ChevronUp size={12} aria-hidden="true" />
                        <span>Collapse</span>
                      </>
                    ) : (
                      <>
                        <ChevronDown size={12} aria-hidden="true" />
                        <span>Expand ({stdoutPreview.length} chars)</span>
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
            {displayedStdout ? (
              <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#e4e4e7' }}>
                {displayedStdout}
              </pre>
            ) : (
              <div style={{ color: '#71717a', fontStyle: 'italic' }}>
                (stdout is empty — all warnings are emitted on stderr)
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
