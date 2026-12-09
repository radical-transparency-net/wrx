import React, { useMemo, useState } from 'react';
import { Terminal, Copy, Check, ChevronDown, ChevronUp } from 'lucide-react';
import type { LogEvent, PlaygroundExecutionResult } from '../../services/wrx-client';

interface CliPreviewProps {
  uri: string;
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
  status,
  liveLogs,
  resultData,
  errorMessage,
}: CliPreviewProps) {
  const [flagAll, setFlagAll] = useState(true);
  const [flagExtendLinks, setFlagExtendLinks] = useState(true);
  const [flagProfile, setFlagProfile] = useState(true);
  const [flagProvenance, setFlagProvenance] = useState(false);
  const [flagVerbose, setFlagVerbose] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [expandedStdout, setExpandedStdout] = useState(false);

  const trimmedUri = uri.trim() || 'https://marineinfo.org/doc/person/38476';

  const commandString = useMemo(() => {
    const flags: string[] = [];
    if (flagAll) flags.push('--all');
    if (flagExtendLinks) flags.push('--extend-links');
    if (flagProfile) flags.push('--profile');
    if (flagProvenance) flags.push('-p');
    if (flagVerbose) flags.push('-v');
    return `bunx wrx ${flags.length > 0 ? flags.join(' ') + ' ' : ''}${trimmedUri}`;
  }, [flagAll, flagExtendLinks, flagProfile, flagProvenance, flagVerbose, trimmedUri]);

  const logsToRender = useMemo(() => {
    const sourceLogs = resultData?.logs ?? liveLogs;
    return sourceLogs.filter((l) => flagVerbose || l.level.toLowerCase() !== 'debug');
  }, [resultData, liveLogs, flagVerbose]);

  const stdoutPreview = useMemo(() => {
    if (!resultData) return '';
    const chunks: string[] = [];

    if (flagProvenance) {
      if (resultData.turtleProv) {
        chunks.push(resultData.turtleProv.trim());
      }
      if (resultData.rtwlTurtle) {
        chunks.push(resultData.rtwlTurtle.trim());
      }
      if (resultData.rawRdfPayloads.length > 0) {
        chunks.push(
          resultData.rawRdfPayloads
            .slice(0, 1)
            .map((p) => p.content.trim())
            .join('\n\n')
        );
      }
      return chunks.filter(Boolean).join('\n\n');
    }

    const docs = flagAll
      ? resultData.rawRdfPayloads
      : resultData.rawRdfPayloads.slice(0, 1);

    for (const doc of docs) {
      if (doc.content.trim()) {
        chunks.push(doc.content.trim());
      }
    }

    if (flagExtendLinks && resultData.rtwlTurtle) {
      chunks.push(resultData.rtwlTurtle.trim());
    }

    return chunks.join('\n\n');
  }, [resultData, flagAll, flagExtendLinks, flagProvenance]);

  const handleCopy = () => {
    navigator.clipboard.writeText(commandString);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 1800);
  };

  if (status === 'idle') return null;

  const isTruncated = stdoutPreview.length > 1400 && !expandedStdout;
  const displayedStdout = isTruncated
    ? stdoutPreview.slice(0, 1400) + '\n# ... (truncated in preview — click Expand)'
    : stdoutPreview;

  const toggleFlags: Array<{
    label: string;
    active: boolean;
    onClick: () => void;
    hint: string;
  }> = [
    { label: '--all', active: flagAll, onClick: () => setFlagAll((v) => !v), hint: 'Exhaustive 4-stage scan' },
    { label: '--extend-links', active: flagExtendLinks, onClick: () => setFlagExtendLinks((v) => !v), hint: 'Emit rtwl:WebLink Turtle' },
    { label: '--profile', active: flagProfile, onClick: () => setFlagProfile((v) => !v), hint: 'RT-P01 & RT-P02 profiles' },
    { label: '-p / --provenance', active: flagProvenance, onClick: () => setFlagProvenance((v) => !v), hint: 'W3C PROV-O graph' },
    { label: '-v / --verbose', active: flagVerbose, onClick: () => setFlagVerbose((v) => !v), hint: 'Include DEBUG logs' },
  ];

  return (
    <div
      className="glass-panel"
      style={{
        marginBottom: '28px',
        overflow: 'hidden',
        border: '1px solid var(--border-subtle)',
      }}
      role="region"
      aria-label="CLI Execution Mockup"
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
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Terminal size={15} color="var(--accent-cyan)" aria-hidden="true" />
          <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            CLI Terminal Equivalent
          </span>
          <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
            Toggle flags to preview stderr logs &amp; stdout output
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
          {toggleFlags.map((f) => (
            <button
              key={f.label}
              type="button"
              onClick={f.onClick}
              title={f.hint}
              className="btn-ghost"
              style={{
                padding: '3px 8px',
                fontSize: '0.72rem',
                fontFamily: 'var(--font-mono)',
                borderRadius: 'var(--radius-xs)',
                background: f.active ? 'var(--accent-cyan-dim)' : 'transparent',
                color: f.active ? 'var(--accent-cyan)' : 'var(--text-muted)',
                border: '1px solid ' + (f.active ? 'var(--accent-cyan-border)' : 'var(--border-subtle)'),
              }}
              aria-pressed={f.active}
            >
              {f.label}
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
          onClick={handleCopy}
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
              <span>Copy</span>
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
          maxHeight: '340px',
          overflowY: 'auto',
        }}
      >
        {/* stderr logs */}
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

        {/* --profile summary log line */}
        {status === 'success' && flagProfile && resultData && (
          <div style={{ color: '#a1a1aa', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            <span>[{formatLogTime(Date.now())}] </span>
            <span style={{ color: '#34d399', fontWeight: 700 }}>INFO</span>
            <span>
              : Profiles discovered: {resultData.profiles.all.length} ({resultData.profiles.declared.length} declared,{' '}
              {resultData.profiles.inferred.length} inferred via RT-P02){' '}
            </span>
            <span style={{ color: '#71717a' }}>
              {JSON.stringify({
                declared: resultData.profiles.declared,
                inferred: resultData.profiles.inferred,
              })}
            </span>
          </div>
        )}

        {/* Running state indicator */}
        {status === 'running' && (
          <div style={{ color: '#38bdf8', marginTop: '4px' }}>
            &gt; Running 4-stage discovery cascade in browser...
          </div>
        )}

        {/* Error / CORS notice */}
        {status === 'error' && (
          <div style={{ marginTop: '6px' }}>
            <div style={{ color: '#f87171' }}>
              [BROWSER CORS] Cross-origin fetch blocked in browser sandbox ({errorMessage || 'CORS policy'}).
            </div>
            <div style={{ color: '#a1a1aa', marginTop: '6px' }}>
              Running the command above directly in Bun executes natively without CORS restrictions:
            </div>
            <div style={{ color: '#34d399', marginTop: '4px' }}>
              {`  1. HEAD preflight & Direct Content Negotiation (RT-P03) -> ${trimmedUri}\n  2. HTTP Link headers, RFC 9264 linksets (RT-P08) & cite-as PID fallback (RT-P04)\n  3. HTML signposting & embedded JSON-LD/Turtle scripts\n  4. /robots.txt -> sitemaps (<rs:ln>, RT-P06) & /.well-known/api-catalog (RT-P07)\n  5. RT-P02 recursive schema:hasPart profile resolution & rtwl:WebLink output`}
            </div>
          </div>
        )}

        {/* stdout section */}
        {status === 'success' && displayedStdout && (
          <div
            style={{
              marginTop: '10px',
              paddingTop: '10px',
              borderTop: '1px dashed rgba(255,255,255,0.14)',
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
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}
            >
              <span>stdout ({flagExtendLinks ? 'RDF + rtwl:WebLink Turtle' : 'Extracted RDF'})</span>
              {stdoutPreview.length > 1400 && (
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
            <pre style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#e4e4e7' }}>
              {displayedStdout}
            </pre>
          </div>
        )}
      </div>
    </div>
  );
}
