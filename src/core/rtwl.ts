import { RTWL_NS } from './constants';
import type { LinkRelationObservation } from './types';

const PROV_NS = 'http://www.w3.org/ns/prov#';
const RDFS_NS = 'http://www.w3.org/2000/01/rdf-schema#';

/**
 * Generates a deterministic `urn:uuid:...` identifier from a string seed.
 * Zero-dependency so it works across CLI, harvesters, and browser bundles.
 */
export function createDeterministicUuidUrn(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  let h3 = 0x9e3779b9;
  let h4 = 0x12345678;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 0x85ebca6b) >>> 0;
    h3 = Math.imul(h3 ^ (ch * 31), 0xc2b2ae35) >>> 0;
    h4 = Math.imul(h4 ^ (ch + 17), 0x27d4eb2f) >>> 0;
  }
  const hex =
    h1.toString(16).padStart(8, '0') +
    h2.toString(16).padStart(8, '0') +
    h3.toString(16).padStart(8, '0') +
    h4.toString(16).padStart(8, '0');
  return `urn:uuid:${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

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

function renderAttrValueForTurtle(_key: string, value: string): string {
  const trimmed = value.trim();
  if (isAbsoluteUri(trimmed)) {
    return `<${trimmed}>`;
  }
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
 * Serializes observed web links to Turtle using the `rtwl:` reification vocabulary
 * (`rtwl:WebLink`, `rtwl:anchor`, `rtwl:rel`, `rtwl:href`, `rtwl:attribute`, `rtwl:TargetAttribute`).
 * When `includeProvenance` is true, named `urn:uuid:` subjects, `prov:Entity`,
 * `prov:wasGeneratedBy`, `prov:wasDerivedFrom`, and `rtwl:Linkset` containers are emitted.
 */
export function renderLinkRelationsRtwlTurtle(
  relations: LinkRelationObservation[],
  options?: { includeProvenance?: boolean }
): string {
  if (!relations || relations.length === 0) {
    return '';
  }

  const includeProvenance = options?.includeProvenance === true;
  const lines: string[] = [`@prefix rtwl: <${RTWL_NS}> .`];
  if (includeProvenance) {
    lines.push(`@prefix prov: <${PROV_NS}> .`);
    lines.push(`@prefix rdfs: <${RDFS_NS}> .`);
  }
  lines.push('');

  const linksetGroups = new Map<
    string,
    { uri: string; sourceUri: string; activityId: string; originType: string; linkIds: string[] }
  >();

  for (const rel of relations) {
    const anchor = (rel.anchor ?? rel.href).trim();
    const attrs = collectTargetAttributes(rel);
    const subject = includeProvenance && rel.id ? `<${rel.id}>` : '[]';
    const rdfTypes =
      includeProvenance && rel.id ? 'rtwl:WebLink, prov:Entity' : 'rtwl:WebLink';

    lines.push(`${subject} a ${rdfTypes} ;`);
    lines.push(`   rtwl:anchor <${anchor}> ;`);
    lines.push(`   rtwl:rel ${renderRelForTurtle(rel.rel)} ;`);

    const extraStatements: string[] = [];
    if (includeProvenance && rel.id) {
      if (rel.activityId) {
        extraStatements.push(`   prov:wasGeneratedBy <urn:uuid:${rel.activityId}>`);
      }
      if (rel.origin?.sourceUri) {
        extraStatements.push(`   prov:wasDerivedFrom <${rel.origin.sourceUri}>`);
      }
      if (rel.activityId && rel.origin?.sourceUri && rel.style !== 'transport') {
        const originType = rel.origin.type ?? 'link-header';
        const groupKey = `${rel.activityId}::${originType}::${rel.origin.sourceUri}`;
        let group = linksetGroups.get(groupKey);
        if (!group) {
          group = {
            uri: createDeterministicUuidUrn(`linkset::${groupKey}`),
            sourceUri: rel.origin.sourceUri,
            activityId: rel.activityId,
            originType,
            linkIds: [],
          };
          linksetGroups.set(groupKey, group);
        }
        if (!group.linkIds.includes(rel.id)) {
          group.linkIds.push(rel.id);
        }
      }
    }

    if (attrs.length === 0 && extraStatements.length === 0) {
      lines.push(`   rtwl:href <${rel.href.trim()}> .`);
    } else {
      lines.push(`   rtwl:href <${rel.href.trim()}> ;`);
      for (let i = 0; i < extraStatements.length; i++) {
        const isLast = i === extraStatements.length - 1 && attrs.length === 0;
        lines.push(`${extraStatements[i]}${isLast ? ' .' : ' ;'}`);
      }
      if (attrs.length > 0) {
        const attrBlocks = attrs.map(({ key, value }) => {
          return [
            '       a rtwl:TargetAttribute ;',
            `       rtwl:key "${escapeTurtleLiteral(key)}" ;`,
            `       rtwl:value ${renderAttrValueForTurtle(key, value)}`,
          ].join('\n');
        });

        lines.push(`   rtwl:attribute [\n${attrBlocks.join('\n   ] , [\n')}\n   ] .`);
      }
    }

    lines.push('');
  }

  for (const group of linksetGroups.values()) {
    lines.push(`<${group.uri}> a rtwl:Linkset, prov:Entity, prov:Collection ;`);
    lines.push(`   rdfs:label "Observed Linkset (${escapeTurtleLiteral(group.originType)})" ;`);
    lines.push(`   prov:wasGeneratedBy <urn:uuid:${group.activityId}> ;`);
    lines.push(`   prov:wasDerivedFrom <${group.sourceUri}> ;`);
    for (let i = 0; i < group.linkIds.length; i++) {
      const linkId = group.linkIds[i];
      lines.push(`   rtwl:link <${linkId}> ;`);
      const isLast = i === group.linkIds.length - 1;
      lines.push(`   prov:hadMember <${linkId}>${isLast ? ' .' : ' ;'}`);
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd();
}
