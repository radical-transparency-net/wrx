import { describe, it, expect } from 'bun:test';
import { compactUri, extractProvGraph } from './wrx-client';
import { buildHexLaceGraph } from '../components/Playground/HexLace/graph-builder';
import { computeHexLaceLayout } from '../components/Playground/HexLace/lattice-layout';
import { RTWL_NS } from '../../../src/core/constants';
import { Parser, Store, DataFactory } from 'n3';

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
    expect(hexGraph.stations.filter((s) => s.badge === 'ACT')).toHaveLength(2);

    const layout = computeHexLaceLayout(hexGraph);
    expect(layout.stations.every((s) => Number.isFinite(s.cx) && Number.isFinite(s.cy))).toBe(true);
    expect(layout.threads.length).toBeGreaterThanOrEqual(6);
  });
});
