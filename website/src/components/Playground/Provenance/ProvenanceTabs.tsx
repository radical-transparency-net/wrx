import React, { useState } from 'react';
import PipelineStepper from './PipelineStepper';
import RdfTurtleView from './RdfTurtleView';
import JsonLdView from './JsonLdView';
import HexLaceVisualizer from '../HexLace/HexLaceVisualizer';
import type {
  DiscoveryOverview,
  LinkRelationObservation,
  ProfileCompositionResult,
  ProvGraphData,
  StrategyTraceStep,
} from '../../../services/wrx-client';
import { RT_PATTERNS } from '../../../../../src/core/constants';
import { GitCommit, FileCode, Share2, Link2, Hexagon } from 'lucide-react';

interface ProvenanceTabsProps {
  trace: StrategyTraceStep[];
  turtleProv: string;
  rtwlTurtle: string;
  jsonLdProv: string;
  graphData: ProvGraphData;
  overview: DiscoveryOverview;
  linkRelations: LinkRelationObservation[];
  profiles?: ProfileCompositionResult;
  conceptualUri: string;
  targetUri: string;
  durationMs: number;
}

export default function ProvenanceTabs({
  trace,
  turtleProv,
  rtwlTurtle,
  jsonLdProv,
  graphData,
  overview,
  linkRelations,
  profiles,
  conceptualUri,
  targetUri,
  durationMs,
}: ProvenanceTabsProps) {
  const [activeTab, setActiveTab] = useState<'stepper' | 'map' | 'rtwl' | 'turtle' | 'jsonld'>('stepper');

  return (
    <div className="glass-panel" style={{ padding: '24px', marginBottom: '40px' }}>
      {/* Header and tab switcher */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '14px',
          marginBottom: '20px',
          borderBottom: '1px solid var(--border-subtle)',
          paddingBottom: '16px',
        }}
      >
        <div>
          <span className="badge badge-emerald" style={{ marginBottom: '4px' }}>
            W3C PROV-O &amp; rtwl: Lineage
          </span>
          <h3 style={{ fontSize: '1.25rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            Lineage &amp; Reified WebLinks Inspector
          </h3>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.82rem', marginTop: '2px' }}>
            Audit the 4-stage cascade, interactive <strong style={{ color: 'var(--text-secondary)' }}>PROV-O Map</strong>, reified <code className="text-mono">rtwl:WebLink</code> triples, and raw PROV-O Turtle.
          </p>
        </div>

        {/* 5 Accessible Tabs */}
        <div className="tabs-nav" role="tablist" aria-label="Provenance and WebLink Views" style={{ flexWrap: 'wrap' }}>
          <button
            role="tab"
            id="prov-tab-stepper"
            aria-selected={activeTab === 'stepper'}
            aria-controls="prov-panel-stepper"
            onClick={() => setActiveTab('stepper')}
            className={`tab-btn ${activeTab === 'stepper' ? 'active' : ''}`}
          >
            <GitCommit size={14} aria-hidden="true" />
            <span>Cascade Trace</span>
          </button>
          <button
            role="tab"
            id="prov-tab-map"
            aria-selected={activeTab === 'map'}
            aria-controls="prov-panel-map"
            onClick={() => setActiveTab('map')}
            className={`tab-btn ${activeTab === 'map' ? 'active' : ''}`}
          >
            <Hexagon size={14} aria-hidden="true" />
            <span>PROV-O Map</span>
          </button>
          <button
            role="tab"
            id="prov-tab-rtwl"
            aria-selected={activeTab === 'rtwl'}
            aria-controls="prov-panel-rtwl"
            onClick={() => setActiveTab('rtwl')}
            className={`tab-btn ${activeTab === 'rtwl' ? 'active' : ''}`}
          >
            <Link2 size={14} aria-hidden="true" />
            <span>rtwl: WebLinks</span>
          </button>
          <button
            role="tab"
            id="prov-tab-turtle"
            aria-selected={activeTab === 'turtle'}
            aria-controls="prov-panel-turtle"
            onClick={() => setActiveTab('turtle')}
            className={`tab-btn ${activeTab === 'turtle' ? 'active' : ''}`}
          >
            <FileCode size={14} aria-hidden="true" />
            <span>PROV-O Turtle</span>
          </button>
          <button
            role="tab"
            id="prov-tab-jsonld"
            aria-selected={activeTab === 'jsonld'}
            aria-controls="prov-panel-jsonld"
            onClick={() => setActiveTab('jsonld')}
            className={`tab-btn ${activeTab === 'jsonld' ? 'active' : ''}`}
          >
            <Share2 size={14} aria-hidden="true" />
            <span>JSON-LD Graph</span>
          </button>
        </div>
      </div>

      {/* Tab Content Panels */}
      <div>
        {activeTab === 'stepper' && (
          <div role="tabpanel" id="prov-panel-stepper" aria-labelledby="prov-tab-stepper">
            <PipelineStepper
              trace={trace}
              conceptualUri={conceptualUri}
              targetUri={targetUri}
              durationMs={durationMs}
            />
          </div>
        )}
        {activeTab === 'map' && (
          <div role="tabpanel" id="prov-panel-map" aria-labelledby="prov-tab-map">
            <HexLaceVisualizer
              targetUri={targetUri}
              conceptualUri={conceptualUri}
              overview={overview}
              linkRelations={linkRelations}
              profiles={profiles}
              graphData={graphData}
              embedded
            />
          </div>
        )}
        {activeTab === 'rtwl' && (
          <div role="tabpanel" id="prov-panel-rtwl" aria-labelledby="prov-tab-rtwl">
            <RdfTurtleView
              turtle={rtwlTurtle}
              badgeLabel="rtwl:WebLink Reification"
              emptyMessage="No web-link relations were observed for this resource."
              specUrl={RT_PATTERNS.MAPPING_RDF}
            />
          </div>
        )}
        {activeTab === 'turtle' && (
          <div role="tabpanel" id="prov-panel-turtle" aria-labelledby="prov-tab-turtle">
            <RdfTurtleView turtle={turtleProv} />
          </div>
        )}
        {activeTab === 'jsonld' && (
          <div role="tabpanel" id="prov-panel-jsonld" aria-labelledby="prov-tab-jsonld">
            <JsonLdView jsonLd={jsonLdProv} />
          </div>
        )}
      </div>
    </div>
  );
}
