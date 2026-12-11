import { describe, it, expect, afterEach } from 'bun:test';
import {
  buildCliCommand,
  compactUri,
  executeWrxPlayground,
  extractProvGraph,
} from './wrx-client';
import { buildHexLaceGraph } from '../components/Playground/HexLace/graph-builder';
import { computeHexLaceLayout } from '../components/Playground/HexLace/lattice-layout';
import { RTWL_NS } from '../../../src/core/constants';
import { Parser, Store, DataFactory } from 'n3';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

const { namedNode, quad } = DataFactory;

describe('wrx-client service', () => {
  it('compacts URIs with common semantic prefixes including rtwl:', () => {
    expect(compactUri(`${RTWL_NS}WebLink`)).toBe('rtwl:WebLink');
    expect(compactUri('http://www.w3.org/ns/prov#Activity')).toBe('prov:Activity');
    expect(compactUri('https://schema.org/name')).toBe('schema:name');
    expect(compactUri('http://purl.org/dc/terms/title')).toBe('dcterms:title');
    expect(compactUri('https://example.org/custom')).toBe('https://example.org/custom');
  });

  it('extracts PROV-O graph nodes and edges', () => {
    const store = new Store();

    store.addQuad(
      quad(
        namedNode('urn:uuid:act-1'),
        namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'),
        namedNode('http://www.w3.org/ns/prov#Activity')
      )
    );

    store.addQuad(
      quad(
        namedNode('urn:wrx:agent'),
        namedNode('http://www.w3.org/1999/02/22-rdf-syntax-ns#type'),
        namedNode('http://www.w3.org/ns/prov#SoftwareAgent')
      )
    );

    store.addQuad(
      quad(
        namedNode('urn:uuid:act-1'),
        namedNode('http://www.w3.org/ns/prov#wasAssociatedWith'),
        namedNode('urn:wrx:agent')
      )
    );

    const graph = extractProvGraph(store);
    expect(graph.nodes.length).toBe(2);
    expect(graph.edges.length).toBe(1);
    expect(graph.edges[0].label).toBe('prov:wasAssociatedWith');
  });

  it('builds and lays out 60-degree Hex-Lace link graph with inferred RT-P02 threads', () => {
    const target = 'https://example.org/dataset/90.html';
    const conceptual = 'https://example.org/dataset/90';
    const profile1 = 'https://example.org/profiles/marine-ctd';
    const profile2 = 'https://example.org/profiles/base-tabular';

    const graph = buildHexLaceGraph({
      targetUri: target,
      conceptualUri: conceptual,
      overview: {
        found: [
          {
            uri: target,
            url: 'https://example.org/dataset/90.ttl',
            content: '@prefix ex: <https://example.org/> .',
            mime: 'text/turtle',
            format: 'text/turtle',
            source: 'linkset',
          },
        ],
        notFound: [],
        trace: [],
      },
      linkRelations: [
        { anchor: target, rel: 'self', href: conceptual, style: 'declared' },
        { anchor: conceptual, rel: 'profile', href: profile1, style: 'declared' },
        { anchor: profile1, rel: 'http://schema.org/hasPart', href: profile2, style: 'declared' },
        { anchor: conceptual, rel: 'profile', href: profile2, style: 'inferred' },
      ],
    });

    expect(graph.hubId).toBe(conceptual);
    expect(graph.stations.find((s) => s.id === conceptual)?.style).toBe('hub');
    expect(graph.stations.find((s) => s.id === profile1)?.nodeType).toBe('profile');
    expect(graph.threads.some((t) => t.style === 'inferred' && t.to === profile2)).toBe(true);

    const layout = computeHexLaceLayout(graph);
    expect(layout.width).toBeGreaterThan(0);
    expect(layout.height).toBeGreaterThan(0);
    expect(layout.stations.length).toBe(graph.stations.length);
    expect(layout.threads.length).toBe(graph.threads.length);
  });

  it('parses full PROV-O Turtle (Plans, SoftwareAgent, Activities, wasInformedBy, hadPlan) into PROV-O Map', () => {
    const provTurtle = `
      @prefix prov: <http://www.w3.org/ns/prov#> .
      @prefix xsd: <http://www.w3.org/2001/XMLSchema#> .
      @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

      <https://marineinfo.org/doc/person/38476> a prov:Entity ;
          rdfs:label "Target Resource" ;
          prov:wasDerivedFrom <https://marineinfo.org/doc/person/38476> .

      <urn:uuid:10c5462b-e060-4bfd-a9e1-22473ad106c4> a prov:SoftwareAgent ;
          rdfs:label "wrx v1.0.0" .

      <https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p03> a prov:Plan ;
          rdfs:label "Direct Content Negotiation (RT-P03) Specification" .

      <https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p06> a prov:Plan ;
          rdfs:label "Harvest Sitemaps & ResourceSync Links (RT-P06) Specification" .

      <urn:uuid:ba3b7f4b-41d1-4899-ba7d-6790f767f11f> a prov:Activity ;
          rdfs:label "Direct Content Negotiation (RT-P03)" ;
          prov:startedAtTime "2026-12-09T11:03:20.382Z"^^xsd:dateTime ;
          prov:endedAtTime "2026-12-09T11:04:16.425Z"^^xsd:dateTime ;
          prov:wasAssociatedWith <urn:uuid:10c5462b-e060-4bfd-a9e1-22473ad106c4> ;
          prov:qualifiedAssociation [
              a prov:Association ;
              prov:agent <urn:uuid:10c5462b-e060-4bfd-a9e1-22473ad106c4> ;
              prov:hadPlan <https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p03>
          ] ;
          prov:used <https://marineinfo.org/doc/person/38476> .

      <urn:uuid:f0e4af8a-34ca-4526-b710-1217e51bdc9e> a prov:Activity ;
          rdfs:label "Harvest Sitemaps & ResourceSync Links (RT-P06)" ;
          prov:wasAssociatedWith <urn:uuid:10c5462b-e060-4bfd-a9e1-22473ad106c4> ;
          prov:qualifiedAssociation [
              a prov:Association ;
              prov:agent <urn:uuid:10c5462b-e060-4bfd-a9e1-22473ad106c4> ;
              prov:hadPlan <https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p06>
          ] ;
          prov:used <https://marineinfo.org/robots.txt> ;
          prov:wasInformedBy <urn:uuid:ba3b7f4b-41d1-4899-ba7d-6790f767f11f> .
    `;

    const store = new Store(new Parser().parse(provTurtle));
    const provGraph = extractProvGraph(store);

    expect(provGraph.nodes.find((n) => n.type === 'agent')?.label).toBe('wrx v1.0.0');
    expect(provGraph.nodes.filter((n) => n.type === 'plan')).toHaveLength(2);
    expect(provGraph.nodes.filter((n) => n.type === 'activity')).toHaveLength(2);
    expect(provGraph.edges.some((e) => e.label === 'prov:hadPlan')).toBe(true);
    expect(provGraph.edges.some((e) => e.label === 'prov:wasInformedBy')).toBe(true);
    // Self-derivation is suppressed
    expect(provGraph.edges.some((e) => e.source === e.target)).toBe(false);

    const hexGraph = buildHexLaceGraph({
      targetUri: 'https://marineinfo.org/doc/person/38476',
      conceptualUri: 'https://marineinfo.org/doc/person/38476',
      overview: { found: [], notFound: [], trace: [] },
      linkRelations: [],
      graphData: provGraph,
    });

    expect(hexGraph.stations.some((s) => s.badge === 'AGENT' && s.shortLabel === 'wrx v1.0.0')).toBe(true);
    expect(hexGraph.stations.filter((s) => s.badge === 'PLAN')).toHaveLength(2);
    expect(hexGraph.stations.filter((s) => s.provType === 'activity')).toHaveLength(2);
    // De-cluttered Agent: only 1 prov:wasAssociatedWith spoke by default
    expect(hexGraph.threads.filter((t) => t.rel === 'prov:wasAssociatedWith')).toHaveLength(1);
    // De-cluttered prov:used hidden by default
    expect(hexGraph.threads.some((t) => t.rel === 'prov:used')).toBe(false);

    const layout = computeHexLaceLayout(hexGraph);
    expect(layout.stations.every((s) => Number.isFinite(s.cx) && Number.isFinite(s.cy))).toBe(true);
    expect(layout.laneBands.length).toBeGreaterThanOrEqual(2);
    expect(layout.threads.length).toBeGreaterThanOrEqual(4);
  });

  it('extracts rtwl:Linkset, prov:hadMember, rtwl:link, and WRX_STRATEGIES step plans into swimlanes', () => {
    const ttl = `
      @prefix prov: <http://www.w3.org/ns/prov#> .
      @prefix rtwl: <https://w3id.org/rt/ns/weblink#> .
      @prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> .

      <https://github.com/radical-transparency-net/wrx#step-2-link-header> a prov:Plan ;
          rdfs:label "Step 2: HTTP Link Header & Linkset Discovery Specification" .

      <urn:uuid:act-2> a prov:Activity ;
          rdfs:label "Step 2: HTTP Link Header & Linkset Discovery" ;
          prov:qualifiedAssociation [
              a prov:Association ;
              prov:hadPlan <https://github.com/radical-transparency-net/wrx#step-2-link-header>
          ] .

      <urn:uuid:ls-1> a rtwl:Linkset, prov:Entity, prov:Collection ;
          rdfs:label "Observed Linkset (link-header)" ;
          prov:wasGeneratedBy <urn:uuid:act-2> ;
          prov:wasDerivedFrom <https://example.org/item> ;
          rtwl:link <urn:uuid:wl-1> ;
          prov:hadMember <urn:uuid:wl-1> .

      <urn:uuid:wl-1> a rtwl:WebLink, prov:Entity ;
          rtwl:anchor <https://example.org/item> ;
          rtwl:rel "describedby" ;
          rtwl:href <https://example.org/item.ttl> ;
          prov:wasGeneratedBy <urn:uuid:act-2> .
    `;

    const store = new Store(new Parser().parse(ttl));
    const provGraph = extractProvGraph(store);
    expect(provGraph.nodes.some((n) => n.id === 'urn:uuid:ls-1' && n.type === 'entity')).toBe(true);
    expect(provGraph.nodes.some((n) => n.id === 'urn:uuid:wl-1' && n.type === 'entity')).toBe(true);
    expect(provGraph.edges.some((e) => e.label === 'prov:hadMember' && e.target === 'urn:uuid:wl-1')).toBe(true);
    expect(provGraph.edges.some((e) => e.label === 'rtwl:link' && e.target === 'urn:uuid:wl-1')).toBe(true);

    // Default de-cluttered mode collapses UUID nodes and displays readable Linkset origin label
    const collapsedGraph = buildHexLaceGraph({
      targetUri: 'https://example.org/item',
      conceptualUri: 'https://example.org/item',
      overview: { found: [], notFound: [], trace: [] },
      linkRelations: [],
      graphData: provGraph,
    });

    const planStation = collapsedGraph.stations.find(
      (s) => s.id === 'https://github.com/radical-transparency-net/wrx#step-2-link-header'
    );
    expect(planStation?.shortLabel).toBe('Step 2: Link Header');
    const linksetStation = collapsedGraph.stations.find((s) => s.id === 'urn:uuid:ls-1');
    expect(linksetStation?.nodeType).toBe('linkset');
    expect(linksetStation?.badge).toBe('HEADER');
    expect(linksetStation?.shortLabel).toBe('HTTP Link Header (1)');
    expect(collapsedGraph.stations.some((s) => s.id === 'urn:uuid:wl-1')).toBe(false);

    // Expanded UUID mode shows raw WebLink node with bundled rtwl:link · hadMember edge
    const expandedGraph = buildHexLaceGraph({
      targetUri: 'https://example.org/item',
      conceptualUri: 'https://example.org/item',
      overview: { found: [], notFound: [], trace: [] },
      linkRelations: [],
      graphData: provGraph,
      showWebLinkNodes: true,
    });
    expect(expandedGraph.stations.some((s) => s.id === 'urn:uuid:wl-1')).toBe(true);
    expect(expandedGraph.threads.filter((t) => t.from === 'urn:uuid:ls-1' && t.to === 'urn:uuid:wl-1')).toHaveLength(1);
    expect(expandedGraph.threads.some((t) => t.label === 'rtwl:link · hadMember')).toBe(true);
  });

  it('builds CLI command accurately and splits coreTriples, provTriples, rtwlTriples, and cliStdout', async () => {
    expect(
      buildCliCommand('https://example.org/res', {
        all: true,
        profile: true,
        provenance: true,
        extendLinks: false,
        verbose: true,
      })
    ).toBe('bun run wrx.js --all --profile -p -v https://example.org/res');

    const TARGET = 'https://pg.example.org/item';
    const PROF = 'https://pg.example.org/profile/v1';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === TARGET) {
        return new Response('@prefix ex: <https://example.org/> . ex:item ex:name "Dataset A" .', {
          status: 200,
          headers: {
            'content-type': 'text/turtle',
            'link': `<${PROF}>; rel="profile"`,
          },
        });
      }
      if (url === PROF) {
        return new Response(`@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> . <${PROF}> rdfs:label "V1 Profile" .`, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const allRun = await executeWrxPlayground(TARGET, {
      flags: { all: true, profile: false, provenance: true, extendLinks: true, verbose: false },
    });
    expect(allRun.coreTriples.some((t) => t.object === 'Dataset A')).toBe(true);
    expect(allRun.provTriples.length).toBeGreaterThan(0);
    expect(allRun.rtwlTriples.length).toBeGreaterThan(0);
    expect(allRun.cliStdout).toContain('Dataset A');
    expect(allRun.cliStdout).toContain('prov:Activity');
    expect(allRun.cliStdout).toContain('rtwl:WebLink');
    expect(new Parser().parse(allRun.cliStdout).length).toBeGreaterThan(5);

    const profRun = await executeWrxPlayground(TARGET, {
      flags: { all: true, profile: true, provenance: false, extendLinks: false, verbose: false },
    });
    expect(profRun.coreTriples.some((t) => t.object === 'V1 Profile')).toBe(true);
    expect(profRun.coreTriples.some((t) => t.object === 'Dataset A')).toBe(false);
    expect(profRun.cliStdout).toContain('V1 Profile');
    expect(profRun.cliStdout).not.toContain('Dataset A');
  });
});
