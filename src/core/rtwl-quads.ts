import { DataFactory, type Quad } from 'n3';
import { RTWL_NS } from './constants';
import { collectTargetAttributes, createDeterministicUuidUrn, isAbsoluteUri } from './rtwl';
import type { LinkRelationObservation } from './types';

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';
const RDFS_LABEL = 'http://www.w3.org/2000/01/rdf-schema#label';
const PROV_NS = 'http://www.w3.org/ns/prov#';

/**
 * Maps a single observed web link to RDF quads using the Radical Transparency
 * Web Linking vocabulary (`rtwl:`, https://w3id.org/rt/ns/weblink#).
 *
 * When `options.includeProvenance` is true and `relation.id` is set, the link
 * node is emitted as a named `urn:uuid:` `prov:Entity` linked to its generating
 * `prov:Activity` (`prov:wasGeneratedBy`) and source entity (`prov:wasDerivedFrom`).
 *
 * Follows https://radical-transparency.net/spec-linkset-usage-patterns/#mapping-linksets-to-rdf-triples
 */
export function relationToRtwlQuads(
  relation: LinkRelationObservation,
  options?: { includeProvenance?: boolean }
): Quad[] {
  const includeProvenance = options?.includeProvenance === true;
  const linkNode =
    includeProvenance && relation.id
      ? DataFactory.namedNode(relation.id)
      : DataFactory.blankNode();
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

  if (includeProvenance && relation.id) {
    quads.push(
      DataFactory.quad(
        linkNode,
        DataFactory.namedNode(RDF_TYPE),
        DataFactory.namedNode(`${PROV_NS}Entity`)
      )
    );
    if (relation.activityId) {
      quads.push(
        DataFactory.quad(
          linkNode,
          DataFactory.namedNode(`${PROV_NS}wasGeneratedBy`),
          DataFactory.namedNode(`urn:uuid:${relation.activityId}`)
        )
      );
    }
    if (relation.origin?.sourceUri) {
      quads.push(
        DataFactory.quad(
          linkNode,
          DataFactory.namedNode(`${PROV_NS}wasDerivedFrom`),
          DataFactory.namedNode(relation.origin.sourceUri)
        )
      );
    }
  }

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

/**
 * Emits `rtwl:Linkset` / `prov:Collection` container quads grouping observed
 * `rtwl:WebLink` entities by `(activityId, originType, sourceUri)`.
 */
export function relationsToProvLinksetQuads(relations: LinkRelationObservation[]): Quad[] {
  const groups = new Map<
    string,
    { uri: string; sourceUri: string; activityId: string; originType: string; linkIds: string[] }
  >();

  for (const rel of relations) {
    if (!rel.id || !rel.activityId || !rel.origin?.sourceUri || rel.style === 'transport') {
      continue;
    }
    const originType = rel.origin.type ?? 'link-header';
    const key = `${rel.activityId}::${originType}::${rel.origin.sourceUri}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        uri: createDeterministicUuidUrn(`linkset::${key}`),
        sourceUri: rel.origin.sourceUri,
        activityId: rel.activityId,
        originType,
        linkIds: [],
      };
      groups.set(key, group);
    }
    if (!group.linkIds.includes(rel.id)) {
      group.linkIds.push(rel.id);
    }
  }

  const quads: Quad[] = [];
  for (const group of groups.values()) {
    const linksetNode = DataFactory.namedNode(group.uri);
    const activityNode = DataFactory.namedNode(`urn:uuid:${group.activityId}`);
    const sourceNode = DataFactory.namedNode(group.sourceUri);

    quads.push(
      DataFactory.quad(linksetNode, DataFactory.namedNode(RDF_TYPE), DataFactory.namedNode(`${RTWL_NS}Linkset`)),
      DataFactory.quad(linksetNode, DataFactory.namedNode(RDF_TYPE), DataFactory.namedNode(`${PROV_NS}Entity`)),
      DataFactory.quad(linksetNode, DataFactory.namedNode(RDF_TYPE), DataFactory.namedNode(`${PROV_NS}Collection`)),
      DataFactory.quad(linksetNode, DataFactory.namedNode(RDFS_LABEL), DataFactory.literal(`Observed Linkset (${group.originType})`)),
      DataFactory.quad(linksetNode, DataFactory.namedNode(`${PROV_NS}wasGeneratedBy`), activityNode),
      DataFactory.quad(linksetNode, DataFactory.namedNode(`${PROV_NS}wasDerivedFrom`), sourceNode)
    );

    for (const linkId of group.linkIds) {
      const linkNode = DataFactory.namedNode(linkId);
      quads.push(
        DataFactory.quad(linksetNode, DataFactory.namedNode(`${RTWL_NS}link`), linkNode),
        DataFactory.quad(linksetNode, DataFactory.namedNode(`${PROV_NS}hadMember`), linkNode)
      );
    }
  }

  return quads;
}
