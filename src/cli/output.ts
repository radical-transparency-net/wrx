import { extname, isAbsolute, resolve } from 'node:path';

import { DataFactory, Parser, Writer } from 'n3';
import jsonld from 'jsonld';
import { logger } from '../core/logger';
import { RTWL_NS } from '../core/constants';
import { relationToRtwlQuads, relationsToProvLinksetQuads } from '../core/rtwl-quads';

import type { LinkRelationObservation } from '../core/types';
import type { ExtractedRDF } from '../core/types';

const MIME_BY_EXTENSION: Record<string, string> = {
  '.ttl': 'text/turtle',
  '.n3': 'text/n3',
  '.nt': 'application/n-triples',
  '.nq': 'application/n-quads',
  '.trig': 'application/trig',
  '.jsonld': 'application/ld+json',
  '.rdf': 'application/rdf+xml',
};

export interface ResolvedOutputTarget {
  path: string;
  mime: string;
  tripleCount?: number;
}

function normalizeMime(mime: string | undefined): string {
  return (mime ?? '').toLowerCase().trim();
}

function mimeToParserFormat(mime: string): string {
  switch (normalizeMime(mime)) {
    case 'text/turtle':
      return 'Turtle';
    case 'text/n3':
      return 'N3';
    case 'application/n-triples':
      return 'N-Triples';
    case 'application/n-quads':
      return 'N-Quads';
    case 'application/trig':
      return 'TriG';
    default:
      return '';
  }
}

function mimeToWriterFormat(mime: string): string {
  switch (normalizeMime(mime)) {
    case 'text/turtle':
      return 'Turtle';
    case 'text/n3':
      return 'N3';
    case 'application/n-triples':
      return 'N-Triples';
    case 'application/n-quads':
      return 'N-Quads';
    case 'application/trig':
      return 'TriG';
    default:
      return '';
  }
}

function parseRdfText(content: string, mime: string, baseIRI?: string): Promise<ReturnType<typeof DataFactory.quad>[]> {
  const normalizedMime = normalizeMime(mime);

  if (normalizedMime === 'application/ld+json') {
    return (async () => {
      const parsed = JSON.parse(content);
      // Fallback only: avoid remote context dereferencing when conversion fails.
      function stripRemoteContextUrls(obj: unknown): unknown {
        if (!obj || typeof obj !== 'object') return obj;
        if (Array.isArray(obj)) return obj.map(stripRemoteContextUrls);
        const jsonObject = obj as Record<string, unknown>;
        if (typeof jsonObject['@context'] === 'string') {
          return { ...jsonObject, '@context': {} };
        }
        if (typeof jsonObject['@context'] === 'object') {
          return { ...jsonObject, '@context': stripRemoteContextUrls(jsonObject['@context']) };
        }
        return jsonObject;
      }

      try {
        const nquads = await jsonld.toRDF(parsed, { format: 'application/n-quads', base: baseIRI });
        return parseRdfText(String(nquads), 'application/n-quads', baseIRI);
      } catch {
        const safeParsed = stripRemoteContextUrls(parsed);
        const nquads = await jsonld.toRDF(safeParsed, { format: 'application/n-quads', base: baseIRI });
        return parseRdfText(String(nquads), 'application/n-quads', baseIRI);
      }
    })();
  }

  const parserFormat = mimeToParserFormat(normalizedMime);
  if (!parserFormat) {
    throw new Error(`Unsupported RDF source MIME for merging: ${mime}`);
  }

  const parser = new Parser({ format: parserFormat as never, baseIRI });
  const quads: ReturnType<typeof DataFactory.quad>[] = [];

  return new Promise<ReturnType<typeof DataFactory.quad>[]>((resolve, reject) => {
    parser.parse(content, (error: unknown, quad?: ReturnType<typeof DataFactory.quad>) => {
      if (error) {
        reject(error);
        return;
      }

      if (quad) {
        quads.push(quad);
        return;
      }

      resolve(quads);
    });
  });
}

async function mergeRdfDocuments(
  documents: ExtractedRDF[],
  relations: LinkRelationObservation[],
  options?: { includeLinkProvenance?: boolean }
): Promise<ReturnType<typeof DataFactory.quad>[]> {
  const seen = new Set<string>();
  const merged: ReturnType<typeof DataFactory.quad>[] = [];
  const includeLinkProvenance = options?.includeLinkProvenance === true;

  const pushQuad = (quad: ReturnType<typeof DataFactory.quad>) => {
    const key = JSON.stringify(quad);
    if (seen.has(key)) return;
    seen.add(key);
    merged.push(quad);
  };

  for (const document of documents) {
    try {
      const quads = await parseRdfText(document.content, document.mime, (document as any).url || document.uri);
      for (const quad of quads) {
        pushQuad(quad);
      }
    } catch (error) {
      logger.warn({ error }, 'Skipping document for merging: %s', error instanceof Error ? error.message : String(error));
    }
  }

  for (const relation of relations) {
    for (const quad of relationToRtwlQuads(relation, { includeProvenance: includeLinkProvenance })) {
      pushQuad(quad);
    }
  }

  if (includeLinkProvenance && relations.length > 0) {
    for (const quad of relationsToProvLinksetQuads(relations)) {
      pushQuad(quad);
    }
  }

  return merged;
}

const DEFAULT_PREFIXES: Record<string, string> = {
  prov: 'http://www.w3.org/ns/prov#',
  rtwl: RTWL_NS,
  rdfs: 'http://www.w3.org/2000/01/rdf-schema#',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
};

async function serializeMergedQuads(
  quads: ReturnType<typeof DataFactory.quad>[],
  outputMime: string
): Promise<string> {
  const normalizedMime = normalizeMime(outputMime);

  if (normalizedMime === 'application/ld+json') {
    const writer = new Writer({ format: 'N-Quads' as never });
    writer.addQuads(quads as never);
    const nquads = await new Promise<string>((resolve, reject) => {
      writer.end((error: unknown, result?: string) => {
        if (error) {
          reject(error);
          return;
        }
        resolve(result ?? '');
      });
    });
    const json = await jsonld.fromRDF(nquads, { format: 'application/n-quads' });
    return `${JSON.stringify(json, null, 2)}\n`;
  }

  const writerFormat = mimeToWriterFormat(normalizedMime);
  if (!writerFormat) {
    throw new Error(`Unsupported output MIME for merged RDF serialization: ${outputMime}`);
  }

  const writer = new Writer({
    format: writerFormat as never,
    prefixes:
      normalizedMime === 'text/turtle' || normalizedMime === 'text/n3' || normalizedMime === 'application/trig'
        ? DEFAULT_PREFIXES
        : undefined,
  });
  writer.addQuads(quads as never);
  return await new Promise<string>((resolve, reject) => {
    writer.end((error: unknown, result?: string) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(result ?? '');
    });
  });
}

export function resolveOutputTarget(outputPath: string): ResolvedOutputTarget {
  const absolutePath = isAbsolute(outputPath) ? outputPath : resolve(process.cwd(), outputPath);
  const extension = extname(outputPath).toLowerCase();
  const mime = MIME_BY_EXTENSION[extension];

  if (!mime) {
    throw new Error(`Unsupported output extension for ${outputPath}`);
  }

  return { path: absolutePath, mime };
}

function canWriteAsIs(sourceMime: string, targetMime: string): boolean {
  const source = normalizeMime(sourceMime);
  const target = normalizeMime(targetMime);

  if (source === target) {
    return true;
  }

  if (source === 'application/n-triples' && (target === 'text/turtle' || target === 'text/n3')) {
    return true;
  }

  return false;
}

export async function serializeRdfForOutput(document: ExtractedRDF, outputMime: string): Promise<string> {
  const sourceMime = normalizeMime(document.mime);
  const targetMime = normalizeMime(outputMime);

  if (!sourceMime) {
    throw new Error('Cannot serialize RDF without a source MIME type');
  }

  if (sourceMime === targetMime) {
    return document.content;
  }

  if (sourceMime === 'application/rdf+xml' || targetMime === 'application/rdf+xml') {
    throw new Error(`RDF/XML conversion is not supported yet: ${sourceMime} → ${targetMime}`);
  }

  if (sourceMime === 'application/ld+json' && targetMime === 'application/ld+json') {
    return document.content;
  }

  if (canWriteAsIs(sourceMime, targetMime)) {
    return document.content;
  }

  try {
    const quads = await parseRdfText(document.content, sourceMime, (document as any).url || document.uri);
    return await serializeMergedQuads(quads, targetMime);
  } catch (error) {
    throw new Error(`Serialization from ${document.mime} to ${outputMime} failed: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export async function writeRdfOutput(document: ExtractedRDF, outputPath: string): Promise<ResolvedOutputTarget> {
  const target = resolveOutputTarget(outputPath);
  const serialized = await serializeRdfForOutput(document, target.mime);
  await Bun.write(target.path, serialized);

  let tripleCount: number | undefined;
  try {
    const quads = await parseRdfText(serialized, target.mime, (document as any).url || document.uri);
    tripleCount = quads.length;
  } catch (error) {
    // Ignore error if we cannot parse the output format (e.g. unsupported MIME)
  }

  return { ...target, tripleCount };
}

export async function serializeMergedRdf(
  documents: ExtractedRDF[],
  relations: LinkRelationObservation[],
  outputMime = 'text/turtle',
  options?: { includeLinkProvenance?: boolean }
): Promise<{ content: string; tripleCount: number }> {
  const merged = await mergeRdfDocuments(documents, relations, options);
  const content = await serializeMergedQuads(merged, outputMime);
  return { content, tripleCount: merged.length };
}

export async function writeMergedRdfOutput(
  documents: ExtractedRDF[],
  relations: LinkRelationObservation[],
  outputPath: string,
  options?: { includeLinkProvenance?: boolean }
): Promise<ResolvedOutputTarget> {
  const target = resolveOutputTarget(outputPath);
  const { content, tripleCount } = await serializeMergedRdf(documents, relations, target.mime, options);
  await Bun.write(target.path, content);
  return { ...target, tripleCount };
}
