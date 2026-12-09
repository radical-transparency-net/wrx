import type { LinkRelationObservation, LinkRelationOption } from '../core/types';
import { DEFAULT_USER_AGENT } from '../core/constants';
import { parseRfc8288LinkHeader } from '../parsers/rfc8288-link';
import { parseHtmlDiscovery } from '../parsers/html-link';
import { parseLinksetJson, parseLinksetText, type LinksetEntry } from '../parsers/rfc9264-linkset';
import { baseMime, isLinksetMime } from '../core/utils';

const MAX_LINKSET_DEPTH = 3;
const MAX_LINKSETS = 15;

function extractAllOptions(record: Record<string, unknown>): LinkRelationOption[] | undefined {
  const skip = new Set(['uri', 'href', 'rel', 'anchor', 'title', 'hreflang', 'media']);
  const opts: LinkRelationOption[] = [];
  for (const [k, v] of Object.entries(record)) {
    if (skip.has(k) || v === undefined || v === null) continue;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      const val = String(v).trim();
      if (val) opts.push({ name: k, value: val });
    }
  }
  return opts.length > 0 ? opts : undefined;
}

function isChildLinksetItem(entry: LinksetEntry): boolean {
  if (!entry.rel.includes('item')) return false;
  if (entry.type && (isLinksetMime(entry.type) || entry.type.includes('linkset'))) {
    return true;
  }
  const lower = entry.href.toLowerCase();
  return lower.endsWith('.ls.json') || lower.endsWith('.linkset.json') || lower.includes('linkset');
}

/**
 * Collects modeled web-link relations from HTTP `Link` headers, HTML `<link>` tags,
 * and RFC 9264 Linksets (including RT-P08 recursive `rel="item"` split linksets)
 * for CLI `--extend-links`, `--profile`, and SDK `extractLinkRelations(uri)`.
 */
export async function collectLinkRelationsForUri(uri: string): Promise<LinkRelationObservation[]> {
  const relations: LinkRelationObservation[] = [];
  const seen = new Set<string>();
  const visitedLinksets = new Set<string>();

  function addRel(
    anchor: string,
    rel: string,
    href: string,
    originType: 'linkset' | 'html' | 'link-header',
    originUri: string,
    extras?: {
      title?: string;
      hreflang?: string;
      media?: string;
      options?: LinkRelationOption[];
    }
  ) {
    const key = `${anchor}::${rel}::${href}`;
    if (seen.has(key)) return;
    seen.add(key);
    relations.push({
      anchor,
      rel,
      href,
      title: extras?.title,
      hreflang: extras?.hreflang,
      media: extras?.media,
      options: extras?.options,
      style: 'declared',
      origin: { type: originType, sourceUri: originUri },
    });
  }

  async function followLinkset(linksetUrl: string, depth: number): Promise<void> {
    if (depth > MAX_LINKSET_DEPTH || visitedLinksets.size >= MAX_LINKSETS) return;
    if (visitedLinksets.has(linksetUrl)) return;
    visitedLinksets.add(linksetUrl);

    try {
      const res = await fetch(linksetUrl, {
        headers: {
          Accept: 'application/linkset+json, application/linkset;q=0.9, text/plain;q=0.5',
          'User-Agent': DEFAULT_USER_AGENT,
        },
      });
      if (!res.ok) return;

      const ct = baseMime(res.headers.get('content-type') || '');
      const body = await res.text();
      const isJson =
        ct.includes('application/linkset+json') ||
        ct.includes('application/ld+json') ||
        body.trim().startsWith('{');

      if (!ct.includes('linkset') && !isJson) return;

      const entries = isJson
        ? parseLinksetJson(body, linksetUrl)
        : parseLinksetText(body, linksetUrl);

      for (const e of entries) {
        const opts = extractAllOptions(e);
        for (const r of e.rel) {
          addRel(e.anchor || linksetUrl, r, e.href, 'linkset', linksetUrl, {
            title: e.title,
            hreflang: typeof e.hreflang === 'string' ? e.hreflang : undefined,
            media: typeof e.media === 'string' ? e.media : undefined,
            options: opts,
          });
        }
        if (isChildLinksetItem(e)) {
          await followLinkset(e.href, depth + 1);
        }
      }
    } catch {
      // Ignore individual linkset error gracefully
    }
  }

  try {
    const res = await fetch(uri, {
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
      },
    });
    if (!res.ok) return relations;

    const linksetQueue: string[] = [];

    const linkHeader = res.headers.get('link');
    if (linkHeader) {
      const parsed = parseRfc8288LinkHeader(linkHeader, uri);
      for (const l of parsed) {
        const opts = extractAllOptions(l);
        for (const r of l.rel) {
          addRel(l.anchor || uri, r, l.uri, 'link-header', uri, {
            title: l.title,
            hreflang: typeof l.hreflang === 'string' ? l.hreflang : undefined,
            media: typeof l.media === 'string' ? l.media : undefined,
            options: opts,
          });
          if (r === 'linkset') {
            linksetQueue.push(l.uri);
          }
        }
      }
    }

    const contentType = baseMime(res.headers.get('content-type') || '');
    const body = await res.text();

    if (contentType === 'text/html' || contentType === 'application/xhtml+xml') {
      const htmlDiscovery = parseHtmlDiscovery(body, uri);
      for (const l of htmlDiscovery.links) {
        const opts: LinkRelationOption[] = [];
        if (l.type) opts.push({ name: 'type', value: l.type });
        if (l.profile) opts.push({ name: 'profile', value: l.profile });
        for (const r of l.rel) {
          addRel(uri, r, l.href, 'html', uri, {
            title: l.title,
            options: opts.length > 0 ? opts : undefined,
          });
          if (r === 'linkset') {
            linksetQueue.push(l.href);
          }
        }
      }
    } else if (contentType.includes('linkset') || (body.trim().startsWith('{') && body.includes('linkset'))) {
      visitedLinksets.add(uri);
      const entries = contentType.includes('application/linkset+json') || body.trim().startsWith('{')
        ? parseLinksetJson(body, uri)
        : parseLinksetText(body, uri);
      for (const e of entries) {
        const opts = extractAllOptions(e);
        for (const r of e.rel) {
          addRel(e.anchor || uri, r, e.href, 'linkset', uri, {
            title: e.title,
            hreflang: typeof e.hreflang === 'string' ? e.hreflang : undefined,
            media: typeof e.media === 'string' ? e.media : undefined,
            options: opts,
          });
        }
        if (isChildLinksetItem(e)) {
          linksetQueue.push(e.href);
        }
      }
    }

    for (const lsUrl of linksetQueue) {
      await followLinkset(lsUrl, 0);
    }
  } catch {
    // Ignore network errors gracefully
  }

  return relations;
}
