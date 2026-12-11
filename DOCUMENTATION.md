# wrx.js — Web Resource Extraction Documentation

## Overview

`wrx.js` is a Bun/TypeScript module and CLI for web resource extraction and linkset inspection, built as part of the [Radical Transparency](https://radical-transparency.net/#/) toolchain and aligned with the [Linkset Usage Patterns Specification (RT-P01 to RT-P10)](https://radical-transparency.net/spec-linkset-usage-patterns/).

It retrieves RDF metadata and link-graph structures using a **4-stage cascading discovery pipeline**: each stage executes in priority order, recording W3C PROV-O lineage (`src/provenance/`) and reified `rtwl:WebLink` observations (`src/core/rtwl.ts`).

The CLI entrypoint is separated from the core discovery library: `wrx.ts` exposes the browser-compatible library surface, while `src/cli/` handles argument parsing, stdout/stderr formatting, and RDF file serialization.

---

## Reference Specifications

- **[Radical Transparency Network](https://radical-transparency.net/#/)** — Portal & Ecosystem
- **[Radical Transparency — Linkset Usage Patterns (RT-P01 to RT-P10)](https://radical-transparency.net/spec-linkset-usage-patterns/)** — Normative patterns for the *Declare* layer
- **[Mapping Linksets to RDF Triples (`rtwl:`)](https://radical-transparency.net/spec-linkset-usage-patterns/#mapping-linksets-to-rdf-triples)** & **[rtwl Vocabulary](https://w3id.org/rt/ns/weblink#)**
- **[RFC 8288 — Web Linking](https://www.rfc-editor.org/info/rfc8288)**
- **[RFC 6906 — The 'profile' Link Relation Type](https://www.rfc-editor.org/info/rfc6906)** (`RT-P01`)
- **[RFC 9264 — Linkset: Media Types and a Link Relation Type](https://www.rfc-editor.org/info/rfc9264)** (`RT-P03`, `RT-P08`)
- **[RFC 8574 — cite-as Link Relation](https://www.rfc-editor.org/info/rfc8574)** (`RT-P04`)
- **[RFC 9727 — api-catalog](https://www.rfc-editor.org/info/rfc9727)** (`RT-P07`)
- **[RFC 9309 — Robots Exclusion Protocol](https://www.rfc-editor.org/info/rfc9309)** & **[OAI ResourceSync](https://www.openarchives.org/rs/1.1/resourcesync)** (`RT-P06`)
- **[W3C PROV-O Ontology](https://www.w3.org/TR/prov-o/)**

---

## Module Architecture

```
wrx/
├── wrx.ts                                  # Public SDK + CLI entrypoint wrapper
├── wrx.js                                  # Executable bin entrypoint
├── src/
│   ├── pipeline.ts                         # extractRDF() & extractAllRDF() orchestrator
│   ├── core/
│   │   ├── constants.ts                    # RDF MIMEs, RT_SITE_URL, RT_SPEC_URL, RTWL_NS
│   │   ├── rtwl.ts                         # Unified rtwl:WebLink Turtle & N3 quad mapper
│   │   ├── types.ts                        # ExtractedRDF, DiscoveryOverview, LinkRelationObservation
│   │   ├── uri.ts                          # Conceptual URI & relative URL resolution
│   │   ├── mime.ts                         # MIME normalization & JSON-LD sniffing
│   │   ├── utils.ts                        # baseMime, isRDFMime, isLinksetMime
│   │   └── logger.ts                       # Structured logger + browser/CLI event listener
│   ├── parsers/
│   │   ├── rfc8288-link.ts                 # Link header parser (preserves extension rel URI casing)
│   │   ├── rfc9264-linkset.ts              # application/linkset+json & application/linkset parser
│   │   ├── html-link.ts                    # HTML <link> & embedded RDF <script> parser
│   │   ├── robots-txt.ts                   # Sitemap: directive parser
│   │   └── sitemap-xml.ts                  # <urlset> & <sitemapindex> (<rs:ln>/<xhtml:link>) parser
│   ├── harvesters/
│   │   ├── types.ts                        # HarvesterContext & addObservedLink() deduplicator
│   │   ├── conneg-harvester.ts             # Stage 1: Direct Content Negotiation (RT-P03)
│   │   ├── link-header-harvester.ts        # Stage 2: Link headers, RT-P08 split linksets, RT-P04 cite-as
│   │   ├── html-signposting-harvester.ts   # Stage 3: HTML signposting & embedded RDF
│   │   ├── domain-sitemap-harvester.ts     # Stage 4: robots.txt, sitemaps (RT-P06), api-catalog (RT-P07)
│   │   └── profile-composition.ts          # RT-P02 recursive schema:hasPart profile resolver
│   ├── provenance/
│   │   ├── tracker.ts                      # ProvenanceTracker (W3C PROV-O model)
│   │   └── serializer.ts                   # Pure PROV-O Turtle serializer
│   └── cli/
│       ├── args.ts                         # CLI flag parser & usage text
│       ├── link-relations.ts               # collectLinkRelationsForUri() / extractLinkRelations()
│       ├── output.ts                       # Merged RDF serialization & file writer
│       └── run.ts                          # CLI execution runner
└── website/                                # React interactive studio + 60° Hex-Lace visualizer
```

---

## 5-Step Cascading Discovery Pipeline & PROV-O Plans

### Stage Execution Order

| Step | `prov:Plan` (`WRX_STRATEGIES`) | Module | Standards & RT Patterns |
| :---: |---|---|---|
| **1** | `Step 1: Direct Content Negotiation` | `conneg-harvester.ts` | RFC 9110 §12 / RT-P03 |
| **2** | `Step 2: HTTP Link Header & Linkset Discovery` | `link-header-harvester.ts` | RFC 8288, RFC 9264 / RT-P01, RT-P03, RT-P04, RT-P08 |
| **3** | `Step 3: HTML Signposting & Embedded RDF` | `html-signposting-harvester.ts` | W3C HTML5, JSON-LD, FAIR Signposting |
| **4** | `Step 4: Domain robots.txt & Sitemap Discovery` | `domain-sitemap-harvester.ts` | RFC 9309, ResourceSync, RFC 9727 / RT-P06, RT-P07 |
| **5** | `Step 5: Recursive Profile Harvesting` | `profile-composition.ts` | RFC 6906, DX-PROF, `schema:hasPart` / RT-P02 |

- **`extractRDF(uri, options?)`** runs the `HEAD` preflight followed by Steps 1–4 in order, short-circuiting as soon as a valid RDF payload is retrieved.
- **`extractAllRDF(uri, options?)`** executes Steps 1–4 exhaustively, runs **Step 5** recursive profile composition when profiles are discovered (`resolveProfiles !== false`), and returns a `DiscoveryOverview` containing `found`, `notFound`, `trace`, `provenance` (W3C PROV-O Turtle), `linkRelations`, and `profileComposition`.
- **`extractProfileRDF(uri, options?)`** discovers declared profile URIs (`rel="profile"`, `profile=` target attributes, and `conformsTo` / `prof:hasProfile` inside harvested RDF), traverses underlying composed profiles (`schema:hasPart`, `prof:isProfileOf` across HTTP headers, linksets, and RDF graphs), and returns the gathered profile RDF payloads in `overview.found` / `overview.profileRdf`.

### W3C PROV-O Linkage to `rtwl:Linkset` & `rtwl:WebLink`

Each cascading step activity records `prov:qualifiedAssociation` referencing the step's `prov:Plan` and chains across steps via `prov:wasInformedBy`. When link relations are observed and combined with `-p` / `--extend-links`:

- Links from an activity and source are grouped into an `rtwl:Linkset` (`a rtwl:Linkset, prov:Entity, prov:Collection`) with `prov:wasGeneratedBy`, `prov:wasDerivedFrom`, `rtwl:link`, and `prov:hadMember`.
- Each observed link is emitted as a named `<urn:uuid:...>` `rtwl:WebLink, prov:Entity` carrying `prov:wasGeneratedBy <activity>` and `prov:wasDerivedFrom <source>`.
- Downstream RDF payloads fetched by following a link record `prov:wasDerivedFrom` pointing both to the fetched document URI and to the triggering `<urn:uuid:...>` `rtwl:WebLink` entity (following [W3C PROV-O `wasDerivedFrom`](https://www.w3.org/TR/prov-o/#wasDerivedFrom)).

---

## Radical Transparency Pattern Implementations

### Mapping Linksets & Web Links to RDF Triples (`rtwl:`)

Following [Mapping Linksets to RDF Triples](https://radical-transparency.net/spec-linkset-usage-patterns/#mapping-linksets-to-rdf-triples), `wrx` **never** maps raw link relations into naive direct triples (`<anchor> <rel> <target>`) and **never** uses `rs:ln` as an RDF output vocabulary. All observed links are reified via `src/core/rtwl.ts` using `https://w3id.org/rt/ns/weblink#`:

```turtle
@prefix rtwl: <https://w3id.org/rt/ns/weblink#> .

[] a rtwl:WebLink ;
   rtwl:anchor <https://example.org/resource> ;
   rtwl:rel "alternate" ;
   rtwl:href <https://example.org/resource.ttl> ;
   rtwl:attribute [
       a rtwl:TargetAttribute ;
       rtwl:key "type" ;
       rtwl:value "text/turtle"
   ] , [
       a rtwl:TargetAttribute ;
       rtwl:key "profile" ;
       rtwl:value <https://example.org/profiles/marine-ctd-v2>
   ] .
```

- IANA-registered relation tokens (e.g. `"alternate"`, `"profile"`) are emitted as string literals; extension relation IRIs (e.g. `<http://schema.org/hasPart>`) preserve exact URI casing and are emitted as IRIs.
- Target attribute values that are valid absolute URIs (such as `profile`) are emitted as IRIs; media types, language tags, and titles are emitted as literals.
- `relationToRtwlQuads(obs)` and `renderLinkRelationsRtwlTurtle(relations)` share identical mapping semantics across CLI stdout (`--extend-links`), merged file output (`-o`), and the web studio.

### RT-P02: Recursive Profile Composition (`src/harvesters/profile-composition.ts`)

`resolveProfileComposition(seedProfiles, targetAnchor, ctx, options?)` implements the inference mechanism defined in [RT-P02](https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p02):

1. Seeds a breadth-first queue from all `rel="profile"` targets and `profile=` target attributes discovered on the resource.
2. Inspects each profile URI (`HEAD` first, falling back to `GET` when `HEAD` is unsupported or omits `Link` headers) for:
   - `rel="type"` pointing to `http://www.w3.org/ns/dx/prof/Profile`
   - `rel="http://schema.org/hasPart"` (case-preserved) pointing to member profiles
   - `rel="describedby"` pointing to profile specifications
3. Emits both the explicit `schema:hasPart` edge (`style: 'declared'`) and the entailed `targetAnchor -> memberProfile` (`rel: 'profile'`, `style: 'inferred'`) observation.
4. **Safety guards:** Uses a `visitedProfiles` set to break cycles (`P1 -> P2 -> P1`), `maxDepth` (default `4`), and `maxProfiles` (default `20`).

### RT-P04: `cite-as` PID Fallback (`tryCiteAsFallback`)

In `src/harvesters/link-header-harvester.ts`, `tryCiteAsFallback(citeAsUris, ctx, parentActId)` implements [RT-P04](https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p04) recovery:

- Collects `rel="cite-as"` persistent identifier URIs from HTTP `Link` headers and RFC 9264 linksets.
- When direct `describedby`/`alternate` targets yield no RDF (or when running in exhaustive `--all` mode), dereferences each unique PID URI with `RDF_ACCEPT`.
- Records RDF returned directly (`source: 'cite-as-pid'`) or follows `rel="describedby"` `Link` headers exposed by the PID resolver, recording `prov:wasDerivedFrom` lineage under the `RT-P04` plan URI.

### RT-P07: Catalogue Assistance & `api-catalog` (`harvestDomainSitemap`)

In `src/harvesters/domain-sitemap-harvester.ts`, Stage 4 supports [RT-P06](https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p06) and [RT-P07](https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p07):

- Parses `<rs:ln>` and `<xhtml:link>` elements inside both `<urlset>` `<url>` entries and `<sitemapindex>` `<sitemap>` entries (`src/parsers/sitemap-xml.ts`).
- When a `rel="api-catalog"` link is discovered (or when running in exhaustive `--all` mode), probes `/.well-known/api-catalog` (RFC 9727) with `Accept: application/linkset+json` and records catalog `item`, `profile`, and `alternate` declarations.

### RT-P08: Recursive Split-Linkset Harvesting (`harvestLinksetRecursive`)

In `src/harvesters/link-header-harvester.ts`, `harvestLinksetRecursive(linksetUrl, ctx, parentActId, depth, state)` implements [RT-P08](https://radical-transparency.net/spec-linkset-usage-patterns/#rt-p08):

- When a linkset contains `rel="item"` entries typed as a linkset (`application/linkset+json`, `application/linkset`, or `.ls.json`), recursively fetches and parses the child linkset fragments while preserving `rel="collection"` back-links.
- **Safety guards:** Bounded by `visitedUrls`, `maxDepth` (default `3`), and `maxLinksets` (default `15`).

---

## Supported RDF MIME Types

| MIME type | Serialization |
|---|---|
| `text/turtle` | Turtle |
| `application/ld+json` | JSON-LD |
| `application/rdf+xml` | RDF/XML |
| `application/n-triples` | N-Triples |
| `text/n3` | Notation3 |
| `application/n-quads` | N-Quads |
| `application/trig` | TriG |

---

## CLI & SDK Reference

### CLI Options (`src/cli/args.ts`)

`stdout` emits **only valid RDF** (plus `--help` text when requested). All logs, warnings, profile summaries, and step-trace diagnostics write to **`stderr`**.

- `-h, --help` — Print usage information and specification URL (`stdout`).
- `-a, --all` — Run all cascading discovery steps (Steps 1–5).
- `-p, --provenance` — Include W3C PROV-O provenance linked to `rtwl:Linkset` and `rtwl:WebLink` entities.
- `--extend-links` — Include reified `rtwl:WebLink` Turtle triples for discovered links.
- `--profile` — Recursively harvest and output all RDF triples for declared & underlying composed profiles.
- `--report` — Run exhaustive discovery and log step-trace diagnostics to `stderr`.
- `-o, --output <path>` — Write extracted / merged RDF to disk (format inferred from extension: `.ttl`, `.n3`, `.nt`, `.nq`, `.trig`, `.jsonld`, `.rdf`).
- `-v, --verbose` — Enable debug logging on `stderr`.

### Key SDK Exports (`wrx.ts`)

- `extractRDF(uri, options?)` → `Promise<ExtractedRDF | null>`
- `extractAllRDF(uri, options?)` → `Promise<DiscoveryOverview>`
- `extractProfileRDF(uri, options?)` → `Promise<DiscoveryOverview>`
- `extractLinkRelations(uri)` → `Promise<LinkRelationObservation[]>`
- `resolveProfileComposition(seedProfiles, targetAnchor, ctx, options?)` → `Promise<ProfileCompositionResult>`
- `renderLinkRelationsRtwlTurtle(relations, options?)` → `string`
- `relationToRtwlQuads(relation, options?)` & `relationsToProvLinksetQuads(relations)` → `Quad[]`
- `WRX_REPO_URL`, `WRX_STRATEGIES`, `RT_SITE_URL`, `RT_SPEC_URL`, `RTWL_NS`, `RTWL_CONTEXT_URL`, `RT_PATTERNS`
