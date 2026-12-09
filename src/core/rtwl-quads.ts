import { DataFactory, type Quad } from 'n3';
import { RTWL_NS } from './constants';
import { collectTargetAttributes, isAbsoluteUri } from './rtwl';
import type { LinkRelationObservation } from './types';

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

/**
 * Maps a single observed web link to RDF quads using the Radical Transparency
 * Web Linking vocabulary (`rtwl:`, https://w3id.org/rt/ns/weblink#).
 *
 * Follows https://radical-transparency.net/spec-linkset-usage-patterns/#mapping-linksets-to-rdf-triples
 */
export function relationToRtwlQuads(relation: LinkRelationObservation): Quad[] {
  const linkNode = DataFactory.blankNode();
  const anchorUri = (relation.anchor ?? relation.href).trim();
  const relValue = relation.rel.trim();
  const hrefUri = relation.href.trim();

  const quads: Quad[] = [
    DataFactory.quad(
      linkNode,
      DataFactory.namedNode(RDF_TYPE),
      DataFactory.namedNode(`${RTWL_NS}WebLink`)
    ),
    DataFactory.quad(
      linkNode,
      DataFactory.namedNode(`${RTWL_NS}anchor`),
      DataFactory.namedNode(anchorUri)
    ),
    DataFactory.quad(
      linkNode,
      DataFactory.namedNode(`${RTWL_NS}rel`),
      isAbsoluteUri(relValue)
        ? DataFactory.namedNode(relValue)
        : DataFactory.literal(relValue)
    ),
    DataFactory.quad(
      linkNode,
      DataFactory.namedNode(`${RTWL_NS}href`),
      DataFactory.namedNode(hrefUri)
    ),
  ];

  const attrs = collectTargetAttributes(relation);
  for (const { key, value } of attrs) {
    const attrNode = DataFactory.blankNode();
    quads.push(
      DataFactory.quad(linkNode, DataFactory.namedNode(`${RTWL_NS}attribute`), attrNode),
      DataFactory.quad(
        attrNode,
        DataFactory.namedNode(RDF_TYPE),
        DataFactory.namedNode(`${RTWL_NS}TargetAttribute`)
      ),
      DataFactory.quad(
        attrNode,
        DataFactory.namedNode(`${RTWL_NS}key`),
        DataFactory.literal(key)
      ),
      DataFactory.quad(
        attrNode,
        DataFactory.namedNode(`${RTWL_NS}value`),
        isAbsoluteUri(value)
          ? DataFactory.namedNode(value)
          : DataFactory.literal(value)
      )
    );
  }

  return quads;
}
