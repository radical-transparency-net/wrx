import React, { useState } from 'react';
import { Terminal, Code2, Copy, Check, DownloadCloud, PackageCheck, Zap, ExternalLink } from 'lucide-react';
import { RT_SPEC_URL } from '../../../src/core/constants';

export default function UsageGuides() {
  const [activeTab, setActiveTab] = useState<'install' | 'cli' | 'script'>('install');
  const [copied, setCopied] = useState<boolean>(false);

  const installSnippet = `# 1. Install latest release tarball directly from GitHub Releases (Zero-NPM Registry)
bun add https://github.com/cedricdcc/wrx/releases/latest/download/wrx.tgz

# 2. Pin to a specific tagged release version
bun add https://github.com/cedricdcc/wrx/releases/download/v0.1.0/wrx-0.1.0.tgz

# 3. Alternative: Install directly from GitHub repository HEAD
bun add github:cedricdcc/wrx

# 4. Instant CLI execution without local installation
bunx wrx https://marineinfo.org/doc/person/38476`;

  const cliSnippet = `# 1. Extract RDF metadata from any URI (first-hit cascade)
bunx wrx https://marineinfo.org/doc/person/38476

# 2. Exhaustive 4-stage discovery (RT-P01 to RT-P08)
bunx wrx --all https://marineinfo.org/id/dataset/1447

# 3. Emit reified rtwl:WebLink & rtwl:TargetAttribute triples
bunx wrx --extend-links https://marineinfo.org/id/dataset/1447

# 4. Discover declared (RT-P01) & composed schema:hasPart profiles (RT-P02)
bunx wrx --profile --all https://marineinfo.org/id/dataset/90

# 5. Merge RDF + W3C PROV-O + rtwl:WebLinks into a Turtle file
bunx wrx --all --extend-links -p --output dataset.ttl https://marineinfo.org/doc/person/38476`;

  const scriptSnippet = `import {
  extractRDF,
  extractAllRDF,
  extractLinkRelations,
  renderLinkRelationsRtwlTurtle,
} from 'wrx';

// 1. Fast first-hit discovery (short-circuits at highest-priority hit)
const hit = await extractRDF('https://marineinfo.org/doc/person/38476', {
  timeout: 8000,
});

if (hit) {
  console.log('Discovery Source:', hit.source); // 'signposting-link-header'
  console.log('MIME Format:', hit.format);       // 'text/turtle'
  console.log('W3C PROV-O Graph:\\n', hit.provenance);
}

// 2. Exhaustive discovery + RT-P02 recursive profile composition
const overview = await extractAllRDF('https://marineinfo.org/doc/person/38476', {
  all: true,
  resolveProfiles: true,
});

console.log('Declared profiles:', overview.profileComposition?.declared);
console.log('Inferred profiles (RT-P02):', overview.profileComposition?.inferred);

// 3. Reified rtwl:WebLink Turtle output
const links = await extractLinkRelations('https://marineinfo.org/doc/person/38476');
console.log(renderLinkRelationsRtwlTurtle(links));`;

  const handleCopy = () => {
    const textToCopy =
      activeTab === 'install'
        ? installSnippet
        : activeTab === 'cli'
        ? cliSnippet
        : scriptSnippet;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section
      id="guides"
      style={{
        padding: '64px 0',
        borderTop: '1px solid var(--border-subtle)',
      }}
      aria-labelledby="guides-title"
    >
      <div className="container">
        {/* Header */}
        <div style={{ textAlign: 'center', maxWidth: '750px', margin: '0 auto 40px' }}>
          <span className="badge badge-violet" style={{ marginBottom: '10px' }}>
            Installation &amp; Integration
          </span>
          <h2
            id="guides-title"
            style={{
              fontSize: '2rem',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              marginBottom: '12px',
            }}
          >
            Installation &amp; Quickstart
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.98rem', lineHeight: 1.6 }}>
            Install <code className="text-mono" style={{ color: 'var(--accent-cyan)' }}>wrx</code> via GitHub Release tarballs or directly from GitHub, implementing the{' '}
            <a
              href={RT_SPEC_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent-cyan)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
            >
              <span>RT Linkset Usage Patterns</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>.
          </p>
        </div>

        {/* Guides Container */}
        <div className="glass-panel" style={{ padding: '24px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <div className="tabs-nav" role="tablist" aria-label="Usage Options">
              <button
                role="tab"
                id="guide-tab-install"
                aria-selected={activeTab === 'install'}
                aria-controls="guide-panel-install"
                onClick={() => setActiveTab('install')}
                className={`tab-btn ${activeTab === 'install' ? 'active' : ''}`}
              >
                <DownloadCloud size={14} aria-hidden="true" />
                <span>Install Release</span>
              </button>
              <button
                role="tab"
                id="guide-tab-cli"
                aria-selected={activeTab === 'cli'}
                aria-controls="guide-panel-cli"
                onClick={() => setActiveTab('cli')}
                className={`tab-btn ${activeTab === 'cli' ? 'active' : ''}`}
              >
                <Terminal size={14} aria-hidden="true" />
                <span>CLI Terminal</span>
              </button>
              <button
                role="tab"
                id="guide-tab-script"
                aria-selected={activeTab === 'script'}
                aria-controls="guide-panel-script"
                onClick={() => setActiveTab('script')}
                className={`tab-btn ${activeTab === 'script' ? 'active' : ''}`}
              >
                <Code2 size={14} aria-hidden="true" />
                <span>TypeScript SDK</span>
              </button>
            </div>

            <button
              onClick={handleCopy}
              className="btn-secondary"
              style={{ padding: '5px 12px', fontSize: '0.78rem' }}
              aria-label="Copy code block"
            >
              {copied ? (
                <>
                  <Check size={13} color="var(--accent-emerald)" aria-hidden="true" />
                  <span style={{ color: 'var(--accent-emerald)' }}>Copied!</span>
                </>
              ) : (
                <>
                  <Copy size={13} aria-hidden="true" />
                  <span>Copy Snippet</span>
                </>
              )}
            </button>
          </div>

          <div
            role="tabpanel"
            id={`guide-panel-${activeTab}`}
            aria-labelledby={`guide-tab-${activeTab}`}
            className="code-box"
            style={{ minHeight: '200px' }}
          >
            <pre style={{ margin: 0 }}>
              <code>
                {activeTab === 'install'
                  ? installSnippet
                  : activeTab === 'cli'
                  ? cliSnippet
                  : scriptSnippet}
              </code>
            </pre>
          </div>

          {activeTab === 'install' ? (
            <div style={{ marginTop: '20px' }}>
              <h4 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '10px' }}>
                GitHub Release Architecture (Zero-NPM Registry)
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '12px',
                }}
              >
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-cyan)', marginBottom: '4px' }}>
                    <PackageCheck size={14} aria-hidden="true" />
                    <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>Pure Bun Releases</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    Automated GitHub Action packages <code className="text-mono">.tgz</code> tarballs directly using <code className="text-mono">bun pm pack</code> on every version tag.
                  </div>
                </div>

                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-emerald)', marginBottom: '4px' }}>
                    <Zap size={14} aria-hidden="true" />
                    <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>Native TypeScript</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    Bun resolves and runs TypeScript source files natively with zero transpile ceremony.
                  </div>
                </div>

                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--accent-violet)', marginBottom: '4px' }}>
                    <Terminal size={14} aria-hidden="true" />
                    <span style={{ fontSize: '0.78rem', fontWeight: 600 }}>Bundled CLI Binary</span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem' }}>
                    Installs the executable <code className="text-mono">wrx</code> binary directly into <code className="text-mono">node_modules/.bin/wrx</code>.
                  </div>
                </div>
              </div>
            </div>
          ) : activeTab === 'cli' ? (
            <div style={{ marginTop: '20px' }}>
              <h4 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '10px' }}>
                CLI Command Flags &amp; Options
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '12px',
                }}
              >
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-cyan)', fontSize: '0.82rem' }}>--all</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Executes all 4 cascade stages exhaustively (RT-P01 to RT-P08).
                  </div>
                </div>
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-cyan)', fontSize: '0.82rem' }}>--extend-links</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Emits reified <code className="text-mono">rtwl:WebLink</code> and <code className="text-mono">rtwl:TargetAttribute</code> triples.
                  </div>
                </div>
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-cyan)', fontSize: '0.82rem' }}>--profile</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Reports declared (RT-P01) &amp; <code className="text-mono">schema:hasPart</code> inferred (RT-P02) profiles.
                  </div>
                </div>
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-cyan)', fontSize: '0.82rem' }}>-p / --output &lt;file&gt;</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Includes W3C PROV-O provenance and writes merged RDF to disk.
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div style={{ marginTop: '20px' }}>
              <h4 style={{ fontSize: '0.88rem', fontWeight: 600, color: 'var(--text-primary)', marginBottom: '10px' }}>
                Core API Function Signatures
              </h4>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                  gap: '12px',
                }}
              >
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-violet)', fontSize: '0.82rem' }}>extractRDF(uri, opts?)</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Returns <code className="text-mono">Promise&lt;ExtractedRDF | null&gt;</code> with the first valid match and PROV-O trace.
                  </div>
                </div>
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-violet)', fontSize: '0.82rem' }}>extractAllRDF(uri, opts?)</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Returns <code className="text-mono">Promise&lt;DiscoveryOverview&gt;</code> including <code className="text-mono">linkRelations</code> and <code className="text-mono">profileComposition</code>.
                  </div>
                </div>
                <div className="glass-card" style={{ padding: '12px 14px' }}>
                  <code className="text-mono" style={{ color: 'var(--accent-violet)', fontSize: '0.82rem' }}>renderLinkRelationsRtwlTurtle()</code>
                  <div style={{ color: 'var(--text-secondary)', fontSize: '0.78rem', marginTop: '4px' }}>
                    Serializes <code className="text-mono">extractLinkRelations(uri)</code> into spec-compliant <code className="text-mono">rtwl:WebLink</code> Turtle.
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
