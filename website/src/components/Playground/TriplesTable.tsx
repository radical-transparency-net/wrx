import React, { useState, useMemo } from 'react';
import type { TabularTriple } from '../../services/wrx-client';
import RdfTurtleView from './Provenance/RdfTurtleView';
import { RT_PATTERNS } from '../../../../src/core/constants';
import { Search, Copy, Check, ExternalLink, Download, Inbox, Database, GitBranch, Link2, Table, FileCode } from 'lucide-react';

interface TriplesTableProps {
  coreTriples: TabularTriple[];
  coreTurtle: string;
  provTriples: TabularTriple[];
  turtleProv: string;
  rtwlTriples: TabularTriple[];
  rtwlTurtle: string;
  isProfileMode?: boolean;
}

type TriplesTabKey = 'core' | 'prov' | 'rtwl';

export default function TriplesTable({
  coreTriples,
  coreTurtle,
  provTriples,
  turtleProv,
  rtwlTriples,
  rtwlTurtle,
  isProfileMode = false,
}: TriplesTableProps) {
  const [activeTab, setActiveTab] = useState<TriplesTabKey>('core');
  const [viewMode, setViewMode] = useState<'table' | 'turtle'>('table');
  const [search, setSearch] = useState('');
  const [prefixFilter, setPrefixFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const pageSize = 25;

  const activeConfig = useMemo(() => {
    switch (activeTab) {
      case 'prov':
        return {
          triples: provTriples,
          turtle: turtleProv,
          badgeLabel: 'W3C PROV-O Triples',
          fileName: 'prov-o-triples.nt',
          emptyMessage: 'No PROV-O provenance triples were generated for this run.',
          specUrl: 'https://www.w3.org/TR/prov-o/',
        };
      case 'rtwl':
        return {
          triples: rtwlTriples,
          turtle: rtwlTurtle,
          badgeLabel: 'rtwl: Reified WebLinks',
          fileName: 'rtwl-triples.nt',
          emptyMessage: 'No reified rtwl: WebLink triples were observed for this resource.',
          specUrl: RT_PATTERNS.MAPPING_RDF,
        };
      case 'core':
      default:
        return {
          triples: coreTriples,
          turtle: coreTurtle,
          badgeLabel: isProfileMode ? 'Harvested Profile RDF (stdout)' : 'Core Discovered RDF (stdout)',
          fileName: isProfileMode ? 'profile-triples.nt' : 'core-triples.nt',
          emptyMessage: isProfileMode
            ? 'No profile RDF triples were discovered for declared or composed profiles.'
            : 'No core RDF triples were discovered for this resource.',
          specUrl: undefined,
        };
    }
  }, [activeTab, coreTriples, coreTurtle, provTriples, turtleProv, rtwlTriples, rtwlTurtle, isProfileMode]);

  const prefixOptions = ['all', 'schema:', 'dcterms:', 'prov:', 'rtwl:', 'rdf:', 'rdfs:', 'foaf:'];

  const filteredTriples = useMemo(() => {
    return activeConfig.triples.filter((t) => {
      if (prefixFilter !== 'all') {
        const matchesPrefix =
          t.predicateCompact.startsWith(prefixFilter) ||
          t.subjectCompact.startsWith(prefixFilter) ||
          t.objectCompact.startsWith(prefixFilter);
        if (!matchesPrefix) return false;
      }

      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        t.subject.toLowerCase().includes(q) ||
        t.subjectCompact.toLowerCase().includes(q) ||
        t.predicate.toLowerCase().includes(q) ||
        t.predicateCompact.toLowerCase().includes(q) ||
        t.object.toLowerCase().includes(q) ||
        t.objectCompact.toLowerCase().includes(q)
      );
    });
  }, [activeConfig.triples, search, prefixFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredTriples.length / pageSize));
  const displayedTriples = filteredTriples.slice((page - 1) * pageSize, page * pageSize);

  const handleCopy = (text: string, key: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadNt = () => {
    if (activeConfig.triples.length === 0) return;
    const lines = activeConfig.triples.map(
      (t) =>
        `<${t.subject}> <${t.predicate}> ${t.isIri ? `<${t.object}>` : `"${t.object.replace(/"/g, '\\"')}"`} .`
    );
    const blob = new Blob([lines.join('\n')], { type: 'application/n-triples' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = activeConfig.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };

  const switchTab = (tab: TriplesTabKey) => {
    setActiveTab(tab);
    setPage(1);
    setSearch('');
    setPrefixFilter('all');
  };

  const tabs: Array<{
    key: TriplesTabKey;
    label: string;
    count: number;
    icon: React.ReactNode;
  }> = [
    {
      key: 'core',
      label: isProfileMode ? 'Core Profile RDF (stdout)' : 'Core Triples (stdout)',
      count: coreTriples.length,
      icon: <Database size={13} aria-hidden="true" />,
    },
    {
      key: 'prov',
      label: 'PROV-O Triples',
      count: provTriples.length,
      icon: <GitBranch size={13} aria-hidden="true" />,
    },
    {
      key: 'rtwl',
      label: 'rtwl: Triples',
      count: rtwlTriples.length,
      icon: <Link2 size={13} aria-hidden="true" />,
    },
  ];

  return (
    <div className="glass-panel" style={{ padding: '20px', marginBottom: '32px' }}>
      {/* Top Row: 3 Triple Set Tabs + Table/Turtle Sub-toggle */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px',
          marginBottom: '16px',
          paddingBottom: '12px',
          borderBottom: '1px solid var(--border-subtle)',
        }}
      >
        <div className="tabs-nav" role="tablist" aria-label="Extracted RDF Triple Groups" style={{ flexWrap: 'wrap' }}>
          {tabs.map((tab) => (
            <button
              key={tab.key}
              role="tab"
              id={`triples-tab-${tab.key}`}
              aria-selected={activeTab === tab.key}
              onClick={() => switchTab(tab.key)}
              className={`tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            >
              {tab.icon}
              <span>{tab.label}</span>
              <span
                className="badge tabular-nums"
                style={{
                  fontSize: '0.68rem',
                  padding: '1px 6px',
                  marginLeft: '4px',
                  background: activeTab === tab.key ? 'var(--accent-cyan-dim)' : 'var(--bg-subtle)',
                }}
              >
                {tab.count}
              </span>
            </button>
          ))}
        </div>

        <div className="tabs-nav" role="group" aria-label="Triple display format">
          <button
            type="button"
            onClick={() => setViewMode('table')}
            className={`tab-btn ${viewMode === 'table' ? 'active' : ''}`}
            style={{ padding: '5px 10px', fontSize: '0.76rem' }}
          >
            <Table size={13} aria-hidden="true" />
            <span>Table</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('turtle')}
            className={`tab-btn ${viewMode === 'turtle' ? 'active' : ''}`}
            style={{ padding: '5px 10px', fontSize: '0.76rem' }}
          >
            <FileCode size={13} aria-hidden="true" />
            <span>Turtle</span>
          </button>
        </div>
      </div>

      {viewMode === 'turtle' ? (
        <RdfTurtleView
          turtle={activeConfig.turtle}
          badgeLabel={activeConfig.badgeLabel}
          emptyMessage={activeConfig.emptyMessage}
          specUrl={activeConfig.specUrl}
        />
      ) : activeConfig.triples.length === 0 ? (
        <div style={{ padding: '40px', textAlign: 'center' }}>
          <div style={{ color: 'var(--text-muted)', marginBottom: '10px' }}>
            <Inbox size={28} style={{ margin: '0 auto' }} aria-hidden="true" />
          </div>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.86rem', maxWidth: '460px', margin: '0 auto' }}>
            {activeConfig.emptyMessage}
          </p>
        </div>
      ) : (
        <>
          {/* Search bar and active-tab export buttons */}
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
            <div style={{ flex: '1 1 260px', position: 'relative' }}>
              <div
                style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--text-muted)',
                  pointerEvents: 'none',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <Search size={14} aria-hidden="true" />
              </div>
              <input
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Filter by Subject, Predicate, or Object..."
                className="input-control text-mono"
                style={{ height: '36px', fontSize: '0.82rem', paddingLeft: '34px' }}
                aria-label="Filter triples by keyword"
              />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                disabled={!activeConfig.turtle}
                onClick={() => handleCopy(activeConfig.turtle, `turtle-${activeTab}`)}
                className="btn-secondary"
                style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              >
                {copiedKey === `turtle-${activeTab}` ? (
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
              <button
                type="button"
                onClick={handleDownloadNt}
                className="btn-secondary"
                style={{ padding: '6px 12px', fontSize: '0.78rem' }}
              >
                <Download size={13} aria-hidden="true" />
                <span>Export .nt</span>
              </button>
            </div>
          </div>

          {/* Prefix filter tags */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', fontWeight: 500, marginRight: '2px' }}>
              Namespace Prefixes:
            </span>
            {prefixOptions.map((prefix) => (
              <button
                key={prefix}
                type="button"
                onClick={() => {
                  setPrefixFilter(prefix);
                  setPage(1);
                }}
                className="btn-ghost"
                style={{
                  background: prefixFilter === prefix ? 'var(--accent-cyan-dim)' : 'transparent',
                  color: prefixFilter === prefix ? 'var(--accent-cyan)' : 'var(--text-muted)',
                  border: '1px solid ' + (prefixFilter === prefix ? 'oklch(0.78 0.14 210 / 30%)' : 'var(--border-subtle)'),
                  padding: '2px 8px',
                  fontSize: '0.72rem',
                  borderRadius: 'var(--radius-xs)',
                }}
              >
                {prefix}
              </button>
            ))}
          </div>

          {/* Semantic Table Container */}
          <div style={{ overflowX: 'auto', border: '1px solid var(--border-subtle)', borderRadius: 'var(--radius-xs)' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                textAlign: 'left',
                fontSize: '0.82rem',
                fontFamily: 'var(--font-mono)',
              }}
            >
              <caption className="sr-only">{activeConfig.badgeLabel}</caption>
              <thead>
                <tr
                  style={{
                    background: 'var(--bg-surface)',
                    borderBottom: '1px solid var(--border-default)',
                    color: 'var(--text-muted)',
                    fontSize: '0.72rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.05em',
                  }}
                >
                  <th scope="col" style={{ padding: '10px 12px' }}>Subject</th>
                  <th scope="col" style={{ padding: '10px 12px' }}>Predicate</th>
                  <th scope="col" style={{ padding: '10px 12px' }}>Object</th>
                  <th scope="col" style={{ padding: '10px 12px', width: '90px' }}>Graph</th>
                </tr>
              </thead>
              <tbody>
                {displayedTriples.map((t) => (
                  <tr
                    key={t.id}
                    style={{
                      borderBottom: '1px solid var(--border-subtle)',
                      transition: 'background 0.1s',
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = 'oklch(1 0 0 / 2%)')}
                    onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                  >
                    <td style={{ padding: '8px 12px', verticalAlign: 'top', maxWidth: '280px', wordBreak: 'break-all' }}>
                      <button
                        type="button"
                        onClick={() => handleCopy(t.subject, `${t.id}-s`)}
                        title={`Click to copy: ${t.subject}`}
                        className="btn-ghost"
                        style={{
                          color: 'var(--accent-cyan)',
                          padding: 0,
                          textAlign: 'left',
                          fontFamily: 'inherit',
                          fontSize: 'inherit',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        <span>{t.subjectCompact}</span>
                        {copiedKey === `${t.id}-s` ? (
                          <Check size={11} color="var(--accent-emerald)" aria-hidden="true" />
                        ) : (
                          <Copy size={11} style={{ opacity: 0.3 }} aria-hidden="true" />
                        )}
                      </button>
                    </td>

                    <td style={{ padding: '8px 12px', verticalAlign: 'top', maxWidth: '240px', wordBreak: 'break-all' }}>
                      <button
                        type="button"
                        onClick={() => handleCopy(t.predicate, `${t.id}-p`)}
                        title={`Click to copy: ${t.predicate}`}
                        className="btn-ghost"
                        style={{
                          color: 'var(--accent-violet)',
                          fontWeight: 600,
                          padding: 0,
                          textAlign: 'left',
                          fontFamily: 'inherit',
                          fontSize: 'inherit',
                        }}
                      >
                        {t.predicateCompact}
                      </button>
                    </td>

                    <td style={{ padding: '8px 12px', verticalAlign: 'top', maxWidth: '380px', wordBreak: 'break-all' }}>
                      {t.isIri ? (
                        <a
                          href={t.object}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            color: 'var(--text-primary)',
                            textDecoration: 'none',
                            borderBottom: '1px dotted var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                          title={t.object}
                        >
                          <span>{t.objectCompact}</span>
                          <ExternalLink size={11} style={{ opacity: 0.5 }} aria-hidden="true" />
                        </a>
                      ) : (
                        <div>
                          <span style={{ color: 'var(--text-primary)' }}>"{t.objectCompact}"</span>
                          {t.datatype && (
                            <span className="badge badge-cyan" style={{ fontSize: '0.66rem', marginLeft: '6px', padding: '1px 5px' }}>
                              ^^{t.datatype}
                            </span>
                          )}
                          {t.lang && (
                            <span className="badge badge-emerald" style={{ fontSize: '0.66rem', marginLeft: '6px', padding: '1px 5px' }}>
                              @{t.lang}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td style={{ padding: '8px 12px', verticalAlign: 'top', color: 'var(--text-muted)', fontSize: '0.74rem' }}>
                      {t.graph === 'default' ? (
                        <span style={{ opacity: 0.5 }}>default</span>
                      ) : (
                        <span className="badge badge-violet" style={{ fontSize: '0.66rem' }}>
                          {t.graph}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination Bar */}
          <div
            className="tabular-nums"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: '14px',
              paddingTop: '12px',
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '0.78rem',
              color: 'var(--text-muted)',
            }}
          >
            <div>
              Showing {Math.min(filteredTriples.length, (page - 1) * pageSize + 1)} to{' '}
              {Math.min(filteredTriples.length, page * pageSize)} of {filteredTriples.length} triples
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="btn-secondary"
                style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              >
                Previous
              </button>
              <span>
                Page {page} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="btn-secondary"
                style={{ padding: '4px 10px', fontSize: '0.75rem' }}
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
