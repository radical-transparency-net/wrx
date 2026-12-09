import { DataFactory, type Quad } from 'n3';
import { RTWL_NS } from './constants';
import type { LinkRelationObservation } from './types';

const RDF_TYPE = 'http://www.w3.org/1999/02/22-rdf-syntax-ns#type';

/**
 * Checks whether a string looks like an absolute URI with a valid scheme.
 */
export function isAbsoluteUri(value: string): boolean {
  return /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(value.trim());
}

function escapeTurtleLiteral(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\n')
    .replace(/\r/g, '\\r');
}

function renderRelForTurtle(rel: string): string {
  return isAbsoluteUri(rel) ? `<${rel.trim()}>` : `"${escapeTurtleLiteral(rel.trim())}"`;
}

function renderAttrValueForTurtle(key: string, value: string): string {
  const trimmed = value.trim();
  if (isAbsoluteUri(trimmed)) {
    return `<${trimmed}>`;
  }
  // Keep literals quoted per rtwl:TargetAttribute spec
  return `"${escapeTurtleLiteral(trimmed)}"`;
}

/**
 * Collects deduplicated key/value target attributes from a LinkRelationObservation,
 * covering top-level fields (`title`, `hreflang`, `media`) and `options`.
 */
export function collectTargetAttributes(
  relation: LinkRelationObservation
): Array<{ key: string; value: string }> {
  const attrs: Array<{ key: string; value: string }> = [];
  const seen = new Set<string>();

  function pushAttr(rawKey: string, rawVal: string | undefined) {
    const key = (rawKey ?? '').trim();
    const value = (rawVal ?? '').trim();
    if (!key || !value) return;
    const dedupeKey = `${key.toLowerCase()}::${value}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    attrs.push({ key, value });
  }

  for (const opt of relation.options ?? []) {
    pushAttr(opt.name, opt.value);
  }
  pushAttr('title', relation.title);
  pushAttr('hreflang', relation.hreflang);
  pushAttr('media', relation.media);

  return attrs;
}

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

/**
 * Serializes observed web links to Turtle using the `rtwl:` reification vocabulary
 * (`rtwl:WebLink`, `rtwl:anchor`, `rtwl:rel`, `rtwl:href`, `rtwl:attribute`, `rtwl:TargetAttribute`).
 */
export function renderLinkRelationsRtwlTurtle(relations: LinkRelationObservation[]): string {
  if (!relations || relations.length === 0) {
    return '';
  }

  const lines: string[] = [`@prefix rtwl: <${RTWL_NS}> .`, ''];

  for (const rel of relations) {
    const anchor = (rel.anchor ?? rel.href).trim();
    const attrs = collectTargetAttributes(rel);

    lines.push('[] a rtwl:WebLink ;');
    lines.push(`   rtwl:anchor <${anchor}> ;`);
    lines.push(`   rtwl:rel ${renderRelForTurtle(rel.rel)} ;`);

    if (attrs.length === 0) {
      lines.push(`   rtwl:href <${rel.href.trim()}> .`);
    } else {
      lines.push(`   rtwl:href <${rel.href.trim()}> ;`);
      const attrBlocks = attrs.map(({ key, value }) => {
        return [
          '       a rtwl:TargetAttribute ;',
          `       rtwl:key "${escapeTurtleLiteral(key)}" ;`,
          `       rtwl:value ${renderAttrValueForTurtle(key, value)}`,
        ].join('\n');
      });

      lines.push(`   rtwl:attribute [\n${attrBlocks.join('\n   ] , [\n')}\n   ] .`);
    }

    lines.push('');
  }

  return lines.join('\n').trimEnd();
}
