import type { ParsedCliArgs } from '../core/types';

const USAGE = `Usage: bun run wrx.js [options] <URI>

Options:
  -h, --help           Show this help message
  -a, --all            Explore all extraction strategies (RT-P01 to RT-P08)
  -p, --provenance     Print W3C PROV-O provenance
  -o, --output <path>  Write extracted RDF to a file
  -v, --verbose        Enable verbose debug logging
  --extend-links       Print reified web-link triples (rtwl:WebLink Turtle)
  --profile            Print declared (RT-P01) & composed (RT-P02) profile URIs
  --report             Print the discovery trace in a tabular format

Specification:
  https://radical-transparency.net/spec-linkset-usage-patterns/

Examples:
  bun run wrx.js https://example.org/dataset
  bun run wrx.js --all --extend-links --profile https://example.org/dataset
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