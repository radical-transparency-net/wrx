import type { ExtractedRDF, LinkRelationObservation, RDFOverview } from '../core/types';
import { collectLinkRelationsForUri } from './link-relations';
import {
  extractAllRDF,
  extractProfileRDF,
  extractRDF,
  setLogLevel,
} from '../../wrx.ts';
import { logger } from '../core/logger';
import { getCliUsage, parseCliArgs } from './args';
import { serializeMergedRdf, writeMergedRdfOutput, writeRdfOutput } from './output';

function mergeRelations(
  primary: LinkRelationObservation[],
  secondary: LinkRelationObservation[]
): LinkRelationObservation[] {
  const merged = [...primary];
  const seen = new Set(
    merged.map((r) => `${r.anchor ?? r.href}::${r.rel}::${r.href}::${r.style ?? 'declared'}`)
  );
  for (const rel of secondary) {
    const key = `${rel.anchor ?? rel.href}::${rel.rel}::${rel.href}::${rel.style ?? 'declared'}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push(rel);
    }
  }
  return merged;
}

function collectProfileValues(relations: LinkRelationObservation[]): string[] {
  const profiles = new Set<string>();
  for (const relation of relations) {
    if (relation.rel === 'profile') {
      profiles.add(relation.href);
    }
    for (const option of relation.options ?? []) {
      const optionName = (option.name ?? '').toLowerCase();
      const optionValue = (option.value ?? '').trim();
      if (optionName === 'profile' && optionValue) {
        profiles.add(optionValue);
      }
    }
  }
  return [...profiles];
}

function printHelp(): void {
  console.log(getCliUsage());
}

function selectPrimaryRdf(overview: RDFOverview & { found?: ExtractedRDF[] }): ExtractedRDF | null {
  return overview.found?.[0] ?? null;
}

async function writeOutputIfRequested(parsed: ReturnType<typeof parseCliArgs>, rdf: ExtractedRDF | null): Promise<void> {
  if (!parsed.output) {
    return;
  }

  if (!rdf) {
    throw new Error('Cannot write output because no RDF was discovered');
  }

  const target = await writeRdfOutput(rdf, parsed.output);
  logger.info({ path: target.path, mime: target.mime, triples: target.tripleCount }, 'Saved RDF output to %s (%d triples)', target.path, target.tripleCount);
}

async function writeMergedOutputIfRequested(
  parsed: ReturnType<typeof parseCliArgs>,
  documents: ExtractedRDF[],
  relations: LinkRelationObservation[],
  options?: { includeLinkProvenance?: boolean }
): Promise<void> {
  if (!parsed.output) {
    return;
  }

  if (documents.length === 0 && relations.length === 0) {
    throw new Error('Cannot write output because no RDF was discovered');
  }

  const target = await writeMergedRdfOutput(documents, relations, parsed.output, options);
  logger.info({ path: target.path, mime: target.mime, triples: target.tripleCount }, 'Saved merged RDF output to %s (%d triples)', target.path, target.tripleCount);
}

export async function runWrxCli(args: string[] = process.argv.slice(2)): Promise<void> {
  let parsed;
  try {
    parsed = parseCliArgs(args);
  } catch (error) {
    logger.error(error instanceof Error ? error.message : String(error));
    return;
  }

  if (parsed.help) {
    printHelp();
    return;
  }

  const url = parsed.input ?? null;
  if (!url) {
    printHelp();
    return;
  }

  if (parsed.verbose) {
    setLogLevel('debug');
  }

  let outputDocument: ExtractedRDF | null = null;
  let mergedDocuments: ExtractedRDF[] = [];
  let mergedRelations: LinkRelationObservation[] = [];
  let overview: RDFOverview | null = null;

  if (parsed.profile) {
    overview = await extractProfileRDF(url);
    mergedDocuments = (overview.found ?? []).filter((doc) => Boolean(doc));
    outputDocument = selectPrimaryRdf(overview);

    if (parsed.extendLinks) {
      const extraRelations = await collectLinkRelationsForUri(url);
      mergedRelations = mergeRelations(overview.linkRelations ?? [], extraRelations);
    } else {
      mergedRelations = overview.linkRelations ?? [];
    }

    if (parsed.provenance && overview.provenance) {
      mergedDocuments.push({
        uri: url,
        content: overview.provenance,
        mime: 'text/turtle',
        format: 'turtle',
        source: 'provenance',
      });
    }

    const composition = overview.profileComposition;
    const profiles = composition?.all ?? collectProfileValues(mergedRelations);
    logger.info(
      {
        declared: composition?.declared ?? profiles,
        inferred: composition?.inferred ?? [],
        profiles,
        count: profiles.length,
        profileRdfDocs: overview.profileRdf?.length ?? 0,
      },
      'Profiles discovered: %d (%d declared, %d inferred via Step 5, %d profile RDF payloads)',
      profiles.length,
      composition?.declared.length ?? profiles.length,
      composition?.inferred.length ?? 0,
      overview.profileRdf?.length ?? 0
    );
  } else if (parsed.all || parsed.report) {
    overview = await extractAllRDF(url);
    mergedDocuments = (overview.found ?? []).filter((doc) => Boolean(doc));
    outputDocument = selectPrimaryRdf(overview);

    if (parsed.extendLinks) {
      const extraRelations = await collectLinkRelationsForUri(url);
      mergedRelations = mergeRelations(overview.linkRelations ?? [], extraRelations);
    } else {
      mergedRelations = overview.linkRelations ?? [];
    }

    if (parsed.provenance && overview.provenance) {
      mergedDocuments.push({
        uri: url,
        content: overview.provenance,
        mime: 'text/turtle',
        format: 'turtle',
        source: 'provenance',
      });
    }

    if (parsed.report && overview.trace) {
      for (const step of overview.trace) {
        logger.info(
          { stage: step.stage, label: step.label, found: step.found, hits: step.hits.length },
          'Trace %s: %s (%d hit(s))',
          step.label,
          step.found ? 'HIT' : 'MISS',
          step.hits.length
        );
      }
    }
  } else {
    const result = await extractRDF(url);
    outputDocument = result;

    if (parsed.extendLinks) {
      const extraRelations = await collectLinkRelationsForUri(url);
      mergedRelations = mergeRelations(result?.linkRelations ?? [], extraRelations);
    }

    if (result) {
      mergedDocuments = [result];
      if (parsed.provenance && result.provenance) {
        mergedDocuments.push({
          uri: url,
          content: result.provenance,
          mime: 'text/turtle',
          format: 'turtle',
          source: 'provenance',
        });
      }
    }
  }

  const relationsForRdf = parsed.extendLinks ? mergedRelations : [];

  try {
    if (parsed.output) {
      if (
        parsed.extendLinks ||
        parsed.all ||
        parsed.report ||
        parsed.profile ||
        parsed.provenance ||
        mergedDocuments.length > 1 ||
        relationsForRdf.length > 0
      ) {
        await writeMergedOutputIfRequested(parsed, mergedDocuments, relationsForRdf, {
          includeLinkProvenance: parsed.provenance,
        });
      } else {
        await writeOutputIfRequested(parsed, outputDocument);
      }
    }
  } catch (error) {
    logger.error(error instanceof Error ? error.message : String(error));
  }

  if (!parsed.output) {
    const needsMergedSerialization =
      parsed.provenance ||
      parsed.extendLinks ||
      ((parsed.all || parsed.report || parsed.profile) && mergedDocuments.length > 1);

    if (needsMergedSerialization) {
      if (mergedDocuments.length > 0 || relationsForRdf.length > 0) {
        const { content } = await serializeMergedRdf(mergedDocuments, relationsForRdf, 'text/turtle', {
          includeLinkProvenance: parsed.provenance,
        });
        console.log(content.trimEnd());
      } else {
        logger.warn({ uri: url }, 'No RDF was discovered for %s', url);
      }
    } else if (parsed.all || parsed.report || parsed.profile) {
      if (mergedDocuments.length === 1) {
        console.log(mergedDocuments[0].content);
      } else {
        logger.warn({ uri: url }, 'No RDF was discovered for %s', url);
      }
    } else if (outputDocument) {
      console.log(outputDocument.content);
    } else {
      logger.warn({ uri: url }, 'No RDF was discovered for %s', url);
    }
  }
}
