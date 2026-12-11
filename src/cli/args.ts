import type { ParsedCliArgs } from '../core/types';

const USAGE = `Usage: bun run wrx.js [options] <URI>

Note:
  stdout emits only valid RDF (or --help text); all logs and diagnostics go to stderr.

Options:
  -h, --help           Show this help message
  -a, --all            Run all cascading discovery steps (Steps 1-5)
  -p, --provenance     Include W3C PROV-O provenance linked to rtwl:Linkset/WebLink
  -o, --output <path>  Write output RDF to a file (.ttl, .jsonld, .nt, .nq, .n3, .trig)
  -v, --verbose        Enable verbose debug logging on stderr
  --extend-links       Include reified web-link triples (rtwl:WebLink Turtle)
  --profile            Recursively harvest and output RDF from declared & composed profiles
  --report             Run full discovery and log step-trace diagnostics to stderr

Specification:
  https://radical-transparency.net/spec-linkset-usage-patterns/

Examples:
  bun run wrx.js https://example.org/dataset > metadata.ttl
  bun run wrx.js --all --extend-links -p https://example.org/dataset > full.ttl
  bun run wrx.js --profile https://example.org/dataset > profiles.ttl
  bun run wrx.js --all --output output.ttl https://example.org/dataset
`;

export function getCliUsage(): string {
  return USAGE;
}

export function parseCliArgs(args: string[]): ParsedCliArgs {
  let all = false;
  let extendLinks = false;
  let help = false;
  let output: string | undefined;
  let profile = false;
  let provenance = false;
  let report = false;
  let verbose = false;
  let input: string | undefined;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === '--help' || arg === '-h') {
      help = true;
      continue;
    }
    if (arg === '--all' || arg === '-a') {
      all = true;
      continue;
    }
    if (arg === '--extend-links') {
      extendLinks = true;
      continue;
    }
    if (arg === '--profile') {
      profile = true;
      continue;
    }
    if (arg === '--provenance' || arg === '-p') {
      provenance = true;
      continue;
    }
    if (arg === '--report') {
      report = true;
      continue;
    }
    if (arg === '--verbose' || arg === '-v') {
      verbose = true;
      continue;
    }
    if (arg === '--output' || arg === '-o') {
      const next = args[index + 1];
      if (!next || next.startsWith('-')) {
        throw new Error('Missing value for --output');
      }
      output = next;
      index += 1;
      continue;
    }
    if (arg.startsWith('--')) {
      throw new Error(`Unknown flag: ${arg}`);
    }
    if (!input) {
      input = arg;
      continue;
    }
    throw new Error(`Unexpected extra positional argument: ${arg}`);
  }

  return { all, extendLinks, help, input, output, profile, provenance, report, verbose };
}