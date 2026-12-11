import { describe, expect, test, afterEach } from 'bun:test';
import { Parser } from 'n3';
import { parseCliArgs, getCliUsage } from './args';
import { runWrxCli } from './run';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
});

async function captureCliOutput(args: string[]): Promise<{ logs: string[]; errors: string[] }> {
  const logs: string[] = [];
  const errors: string[] = [];

  const originalLog = console.log;
  const originalError = console.error;
  const originalStderrWrite = process.stderr.write;

  console.log = (...items: unknown[]) => {
    logs.push(items.map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item))).join(' '));
  };
  console.error = (...items: unknown[]) => {
    errors.push(items.map((item) => (typeof item === 'object' ? JSON.stringify(item) : String(item))).join(' '));
  };
  process.stderr.write = ((chunk: unknown) => {
    errors.push(String(chunk));
    return true;
  }) as typeof process.stderr.write;

  try {
    await runWrxCli(args);
  } finally {
    console.log = originalLog;
    console.error = originalError;
    process.stderr.write = originalStderrWrite;
  }

  return { logs, errors };
}

describe('CLI Argument Parser', () => {
  test('parses -a as all flag', () => {
    const parsed = parseCliArgs(['-a', 'https://example.org/resource']);
    expect(parsed.all).toBe(true);
    expect(parsed.input).toBe('https://example.org/resource');
  });

  test('parses -p as provenance flag', () => {
    const parsed = parseCliArgs(['-p', 'https://example.org/resource']);
    expect(parsed.provenance).toBe(true);
    expect(parsed.input).toBe('https://example.org/resource');
  });

  test('parses -v as verbose flag', () => {
    const parsed = parseCliArgs(['-v', 'https://example.org/resource']);
    expect(parsed.verbose).toBe(true);
  });

  test('parses -o with file path', () => {
    const parsed = parseCliArgs(['-o', 'out.ttl', 'https://example.org/resource']);
    expect(parsed.output).toBe('out.ttl');
    expect(parsed.input).toBe('https://example.org/resource');
  });

  test('returns usage string for getCliUsage', () => {
    const usage = getCliUsage();
    expect(usage).toContain('Usage: bun run wrx.js');
    expect(usage).toContain('-a, --all');
    expect(usage).toContain('-p, --provenance');
  });
});

describe('CLI Runner Integration', () => {
  test('runs single-hit mode and prints RDF to stdout', async () => {
    const URI = 'https://cli.example.org/resource';
    const TURTLE = '@prefix ex: <https://example.org/> . ex:s ex:p ex:o .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(TURTLE, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const { logs } = await captureCliOutput([URI]);
    expect(logs.join('\n')).toContain(TURTLE);
  });

  test('runs with -p and prints pure W3C PROV-O provenance as a single RDF stream', async () => {
    const URI = 'https://cli.example.org/prov-test';
    const TURTLE = '@prefix ex: <https://example.org/> . ex:s ex:p ex:o .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(TURTLE, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const { logs } = await captureCliOutput(['-p', URI]);
    const output = logs.join('\n');
    expect(output).not.toContain('W3C PROV-O Provenance Graph');
    expect(output).toContain('@prefix prov: <http://www.w3.org/ns/prov#>');
    expect(output).toContain('prov:Entity');
    expect(output).toContain('https://example.org/s');
    expect(output).not.toContain('@prefix wrx:');
  });

  test('runs with -p and -o to write merged data and provenance triples to file', async () => {
    const URI = 'https://cli.example.org/prov-file-test';
    const TURTLE = '@prefix ex: <https://example.org/> . ex:s ex:p ex:o .';
    const outputFile = 'test-cli-prov-output.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(TURTLE, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      await captureCliOutput(['-p', '-o', outputFile, URI]);
      const fileContent = await Bun.file(outputFile).text();
      expect(fileContent).toContain('prov:Entity');
      expect(fileContent).toContain('prov:Activity');
      expect(fileContent).toContain('https://example.org/s');
    } finally {
      await Bun.file(outputFile).delete().catch(() => undefined);
    }
  });

  test('writes reified link relations with rtwl:WebLink under w3id.org/rt/ns/weblink# to file', async () => {
    const URI = 'https://cli.example.org/links-test';
    const TURTLE = '@prefix ex: <https://example.org/> . ex:s ex:p ex:o .';
    const outputFile = 'test-cli-links-output.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(TURTLE, {
          status: 200,
          headers: {
            'content-type': 'text/turtle',
            'link': '<https://cli.example.org/profile-1>; rel="profile"',
          },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    try {
      await captureCliOutput(['--extend-links', '-o', outputFile, URI]);
      const fileContent = await Bun.file(outputFile).text();
      expect(fileContent).toContain('@prefix rtwl: <https://w3id.org/rt/ns/weblink#>');
      expect(fileContent).toContain('rtwl:WebLink');
      expect(fileContent).toContain('rtwl:anchor');
      expect(fileContent).toContain('rtwl:rel');
      expect(fileContent).toContain('rtwl:href');
      expect(fileContent).not.toContain('rs:ln');
      expect(fileContent).not.toContain('xhtml:link');
    } finally {
      await Bun.file(outputFile).delete().catch(() => undefined);
    }
  });

  test('prints rtwl:WebLink Turtle to stdout with --extend-links', async () => {
    const URI = 'https://cli.example.org/links-stdout';
    const TURTLE = '@prefix ex: <https://example.org/> . ex:s ex:p ex:o .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(TURTLE, {
          status: 200,
          headers: {
            'content-type': 'text/turtle',
            'link': '<https://cli.example.org/resource.ttl>; rel="alternate"; type="text/turtle"; profile="https://example.org/p1"',
          },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const { logs } = await captureCliOutput(['--extend-links', URI]);
    const stdout = logs.join('\n');
    expect(stdout).toContain('@prefix rtwl: <https://w3id.org/rt/ns/weblink#>');
    expect(stdout).toContain('rtwl:WebLink');
    expect(stdout).toContain('rtwl:key "profile"');
    expect(stdout).toContain('rtwl:value <https://example.org/p1>');

    const quads = new Parser().parse(stdout);
    expect(quads.length).toBeGreaterThanOrEqual(8);
  });

  test('combines --all --extend-links -p into one valid Turtle stdout stream linked via Linkset & wasDerivedFrom and writes logs only to stderr', async () => {
    const URI = 'https://cli.example.org/full-prov-links';
    const META = 'https://cli.example.org/full-prov-links.ttl';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response('<html><body>Landing</body></html>', {
          status: 200,
          headers: {
            'content-type': 'text/html',
            'link': `<${META}>; rel="describedby"; type="text/turtle"`,
          },
        });
      }
      if (url === META) {
        return new Response('@prefix ex: <https://example.org/> . ex:item ex:title "Test" .', {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const { logs, errors } = await captureCliOutput(['--all', '--extend-links', '-p', URI]);
    const stdout = logs.join('\n');
    const stderr = errors.join('\n');

    expect(stderr).toContain('Starting RDF discovery cascade');
    expect(stdout).not.toContain('INFO:');
    expect(stdout).toContain('rtwl:Linkset');
    expect(stdout).toContain('rtwl:WebLink');
    expect(stdout).toContain('prov:wasGeneratedBy');
    expect(stdout).toContain('prov:wasDerivedFrom');
    expect(stdout).toContain('Step 2: HTTP Link Header & Linkset Discovery');

    const quads = new Parser().parse(stdout);
    expect(quads.length).toBeGreaterThanOrEqual(20);
  });

  test('outputs harvested profile RDF triples for --profile and suppresses data triples on stdout', async () => {
    const URI = 'https://cli.example.org/profile-cli';
    const P1 = 'https://cli.example.org/p1';
    const P2 = 'https://cli.example.org/p2';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response('@prefix ex: <https://example.org/> . ex:dataset ex:tag "data-only" .', {
          status: 200,
          headers: {
            'content-type': 'text/turtle',
            'link': `<${P1}>; rel="profile"`,
          },
        });
      }
      if (url === P1) {
        return new Response(`@prefix schema: <https://schema.org/> . <${P1}> schema:hasPart <${P2}> .`, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      if (url === P2) {
        return new Response(`@prefix rdfs: <http://www.w3.org/2000/01/rdf-schema#> . <${P2}> rdfs:label "Child Profile" .`, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const { logs, errors } = await captureCliOutput(['--profile', URI]);
    const stdout = logs.join('\n');
    const stderr = errors.join('\n');

    expect(stdout).toContain(P1);
    expect(stdout).toContain(P2);
    expect(stdout).not.toContain('data-only');
    expect(stderr).toContain('Profiles discovered:');

    const quads = new Parser().parse(stdout);
    expect(quads.length).toBeGreaterThanOrEqual(2);
  });

  test('writes empty stdout and logs warning to stderr when no RDF is discovered with -p', async () => {
    const URI = 'https://cli.example.org/no-rdf-404';
    globalThis.fetch = (async () => new Response('Not found', { status: 404 })) as typeof fetch;

    const { logs, errors } = await captureCliOutput(['-p', URI]);
    expect(logs.join('\n').trim()).toBe('');
    expect(errors.join('\n')).toContain('No RDF was discovered');
  });

  test('runs with -a and executes exhaustive discovery', async () => {
    const URI = 'https://cli.example.org/all-test';
    const TURTLE = '@prefix ex: <https://example.org/> . ex:s ex:p ex:o .';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === URI) {
        return new Response(TURTLE, {
          status: 200,
          headers: { 'content-type': 'text/turtle' },
        });
      }
      return new Response('Not found', { status: 404 });
    }) as typeof fetch;

    const { logs, errors } = await captureCliOutput(['-a', URI]);
    expect(errors.join('\n')).toContain('exhaustive mode');
    expect(logs.join('\n')).toContain(TURTLE);
  });
});
