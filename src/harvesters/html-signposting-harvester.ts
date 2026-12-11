import type { ExtractedRDF, LinkRelationOption } from '../core/types';
import { addObservedLink, type HarvesterContext } from './types';
import { RDF_ACCEPT, DEFAULT_USER_AGENT, WRX_STRATEGIES } from '../core/constants';
import { logger } from '../core/logger';
import { baseMime, isRDFMime } from '../core/utils';
import { parseHtmlDiscovery } from '../parsers/html-link';
import { harvestLinksetRecursive } from './link-header-harvester';

const HTML_PLAN_URI = WRX_STRATEGIES.STEP_3_HTML.uri;
const HTML_PLAN_LABEL = WRX_STRATEGIES.STEP_3_HTML.label;

export async function harvestHtmlSignposting(ctx: HarvesterContext): Promise<ExtractedRDF[]> {
  const hits: ExtractedRDF[] = [];
  let htmlText = '';

  if (ctx.initialMime === 'text/html' && ctx.initialBody) {
    htmlText = ctx.initialBody;
  } else {
    // If not HTML from initial response, attempt fetching conceptual URI with text/html
    const targetUrl = ctx.conceptualUri || ctx.targetUri;
    if (ctx.visitedUrls.has(targetUrl + '#html')) return hits;
    ctx.visitedUrls.add(targetUrl + '#html');

    try {
      logger.info({ url: targetUrl, stage: 3 }, 'Stage 3: Fetching HTML for signposting %s', targetUrl);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), ctx.timeout);
      const res = await fetch(targetUrl, {
        headers: {
          'Accept': 'text/html, application/xhtml+xml;q=0.9',
          'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
        },
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (res.ok) {
        const mime = baseMime(res.headers.get('content-type') || '');
        if (mime === 'text/html' || mime === 'application/xhtml+xml') {
          htmlText = await res.text();
        }
      }
    } catch {
      return hits;
    }
  }

  if (!htmlText) return hits;

  const actId = ctx.tracker.startActivity(HTML_PLAN_LABEL, HTML_PLAN_URI, HTML_PLAN_LABEL);
  if (ctx.lastActivityId) {
    ctx.tracker.recordInformedBy(actId, ctx.lastActivityId);
  }
  ctx.lastActivityId = actId;
  ctx.tracker.recordUsage(actId, ctx.targetUri);

  try {
    const discovery = parseHtmlDiscovery(htmlText, ctx.targetUri);

    // Update conceptual URI if found in HTML
    if (discovery.selfConceptualUri) {
      ctx.conceptualUri = discovery.selfConceptualUri;
    }

    // Record all HTML <link> elements as observed links
    const observedLinkByHref = new Map<string, string>();
    for (const link of discovery.links) {
      const opts: LinkRelationOption[] = [];
      if (link.type) opts.push({ name: 'type', value: link.type });
      if (link.profile) opts.push({ name: 'profile', value: link.profile });
      for (const relToken of link.rel) {
        const obs = addObservedLink(ctx, {
          anchor: ctx.targetUri,
          rel: relToken,
          href: link.href,
          title: link.title,
          options: opts.length > 0 ? opts : undefined,
          style: 'declared',
          origin: { type: 'html', sourceUri: ctx.targetUri },
          activityId: actId,
        });
        if (obs?.id && !observedLinkByHref.has(link.href)) {
          observedLinkByHref.set(link.href, obs.id);
        }
      }
    }

    // 1. Yield embedded scripts directly
    for (const embedded of discovery.embeddedRdf) {
      const outputUri = `${ctx.targetUri}#metadata-embedded-${hits.length + 1}`;
      ctx.tracker.recordOutput(outputUri, embedded.content, actId, HTML_PLAN_URI, ctx.targetUri);

      hits.push({
        uri: ctx.targetUri,
        url: ctx.targetUri,
        content: embedded.content,
        mime: embedded.mime,
        format: embedded.mime,
        source: 'embedded-script',
      });
    }

    // 2. Fetch linked metadata (<link rel="describedby"> or rel="alternate") and HTML linksets
    for (const link of discovery.links) {
      if (link.rel.includes('linkset')) {
        const linksetRes = await harvestLinksetRecursive(link.href, ctx, actId, 0);
        hits.push(...linksetRes.hits);
        if (hits.length > 0 && !ctx.all) return hits;
        continue;
      }

      if (!link.rel.includes('describedby') && !link.rel.includes('alternate')) {
        continue;
      }

      const linkTarget = link.href;
      if (ctx.visitedUrls.has(linkTarget)) continue;
      ctx.visitedUrls.add(linkTarget);

      try {
        logger.info({ url: linkTarget, stage: 3 }, 'Stage 3: Fetching HTML signposting target %s', linkTarget);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ctx.timeout);
        const res = await fetch(linkTarget, {
          headers: {
            'Accept': RDF_ACCEPT,
            'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
          },
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (res.ok) {
          const mime = baseMime(res.headers.get('content-type') || '');
          const body = await res.text();

          if (isRDFMime(mime) && body.trim().length > 0) {
            const outputUri = `${ctx.targetUri}#metadata`;
            const triggerLinkId = observedLinkByHref.get(linkTarget);

            ctx.tracker.recordDerivation(linkTarget, ctx.targetUri, actId, HTML_PLAN_URI);
            if (triggerLinkId) {
              ctx.tracker.recordDerivation(linkTarget, triggerLinkId, actId, HTML_PLAN_URI);
            }
            ctx.tracker.recordOutput(
              outputUri,
              body,
              actId,
              HTML_PLAN_URI,
              linkTarget,
              triggerLinkId ? [triggerLinkId] : []
            );

            hits.push({
              uri: ctx.targetUri,
              url: res.url || linkTarget,
              content: body,
              mime,
              format: mime,
              source: 'signposting-html-link',
            });
            if (!ctx.all) return hits;
          }
        }
      } catch {
        // Link fetch failure handled gracefully
      }
    }
  } finally {
    ctx.tracker.endActivity(actId);
  }

  return hits;
}
