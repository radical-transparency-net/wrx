import React from 'react';
import { GitFork, Sun, Moon, ExternalLink } from 'lucide-react';
import { useTheme } from '../services/theme';
import { RT_SITE_URL, RT_SPEC_URL } from '../../../src/core/constants';

export default function Navbar() {
  const { theme, toggleTheme } = useTheme();

  return (
    <header
      role="banner"
      style={{
        position: 'sticky',
        top: 0,
        zIndex: 100,
        background: 'var(--bg-surface)',
        borderBottom: '1px solid var(--border-subtle)',
      }}
    >
      <div
        className="container"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          height: '56px',
          gap: '12px',
        }}
      >
        {/* Brand */}
        <a
          href="#playground"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            textDecoration: 'none',
            color: 'var(--text-primary)',
          }}
          aria-label="wrx home"
        >
          <div
            style={{
              width: '26px',
              height: '26px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--text-primary)',
              color: 'var(--bg-canvas)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="6" cy="18" r="2.5" />
              <circle cx="12" cy="6" r="2.5" />
              <circle cx="18" cy="18" r="2.5" />
              <path d="M8 16.5L10.5 7.5" />
              <path d="M13.5 7.5l2.5 9" />
            </svg>
          </div>
          <span
            style={{
              fontSize: '1.15rem',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              fontFamily: 'var(--font-mono)',
            }}
          >
            wrx
          </span>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 600,
              padding: '1px 6px',
              borderRadius: 'var(--radius-xs)',
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border-subtle)',
              color: 'var(--text-muted)',
            }}
          >
            v0.1.0
          </span>
        </a>

        {/* Navigation links — Playground first */}
        <nav aria-label="Main Navigation" style={{ display: 'flex', alignItems: 'center', gap: '18px', flexWrap: 'wrap' }}>
          <a
            href="#playground"
            style={{
              color: 'var(--text-primary)',
              textDecoration: 'none',
              fontSize: '0.85rem',
              fontWeight: 600,
            }}
          >
            Playground Studio
          </a>
          <a
            href="#foundations"
            style={{
              color: 'var(--text-secondary)',
              textDecoration: 'none',
              fontSize: '0.85rem',
              fontWeight: 500,
            }}
          >
            Cascade Protocol
          </a>
          <a
            href="#guides"
            style={{
              color: 'var(--text-secondary)',
              textDecoration: 'none',
              fontSize: '0.85rem',
              fontWeight: 500,
            }}
          >
            CLI &amp; SDK
          </a>
          <a
            href={RT_SPEC_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: 'var(--accent-cyan)',
              textDecoration: 'none',
              fontSize: '0.83rem',
              fontWeight: 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>Linkset Spec</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
          <a
            href={RT_SITE_URL}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: 'var(--text-secondary)',
              textDecoration: 'none',
              fontSize: '0.83rem',
              fontWeight: 500,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
            }}
          >
            <span>Radical Transparency</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </nav>

        {/* Action buttons & Theme Toggle */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button
            onClick={toggleTheme}
            className="btn-ghost"
            style={{
              padding: '6px',
              borderRadius: 'var(--radius-xs)',
              color: 'var(--text-secondary)',
              border: '1px solid var(--border-subtle)',
            }}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
          >
            {theme === 'dark' ? (
              <Sun size={15} aria-hidden="true" />
            ) : (
              <Moon size={15} aria-hidden="true" />
            )}
          </button>

          <a
            href="https://github.com/cedricdcc/wrx"
            target="_blank"
            rel="noopener noreferrer"
            className="btn-secondary"
            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
            aria-label="GitHub Repository"
          >
            <GitFork size={13} aria-hidden="true" />
            <span>GitHub</span>
          </a>
        </div>
      </div>
    </header>
  );
}
