import React, { useState } from 'react';
import { Network, Shield, Compass, FileText, ExternalLink } from 'lucide-react';
import { RT_PATTERNS, RT_SITE_URL, RT_SPEC_URL } from '../../../src/core/constants';

export default function Concepts() {
  const [activeStage, setActiveStage] = useState<number>(1);

  const stages = [
    {
      num: 1,
      name: 'Direct Content Negotiation (RT-P03)',
      standard: 'RFC 9110 §12 / RT-P03',
      specUrl: RT_PATTERNS.P03,
      desc: 'Proactively transmits Accept headers prioritizing structured RDF representations (text/turtle, application/ld+json, application/rdf+xml, application/n-quads, application/trig, text/n3).',
      example: `GET /doc/person/38476 HTTP/1.1
Accept: text/turtle, application/ld+json, application/rdf+xml, text/html;q=0.9
Host: marineinfo.org`,
      badge: 'badge-violet',
    },
    {
      num: 2,
      name: 'HTTP Link Headers, Linksets & PID Fallback (RT-P01/P02/P04/P08)',
      standard: 'RFC 8288 / RFC 9264',
      specUrl: RT_PATTERNS.P01,
      desc: 'Inspects HTTP Link headers and RFC 9264 linkset documents (including RT-P08 rel="item" split linksets), resolves RT-P02 schema:hasPart profile chains, and falls back to RT-P04 rel="cite-as" PIDs.',
      example: `HTTP/1.1 200 OK
Link: <https://marineinfo.org/id/person/38476>; rel="self"
Link: <https://marineinfo.org/id/person/38476.ls.json>; rel="linkset"; type="application/linkset+json"
Link: <https://marineinfo.org/profiles/person>; rel="profile"`,
      badge: 'badge-cyan',
    },
    {
      num: 3,
      name: 'HTML Signposting & Embedded RDF Scripts',
      standard: 'W3C HTML5 & FAIR Signposting',
      specUrl: RT_PATTERNS.P04,
      desc: 'Parses landing page HTML for <link rel="describedby|alternate|linkset"> tags and embedded <script type="application/ld+json"> or Turtle blocks without evaluating client-side JavaScript.',
      example: `<link rel="describedby" href="https://marineinfo.org/id/person/38476.ttl" type="text/turtle" />
<script type="application/ld+json">
{ "@context": "https://schema.org", "@type": "Person", "name": "Jane Doe" }
</script>`,
      badge: 'badge-emerald',
    },
    {
      num: 4,
      name: 'Domain Sitemaps, ResourceSync & API Catalog (RT-P06/P07)',
      standard: 'RFC 9309 / RFC 9727 / RT-P06 & RT-P07',
      specUrl: RT_PATTERNS.P07,
      desc: 'Discovers sitemaps in robots.txt, parses ResourceSync <rs:ln> and <xhtml:link> relations in <urlset> and <sitemapindex>, and inspects /.well-known/api-catalog endpoints.',
      example: `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
              xmlns:rs="http://www.openarchives.org/rs/terms/">
  <sitemap>
    <loc>https://marineinfo.org/sitemaps/dataset-sitemap.xml</loc>
    <rs:ln rel="api-catalog" href="https://marineinfo.org/.well-known/api-catalog" />
  </sitemap>
</sitemapindex>`,
      badge: 'badge-amber',
    },
  ];

  return (
    <section
      id="foundations"
      style={{
        padding: '72px 0',
        borderTop: '1px solid var(--border-subtle)',
      }}
      aria-labelledby="foundations-title"
    >
      <div className="container">
        {/* Section title */}
        <div style={{ textAlign: 'center', maxWidth: '760px', margin: '0 auto 48px' }}>
          <span className="badge badge-cyan" style={{ marginBottom: '12px' }}>
            Cascade Architecture
          </span>
          <h2
            id="foundations-title"
            style={{
              fontSize: '2.2rem',
              fontWeight: 800,
              letterSpacing: '-0.03em',
              marginBottom: '14px',
            }}
          >
            Protocol-Grounded Discovery
          </h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '1.02rem', lineHeight: 1.6 }}>
            <code className="text-mono" style={{ color: 'var(--accent-cyan)', margin: '0 4px' }}>wrx</code>
            is the reference extraction &amp; linkset-inspection tool for the{' '}
            <a
              href={RT_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent-cyan)', textDecoration: 'none' }}
            >
              Radical Transparency Network
            </a>
            , strictly adhering to{' '}
            <a
              href={RT_SPEC_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'var(--accent-cyan)', textDecoration: 'none' }}
            >
              Linkset Usage Patterns (RT-P01 to RT-P10)
            </a>
            .
          </p>
        </div>

        {/* 4 Pillars Bento Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
            gap: '20px',
            marginBottom: '48px',
          }}
        >
          {/* Pillar 1: Radical Transparency */}
          <div className="glass-card" style={{ padding: '24px', borderTop: '2px solid var(--accent-cyan)' }}>
            <div style={{ color: 'var(--accent-cyan)', marginBottom: '12px' }}>
              <Compass size={20} aria-hidden="true" />
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '8px' }}>
              Radical Transparency (RT-P01–P10)
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: '10px' }}>
              Implements the Declare layer: explicit <code className="text-mono">rel="profile"</code> declarations,
              recursive <code className="text-mono">RT-P02</code> <code className="text-mono">schema:hasPart</code> composition,
              and <code className="text-mono">RT-P06/P07</code> host-wide discovery.
            </p>
            <a
              href={RT_SPEC_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '0.8rem', color: 'var(--accent-cyan)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>Read the Specification</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>

          {/* Pillar 2: rtwl Reification */}
          <div className="glass-card" style={{ padding: '24px', borderTop: '2px solid var(--accent-emerald)' }}>
            <div style={{ color: 'var(--accent-emerald)', marginBottom: '12px' }}>
              <Network size={20} aria-hidden="true" />
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '8px' }}>
              <code className="text-mono" style={{ fontSize: '0.95rem' }}>rtwl:</code> WebLink Triples
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: '10px' }}>
              Observed links are lifted losslessly into <code className="text-mono">rtwl:WebLink</code> and{' '}
              <code className="text-mono">rtwl:TargetAttribute</code> triples without collapsing target attributes or inventing ad-hoc predicates.
            </p>
            <a
              href={RT_PATTERNS.MAPPING_RDF}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '0.8rem', color: 'var(--accent-emerald)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>Mapping Linksets to RDF Triples</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>

          {/* Pillar 3: RT-P03 / RT-P04 Identity */}
          <div className="glass-card" style={{ padding: '24px', borderTop: '2px solid var(--accent-violet)' }}>
            <div style={{ color: 'var(--accent-violet)', marginBottom: '12px' }}>
              <FileText size={20} aria-hidden="true" />
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '8px' }}>
              Conceptual Identity (<code className="text-mono" style={{ fontSize: '0.85rem' }}>rel="self"</code> &amp; <code className="text-mono" style={{ fontSize: '0.85rem' }}>cite-as</code>)
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: '10px' }}>
              Separates representation variants from conceptual entity URIs via <code className="text-mono">rel="self"</code> (<code className="text-mono">RT-P03</code>) and recovers metadata from persistent IDs via <code className="text-mono">rel="cite-as"</code> (<code className="text-mono">RT-P04</code>).
            </p>
            <a
              href={RT_PATTERNS.P03}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '0.8rem', color: 'var(--accent-violet)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>RT-P03 &amp; RT-P04 Patterns</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>

          {/* Pillar 4: W3C PROV-O */}
          <div className="glass-card" style={{ padding: '24px', borderTop: '2px solid var(--accent-amber)' }}>
            <div style={{ color: 'var(--accent-amber)', marginBottom: '12px' }}>
              <Shield size={20} aria-hidden="true" />
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 700, marginBottom: '8px' }}>
              Pure W3C PROV-O Lineage
            </h3>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.88rem', lineHeight: 1.6, marginBottom: '10px' }}>
              Every extracted triple and multi-hop derivation (linksets, recursive profiles, sitemaps) is recorded as verifiable <code className="text-mono">prov:Activity</code> and <code className="text-mono">prov:Plan</code> graphs.
            </p>
            <a
              href={RT_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: '0.8rem', color: 'var(--accent-amber)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <span>Explore RT Ecosystem</span>
              <ExternalLink size={11} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* 4-Stage Interactive Cascade Visualizer */}
        <div className="glass-panel" style={{ padding: '32px' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
              marginBottom: '24px',
            }}
          >
            <div>
              <span className="badge badge-violet" style={{ marginBottom: '6px' }}>
                Cascade Engine
              </span>
              <h3 style={{ fontSize: '1.35rem', fontWeight: 700 }}>
                4-Stage Discovery Cascade Sequence
              </h3>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', marginTop: '2px' }}>
                Select a stage to inspect request patterns and Radical Transparency specification links:
              </p>
            </div>

            <div className="tabs-nav" role="tablist" aria-label="Cascade Stages">
              {stages.map((s) => (
                <button
                  key={s.num}
                  role="tab"
                  id={`stage-tab-${s.num}`}
                  aria-selected={activeStage === s.num}
                  aria-controls={`stage-panel-${s.num}`}
                  onClick={() => setActiveStage(s.num)}
                  className={`tab-btn ${activeStage === s.num ? 'active' : ''}`}
                >
                  <span>Stage {s.num}</span>
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const cur = stages.find((s) => s.num === activeStage) || stages[0];
            return (
              <div
                role="tabpanel"
                id={`stage-panel-${cur.num}`}
                aria-labelledby={`stage-tab-${cur.num}`}
                style={{
                  background: 'var(--bg-canvas)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '24px',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    marginBottom: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                    <span className={`badge ${cur.badge}`}>
                      {cur.standard}
                    </span>
                    <h4 style={{ fontSize: '1.15rem', fontWeight: 700 }}>{cur.name}</h4>
                  </div>
                  <a
                    href={cur.specUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      fontSize: '0.78rem',
                      color: 'var(--accent-cyan)',
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                    }}
                  >
                    <span>View Pattern Spec</span>
                    <ExternalLink size={12} aria-hidden="true" />
                  </a>
                </div>

                <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', lineHeight: 1.6, marginBottom: '16px' }}>
                  {cur.desc}
                </p>

                <div
                  style={{
                    color: 'var(--text-muted)',
                    fontSize: '0.74rem',
                    marginBottom: '6px',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                    fontWeight: 600,
                  }}
                >
                  HTTP Protocol Wire Representation
                </div>
                <div className="code-box" style={{ fontSize: '0.82rem', color: 'var(--accent-cyan)' }}>
                  <pre style={{ margin: 0 }}>
                    <code>{cur.example}</code>
                  </pre>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </section>
  );
}
