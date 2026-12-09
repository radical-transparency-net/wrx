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

// 2. Exhaustive cascade + link relations + RT-P02 recursive profile composition
const overview = await extractAllRDF("https://example.org/dataset");
console.log(overview.profileComposition?.declared, overview.profileComposition?.inferred);

// 3. Reified rtwl:WebLink Turtle output for observed links
const links = await extractLinkRelations("https://example.org/dataset");
console.log(renderLinkRelationsRtwlTurtle(links));
```

When working in this repository directly, import from `./wrx.js`.

### CLI

Quick first-match mode:

```sh
bun run wrx.js https://example.org/dataset
```

Show CLI help:

```sh
bun run wrx.js --help
```

Explore all 4 extraction stages + RT-P02/P04/P07/P08 traversal:

```sh
bun run wrx.js --all https://example.org/dataset
```

Output reified web-link relations using the `rtwl:` vocabulary (`rtwl:WebLink` / `rtwl:TargetAttribute`):

```sh
bun run wrx.js --extend-links https://example.org/dataset
```

Example `rtwl:` output:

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

Enable RT-P01 & RT-P02 recursive profile discovery summary (reports both directly declared profiles and profiles inherited via `http://schema.org/hasPart`):

```sh
bun run wrx.js --profile https://example.org/dataset
```

Include W3C PROV-O provenance lineage (`-p`) or print discovery trace (`--report`):

```sh
bun run wrx.js -p https://example.org/dataset
bun run wrx.js --report https://example.org/dataset
```

Write the extracted (and optionally merged `rtwl:` + `prov:`) RDF to a file chosen by extension:

```sh
bun run wrx.js --output dataset.ttl https://example.org/dataset
```

Flags can be combined with verbose debug logging (`-v`):

```sh
bun run wrx.js --all --extend-links --profile -v https://example.org/dataset
```

This package targets Bun runtime APIs. See [DOCUMENTATION.md](./DOCUMENTATION.md) for full architecture, RT pattern details, and API reference.
