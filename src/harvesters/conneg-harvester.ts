import type { ExtractedRDF } from '../core/types';
import { addObservedLink, type HarvesterContext } from './types';
import { RDF_ACCEPT, RDF_MIMES, DEFAULT_USER_AGENT, WRX_STRATEGIES } from '../core/constants';
import { logger } from '../core/logger';
import { baseMime, isRDFMime } from '../core/utils';

const CONNEG_PLAN_URI = WRX_STRATEGIES.STEP_1_CONNEG.uri;
const CONNEG_PLAN_LABEL = WRX_STRATEGIES.STEP_1_CONNEG.label;

export async function harvestConneg(ctx: HarvesterContext): Promise<ExtractedRDF[]> {
  const hits: ExtractedRDF[] = [];
  const actId = ctx.tracker.startActivity(CONNEG_PLAN_LABEL, CONNEG_PLAN_URI, CONNEG_PLAN_LABEL);
  if (ctx.lastActivityId) {
    ctx.tracker.recordInformedBy(actId, ctx.lastActivityId);
  }
  ctx.lastActivityId = actId;
  ctx.tracker.recordUsage(actId, ctx.targetUri);

  try {
    if (ctx.all) {
      const seenMimes = new Set<string>();
      for (const mime of RDF_MIMES) {
        try {
          logger.info({ uri: ctx.targetUri, mime, stage: 1 }, 'Stage 1: Fetching %s (Accept: %s)', ctx.targetUri, mime);
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), ctx.timeout);
          const res = await fetch(ctx.targetUri, {
            headers: {
              'Accept': mime,
              'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
            },
            signal: controller.signal,
          });
          clearTimeout(timer);

          if (res.url && res.url !== ctx.targetUri) {
            addObservedLink(ctx, {
              anchor: ctx.targetUri,
              rel: 'redirect',
              href: res.url,
              style: 'transport',
              origin: { type: 'transport', sourceUri: ctx.targetUri },
              activityId: actId,
            });
          }

          if (res.ok) {
            const resCt = baseMime(res.headers.get('content-type') || '');
            const body = await res.text();
            if (!ctx.initialResponse) {
              ctx.initialResponse = res;
              ctx.initialMime = resCt;
              ctx.initialBody = body;
            }
            if (isRDFMime(resCt) && body.trim().length > 0 && !seenMimes.has(resCt)) {
              seenMimes.add(resCt);
              logger.info({ uri: ctx.targetUri, mime: resCt, chars: body.length, stage: 1 }, 'Stage 1: Retrieved %s (%d chars)', resCt, body.length);
              const outputUri = `${ctx.targetUri}#metadata-${resCt}`;
              ctx.tracker.recordOutput(outputUri, body, actId, CONNEG_PLAN_URI, ctx.targetUri);
              hits.push({
                uri: ctx.targetUri,
                url: res.url || ctx.targetUri,
                content: body,
                mime: resCt,
                format: resCt,
                source: 'content-negotiation',
              });
            }
          }
        } catch {
          // ignore individual probe failure
        }
      }
    } else {
      let res = ctx.initialResponse;
      if (!res) {
        logger.info({ uri: ctx.targetUri, accept: RDF_ACCEPT, stage: 1 }, 'Stage 1: Fetching %s (Accept: RDF)', ctx.targetUri);
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), ctx.timeout);
        res = await fetch(ctx.targetUri, {
          headers: {
            'Accept': `${RDF_ACCEPT}, text/html;q=0.9, */*;q=0.1`,
            'User-Agent': ctx.userAgent || DEFAULT_USER_AGENT,
          },
          signal: controller.signal,
        });
        clearTimeout(timer);
        ctx.initialResponse = res;
      }

      if (res.url && res.url !== ctx.targetUri) {
        addObservedLink(ctx, {
          anchor: ctx.targetUri,
          rel: 'redirect',
          href: res.url,
          style: 'transport',
          origin: { type: 'transport', sourceUri: ctx.targetUri },
          activityId: actId,
        });
      }

      const contentType = res.headers.get('content-type') || '';
      const mime = baseMime(contentType);
      ctx.initialMime = mime;

      const bodyText = await res.text();
      ctx.initialBody = bodyText;

      if (res.ok && isRDFMime(mime) && bodyText.trim().length > 0) {
        const outputUri = `${ctx.targetUri}#metadata`;
        ctx.tracker.recordOutput(outputUri, bodyText, actId, CONNEG_PLAN_URI, ctx.targetUri);

        hits.push({
          uri: ctx.targetUri,
          url: res.url || ctx.targetUri,
          content: bodyText,
          mime,
          format: mime,
          source: 'content-negotiation',
        });
      }
    }
  } catch {
    // Network or abort errors handled gracefully
  } finally {
    ctx.tracker.endActivity(actId);
  }

  return hits;
}
