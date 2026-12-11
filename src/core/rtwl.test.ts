import { describe, expect, test } from 'bun:test';
import { Parser } from 'n3';
import { renderLinkRelationsRtwlTurtle } from './rtwl';
import { relationToRtwlQuads, relationsToProvLinksetQuads } from './rtwl-quads';
import { RTWL_NS } from './constants';
import type { LinkRelationObservation } from './types';

describe('rtwl: Web Linking RDF Mapper', () => {
  test('renders IANA relation and TargetAttributes matching RT spec mapping', () => {
    const observations: LinkRelationObservation[] = [
      {
        anchor: 'https://example.org/resource',
        rel: 'alternate',
        href: 'https://example.org/resource.ttl',
        options: [
          { name: 'type', value: 'text/turtle' },
          { name: 'profile', value: 'https://example.org/profiles/marine-ctd-v2' },
        ],
      },
    ];

    const ttl = renderLinkRelationsRtwlTurtle(observations);
    expect(ttl).toContain(`@prefix rtwl: <${RTWL_NS}> .`);
    expect(ttl).toContain('[] a rtwl:WebLink ;');
    expect(ttl).toContain('rtwl:anchor <https://example.org/resource> ;');
    expect(ttl).toContain('rtwl:rel "alternate" ;');
    expect(ttl).toContain('rtwl:href <https://example.org/resource.ttl> ;');
    expect(ttl).toContain('a rtwl:TargetAttribute ;');
    expect(ttl).toContain('rtwl:key "type" ;');
    expect(ttl).toContain('rtwl:value "text/turtle"');
    expect(ttl).toContain('rtwl:key "profile" ;');
    expect(ttl).toContain('rtwl:value <https://example.org/profiles/marine-ctd-v2>');

    // Verify valid Turtle via N3 Parser
    const parser = new Parser();
    const quads = parser.parse(ttl);
    expect(quads.length).toBeGreaterThanOrEqual(10);
  });

  test('renders extension relation IRI as NamedNode without quotes and handles zero attributes', () => {
    const obs: LinkRelationObservation = {
      anchor: 'https://example.org/profiles/marine-ctd-v2',
      rel: 'http://schema.org/hasPart',
      href: 'https://example.org/profiles/base-tabular-v1',
    };

    const ttl = renderLinkRelationsRtwlTurtle([obs]);
    expect(ttl).toContain('rtwl:rel <http://schema.org/hasPart> ;');
    expect(ttl).toContain('rtwl:href <https://example.org/profiles/base-tabular-v1> .');

    const quads = relationToRtwlQuads(obs);
    expect(quads).toHaveLength(4);
    const relQuad = quads.find((q) => q.predicate.value === `${RTWL_NS}rel`);
    expect(relQuad?.object.termType).toBe('NamedNode');
    expect(relQuad?.object.value).toBe('http://schema.org/hasPart');
  });

  test('relationToRtwlQuads emits rtwl:TargetAttribute quads for title, hreflang, media, and custom params', () => {
    const obs: LinkRelationObservation = {
      anchor: 'https://example.org/master.ls.json',
      rel: 'item',
      href: 'https://example.org/child.ls.json',
      title: 'Child Linkset',
      hreflang: 'en',
      media: 'screen',
      options: [
        { name: 'type', value: 'application/linkset+json' },
        { name: 'last-modified', value: '2026-01-01T00:00:00Z' },
      ],
    };

    const quads = relationToRtwlQuads(obs);
    const keys = quads
      .filter((q) => q.predicate.value === `${RTWL_NS}key`)
      .map((q) => q.object.value);
    expect(keys).toEqual(expect.arrayContaining(['type', 'last-modified', 'title', 'hreflang', 'media']));
  });

  test('returns empty string for empty relation list', () => {
    expect(renderLinkRelationsRtwlTurtle([])).toBe('');
  });

  test('renders named urn:uuid rtwl:WebLink prov:Entity and rtwl:Linkset when includeProvenance is true', () => {
    const observations: LinkRelationObservation[] = [
      {
        id: 'urn:uuid:11111111-1111-4111-8111-111111111111',
        anchor: 'https://example.org/resource',
        rel: 'describedby',
        href: 'https://example.org/meta.ttl',
        activityId: '22222222-2222-4222-8222-222222222222',
        origin: { type: 'link-header', sourceUri: 'https://example.org/resource' },
        style: 'declared',
      },
    ];

    const ttl = renderLinkRelationsRtwlTurtle(observations, { includeProvenance: true });
    expect(ttl).toContain('@prefix prov: <http://www.w3.org/ns/prov#> .');
    expect(ttl).toContain('<urn:uuid:11111111-1111-4111-8111-111111111111> a rtwl:WebLink, prov:Entity ;');
    expect(ttl).toContain('prov:wasGeneratedBy <urn:uuid:22222222-2222-4222-8222-222222222222>');
    expect(ttl).toContain('prov:wasDerivedFrom <https://example.org/resource>');
    expect(ttl).toContain('a rtwl:Linkset, prov:Entity, prov:Collection ;');
    expect(ttl).toContain('rtwl:link <urn:uuid:11111111-1111-4111-8111-111111111111>');
    expect(ttl).toContain('prov:hadMember <urn:uuid:11111111-1111-4111-8111-111111111111>');

    const quadsFromTtl = new Parser().parse(ttl);
    expect(quadsFromTtl.length).toBeGreaterThanOrEqual(12);

    const linkQuads = relationToRtwlQuads(observations[0], { includeProvenance: true });
    const linksetQuads = relationsToProvLinksetQuads(observations);
    expect(linkQuads.some((q) => q.subject.value === 'urn:uuid:11111111-1111-4111-8111-111111111111')).toBe(true);
    expect(linksetQuads.some((q) => q.predicate.value === 'http://www.w3.org/ns/prov#hadMember')).toBe(true);
  });
});
