import React, { useState } from 'react';
import { Copy, Check, FileCode, ExternalLink } from 'lucide-react';

interface RdfTurtleViewProps {
  turtle: string;
  badgeLabel?: string;
  emptyMessage?: string;
  specUrl?: string;
}

export default function RdfTurtleView({
  turtle,
  badgeLabel = 'W3C PROV-O',
  emptyMessage = 'No provenance graph generated yet. Run an extraction to view the W3C PROV-O Turtle trace.',
  specUrl,
}: RdfTurtleViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(turtle);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (!turtle.trim()) {
    return (
      <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.86rem' }}>
        {emptyMessage}
      </div>
    );
  }

  return (
    <div>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '10px',
          gap: '10px',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <FileCode size={14} color="var(--accent-emerald)" aria-hidden="true" />
          <span className="badge badge-emerald" style={{ fontSize: '0.7rem' }}>
            {badgeLabel}
          </span>
          <span className="text-mono" style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
            text/turtle
          </span>
          {specUrl && (
            <a
              href={specUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                fontSize: '0.74rem',
                color: 'var(--accent-cyan)',
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '3px',
              }}
            >
              <span>Specification</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          )}
        </div>
        <button
          onClick={handleCopy}
          className="btn-secondary"
          style={{ padding: '5px 12px', fontSize: '0.78rem' }}
          aria-label="Copy Turtle content"
        >
          {copied ? (
            <>
              <Check size={13} color="var(--accent-emerald)" aria-hidden="true" />
              <span style={{ color: 'var(--accent-emerald)' }}>Copied!</span>
            </>
          ) : (
            <>
              <Copy size={13} aria-hidden="true" />
              <span>Copy Turtle</span>
            </>
          )}
        </button>
      </div>

      <div className="code-box" style={{ maxHeight: '460px', overflowY: 'auto' }}>
        <pre style={{ margin: 0 }}>
          <code>{turtle}</code>
        </pre>
      </div>
    </div>
  );
}
