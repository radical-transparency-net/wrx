# wrx

Web resource extraction and linkset inspection for the [Radical Transparency](https://radical-transparency.net/#/) toolchain, adhering to the [Linkset Usage Patterns Specification (RT-P01 to RT-P10)](https://radical-transparency.net/spec-linkset-usage-patterns/).

`wrx.js` is the public entrypoint in this repository. It implements a 4-stage cascading discovery strategy — direct content negotiation (`RT-P03`), HTTP `Link` headers & RFC 9264 linksets (`RT-P01`, `RT-P03`, `RT-P04`, `RT-P08`), HTML signposting & embedded RDF scripts, and `robots.txt` / ResourceSync sitemap & `api-catalog` discovery (`RT-P06`, `RT-P07`) — plus recursive profile composition (`RT-P02`) and reified `rtwl:WebLink` RDF mapping (`https://w3id.org/rt/ns/weblink#`).

## Specification Alignment

- **Radical Transparency Portal:** [https://radical-transparency.net/#/](https://radical-transparency.net/#/)
- **Linkset Usage Patterns (RT-P01 to RT-P10):** [https://radical-transparency.net/spec-linkset-usage-patterns/](https://radical-transparency.net/spec-linkset-usage-patterns/)
- **Mapping Linksets to RDF Triples (`rtwl:`):** [https://radical-transparency.net/spec-linkset-usage-patterns/#mapping-linksets-to-rdf-triples](https://radical-transparency.net/spec-linkset-usage-patterns/#mapping-linksets-to-rdf-triples)
- **Web Linking Vocabulary (`rtwl:`):** [https://w3id.org/rt/ns/weblink#](https://w3id.org/rt/ns/weblink#)

## Install

### Option 1: GitHub Release Tarball (Zero-NPM Registry)

Install the release tarball directly from GitHub Releases:

```bash
# Latest release tarball
bun add https://github.com/cedricdcc/wrx/releases/latest/download/wrx.tgz

# Pinned release version
bun add https://github.com/cedricdcc/wrx/releases/download/v0.1.0/wrx-0.1.0.tgz
```

### Option 2: Direct from GitHub Repository

```bash
bun add github:cedricdcc/wrx
```

## Usage

### SDK

```ts
import {
  extractRDF,
  extractAllRDF,
  extractProfileRDF,
  extractLinkRelations,
  resolveProfileComposition,
  renderLinkRelationsRtwlTurtle,
  type ExtractedRDF,
} from "wrx";

// 1. Fast first-hit discovery
const result: ExtractedRDF | null = await extractRDF("https://example.org/dataset");
if (result) {
  console.log(result.source, result.format, result.url);
}

// 2. Exhaustive cascade + link relations + recursive profile composition
const overview = await extractAllRDF("https://example.org/dataset");
console.log(overview.profileComposition?.declared, overview.profileComposition?.inferred);

// 3. Recursive profile RDF harvesting (--profile behavior)
const profileOverview = await extractProfileRDF("https://example.org/dataset");
console.log(profileOverview.profileRdf);

// 4. Reified rtwl:WebLink Turtle output (with optional PROV-O linkage)
const links = await extractLinkRelations("https://example.org/dataset");
console.log(renderLinkRelationsRtwlTurtle(links, { includeProvenance: true }));
```

When working in this repository directly, import from `./wrx.js`.

### CLI

`stdout` strictly emits **only valid RDF** (plus `--help` text when requested). All progress logs, warnings, profile counts, and step-trace diagnostics are written strictly to **`stderr`**, so you can cleanly separate RDF data from execution logs:

```sh
# Pipe pure RDF to a file and capture diagnostics on stderr
bun run wrx.js --all --extend-links -p https://example.org/dataset > graph.ttl 2> wrx.log
```

Quick first-match mode:

```sh
bun run wrx.js https://example.org/dataset
```

Show CLI help:

```sh
bun run wrx.js --help
```

Explore all cascading discovery steps (Steps 1–5) + linkset/PID fallback traversal:

```sh
bun run wrx.js --all https://example.org/dataset
```

Output collected RDF merged with reified web-link triples (`rtwl:WebLink` / `rtwl:TargetAttribute`):

```sh
bun run wrx.js --extend-links https://example.org/dataset
```

Include W3C PROV-O provenance (`-p`), linking cascading `Step 1`–`Step 5` `prov:Plan` activities via `prov:wasInformedBy` to `rtwl:Linkset` containers, named `rtwl:WebLink` entities (`prov:wasGeneratedBy`, `prov:wasDerivedFrom`), and downstream extracted RDF outputs:

```sh
bun run wrx.js --all --extend-links -p https://example.org/dataset
```

Recursively harvest and output all RDF triples belonging to declared profiles and their composed sub-profiles (`schema:hasPart`, `prof:isProfileOf`):

```sh
bun run wrx.js --profile https://example.org/dataset > profiles.ttl
```

Print discovery trace diagnostics to `stderr` (`--report`) or write merged RDF directly to a file (`-o`):

```sh
bun run wrx.js --report https://example.org/dataset 2> trace.log
bun run wrx.js --all --extend-links -p --output dataset.ttl https://example.org/dataset
```

Flags can be combined with verbose debug logging on `stderr` (`-v`):

```sh
bun run wrx.js --all --extend-links -p -v https://example.org/dataset > out.ttl 2> debug.log
```

This package targets Bun runtime APIs. See [DOCUMENTATION.md](./DOCUMENTATION.md) for full architecture, PROV-O / `rtwl:` linkage details, and API reference.
