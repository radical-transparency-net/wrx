import React, { useState } from 'react';
import PlaygroundBar from './PlaygroundBar';
import MetricsBar from './MetricsBar';
import CliPreview from './CliPreview';
import TriplesTable from './TriplesTable';
import ProvenanceTabs from './Provenance/ProvenanceTabs';
import {
  DEFAULT_CLI_FLAGS,
  executeWrxPlayground,
  type LogEvent,
  type PlaygroundCliFlags,
  type PlaygroundExecutionResult,
} from '../../services/wrx-client';
import { RT_PATTERNS, RT_SITE_URL, RT_SPEC_URL } from '../../../../src/core/constants';
import { Database, ExternalLink } from 'lucide-react';

export default function PlaygroundSection() {
  const [uri, setUri] = useState('https://marineinfo.org/doc/person/38476');
  const [cliFlags, setCliFlags] = useState<PlaygroundCliFlags>({ ...DEFAULT_CLI_FLAGS });
  const [status, setStatus] = useState<'idle' | 'running' | 'success' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [resultData, setResultData] = useState<PlaygroundExecutionResult | null>(null);
  const [liveLogs, setLiveLogs] = useState<LogEvent[]>([]);

  const handleExtract = async () => {
    if (!uri.trim()) return;

    setStatus('running');
    setErrorMessage('');
    setLiveLogs([]);

    try {
      const data = await executeWrxPlayground(uri.trim(), {
        flags: cliFlags,
        onLog: (ev) => {
          setLiveLogs((prev) => [...prev, ev]);
        },
      });
      setResultData(data);
      setStatus('success');
    } catch (err: any) {
      console.error('Playground extraction failure:', err);
      setStatus('error');
      setErrorMessage(
        err?.message ||
          'Failed to dereference URI. Target server may have blocked cross-origin requests (CORS) or timed out.'
      );
    }
  };

  const handleClear = () => {
    setUri('');
    setStatus('idle');
    setErrorMessage('');
    setResultData(null);
    setLiveLogs([]);
  };

  return (
    <section
      id="playground"
      style={{
        padding: '36px 0 64px',
      }}
      aria-labelledby="playground-title"
    >
      <div className="container">
        {/* Compact Studio Header — Immediately Actionable Above the Fold */}
        <div style={{ textAlign: 'center', maxWidth: '820px', margin: '0 auto 28px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              flexWrap: 'wrap',
              justifyContent: 'center',
              padding: '4px 12px',
              background: 'var(--bg-surface)',
              borderRadius: 'var(--radius-xs)',
              border: '1px solid var(--border-subtle)',
              marginBottom: '14px',
              fontSize: '0.73rem',
            }}
          >
            <a
              href={RT_SITE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="badge badge-cyan"
              style={{ textDecoration: 'none' }}
            >
              <span>Radical Transparency</span>
              <ExternalLink size={10} aria-hidden="true" />
            </a>
            <a
              href={RT_SPEC_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="badge badge-violet"
              style={{ textDecoration: 'none' }}
            >
              <span>RT-P01 to RT-P10 Spec</span>
              <ExternalLink size={10} aria-hidden="true" />
            </a>
            <a
              href={RT_PATTERNS.MAPPING_RDF}
              target="_blank"
              rel="noopener noreferrer"
              className="badge badge-emerald"
              style={{ textDecoration: 'none' }}
            >
              <span>rtwl: WebLink Triples</span>
              <ExternalLink size={10} aria-hidden="true" />
            </a>
          </div>

          <h1
            id="playground-title"
            className="headline-solid"
            style={{
              fontSize: 'clamp(1.75rem, 3.4vw, 2.5rem)',
              lineHeight: 1.15,
              marginBottom: '10px',
            }}
          >
            wrx Linkset &amp; RDF Discovery Studio
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.96rem', lineHeight: 1.55 }}>
            Test any URI right away: cascade through RFC 8288/9264 linksets, resolve{' '}
            <code className="text-mono" style={{ color: 'var(--accent-cyan)' }}>RT-P02</code> profile
            compositions, preview the exact CLI execution, and inspect the PROV-O Map.
          </p>
        </div>

        {/* Input Bar */}
        <PlaygroundBar
          uri={uri}
          setUri={setUri}
          cliFlags={cliFlags}
          setCliFlags={setCliFlags}
          onExtract={handleExtract}
          onClear={handleClear}
          isRunning={status === 'running'}
        />

        {/* Status / Metrics HUD */}
        <MetricsBar
          status={status}
          errorMessage={errorMessage}
          matchedStage={resultData?.matchedStage}
          conceptualUri={resultData?.conceptualUri}
          tripleCount={resultData?.coreTriples.length || 0}
          linkCount={resultData?.linkRelations.length || 0}
          profileCount={resultData?.profiles.all.length || 0}
          durationMs={resultData?.durationMs || 0}
          currentUri={uri}
          liveLogs={liveLogs}
        />

        {/* Live CLI Clone (shown while running, on success, and on CORS error) */}
        <CliPreview
          uri={uri}
          cliFlags={resultData?.cliFlags ?? cliFlags}
          status={status}
          liveLogs={liveLogs}
          resultData={resultData}
          errorMessage={errorMessage}
        />

        {/* Results Area */}
        {resultData && status === 'success' && (
          <div>
            {/* Tabular Triples View (Core stdout / PROV-O / rtwl:) */}
            <div style={{ marginBottom: '36px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', flexWrap: 'wrap' }}>
                <Database size={16} color="var(--accent-cyan)" aria-hidden="true" />
                <h3 style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  Extracted RDF Triples
                </h3>
                <span className="badge badge-cyan tabular-nums" style={{ fontSize: '0.72rem' }}>
                  {resultData.coreTriples.length} core · {resultData.provTriples.length} prov · {resultData.rtwlTriples.length} rtwl
                </span>
              </div>
              <TriplesTable
                coreTriples={resultData.coreTriples}
                coreTurtle={resultData.coreTurtle}
                provTriples={resultData.provTriples}
                turtleProv={resultData.turtleProv}
                rtwlTriples={resultData.rtwlTriples}
                rtwlTurtle={resultData.rtwlTurtle}
                isProfileMode={resultData.cliFlags.profile}
              />
            </div>

            {/* Lineage & PROV-O Map Inspector */}
            <ProvenanceTabs
              trace={resultData.trace}
              jsonLdProv={resultData.jsonLdProv}
              graphData={resultData.graphData}
              overview={resultData.overview}
              linkRelations={resultData.linkRelations}
              profiles={resultData.profiles}
              conceptualUri={resultData.conceptualUri}
              targetUri={uri}
              durationMs={resultData.durationMs}
            />
          </div>
        )}
      </div>
    </section>
  );
}
