/**
 * Regression test for TRDD-IHLAOB2W: offline, the server used to hold the process open for tens
 * of seconds after the client disconnected (stdin EOF), because background cache warm-up
 * (src/utils/cache-warmer.ts) kept retrying failed requests through httpClient's exponential
 * backoff (src/utils/http-client.ts) with no way to cancel the sleep. Warm-up used to start at
 * launch; it now starts on the first Apple tool call (TRDD-ENI8BEI9), so this test sends one.
 * The test simulates "offline" by replacing `fetch` (via a preload script, so the stub is in
 * place before the server module even loads) with one that always rejects like a real network
 * failure, then proves the server still exits fast once the client disconnects.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { STDIN_EOF_BACKSTOP_MS } from '../src/utils/constants.js';

// Generous failsafe: this must NEVER be hit once the fix is in place (exit is asserted
// well under it below), but on the pre-fix code the process took ~57s offline — a short
// failsafe here would just report "timed out" instead of the useful "took Nms" failure.
// WHY backstop + 60s, derived (not a literal): under load the child's unref'd backstop timer
// plus stderr flush can be delayed by more than 10s, so the failsafe needs real margin above
// the backstop, and it must follow the backstop if TIMEOUT ever changes.
const FAILSAFE_MS = STDIN_EOF_BACKSTOP_MS + 60_000;
// WHY failsafe + 30s: the jest timeout must exceed FAILSAFE_MS plus spawn/startup under load.
const TEST_TIMEOUT_MS = FAILSAFE_MS + 30_000;

describe('stdio server shutdown when offline', () => {
  it('exits fast after stdin EOF even when every background fetch fails', async () => {
    const entry = path.join(__dirname, '..', 'src', 'index.ts');
    const offlinePreload = path.join(__dirname, 'fixtures', 'offline-fetch-preload.mjs');

    // WHY: the server legacy cache cleanup deletes folders under HOME and TMPDIR (and the cache root), so a spawned
    // server must never see the real ones: every location it can touch points into a throwaway folder.
    const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'dla-spawn-'));
    fs.mkdirSync(path.join(sandbox, 'home'));
    fs.mkdirSync(path.join(sandbox, 'tmp'));
    const childEnv: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: path.join(sandbox, 'home'),
      DOCS_LIBRARIAN_CACHE_DIR: path.join(sandbox, 'cache'),
      TMPDIR: path.join(sandbox, 'tmp'),
    };
    delete childEnv.CLAUDE_PLUGIN_DATA;
    delete childEnv.XDG_CACHE_HOME;

    // Two --import flags: tsx registers the TypeScript loader, then our own preload stubs
    // `fetch` — both run before src/index.ts is evaluated, so warm-up/preload never see a
    // real network.
    const child: ChildProcessWithoutNullStreams = spawn(
      process.execPath,
      ['--import', 'tsx', '--import', offlinePreload, entry],
      {
        env: { ...childEnv, NODE_ENV: 'development', MCP_DEBUG: 'true' },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );

    let stderr = '';
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    try {
      const initRequest = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2024-11-05',
          capabilities: {},
          clientInfo: { name: 'offline-shutdown-test', version: '0.0.0' },
        },
      }) + '\n';

      const toolCallRequest = JSON.stringify({
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/call',
        params: { name: 'search_apple_docs', arguments: { query: 'SwiftUI' } },
      }) + '\n';

      const exitPromise = new Promise<number | null>((resolve, reject) => {
        const timer = setTimeout(() => {
          child.kill('SIGKILL');
          reject(new Error(`server did not exit within ${FAILSAFE_MS}ms failsafe (offline hang regression)`));
        }, FAILSAFE_MS);
        child.on('exit', (code) => {
          clearTimeout(timer);
          resolve(code);
        });
      });

      child.stdin.write(initRequest);
      // TRDD-ENI8BEI9: warm-up is lazy, so it only starts on the first Apple tool call; send one before
      // EOF so the abort-on-EOF guard (abortWarmUp in src/index.ts) is exercised again.
      child.stdin.write(toolCallRequest);
      child.stdin.end();
      const drainStart = Date.now();

      const exitCode = await exitPromise;
      const drainMs = Date.now() - drainStart;

      expect(exitCode).toBe(0);
      // The warm-up really started (it is lazy now). MCP_DEBUG=true in the child env puts its
      // start log on stderr. Without this check the test could pass with no warm-up running,
      // proving nothing about the abort-on-EOF guard.
      expect(stderr).toContain('[INFO] Starting cache warm-up...');
      // abortWarmUp() really cancelled the in-flight warm-up requests: the abort error stack names
      // abortWarmUp (MEASURED: with abortWarmUp() removed from the stdin 'end' handler in
      // src/index.ts this assertion fails, because the requests then end as NETWORK_ERROR after
      // their retry backoff instead). COUPLING: that stack reaches stderr only through the
      // handlers' ERROR log of the aborted fetch; if that logging is made quiet on abort, replace
      // this with another signal that discriminates the same way, never drop it.
      expect(stderr).toContain('at abortWarmUp');
      // Gross-hang guard only. MEASURED: this offline run drains in ~7s with the abort and ~14s
      // without it, so this limit does NOT detect a missing abort (the assertion above does).
      // WHY 40s (was 8s): 8s flaked under CPU peaks (tsx startup alone can take many seconds on a
      // loaded machine); 40s is still below the ~57s pre-fix linger and the 120s backstop.
      expect(drainMs).toBeLessThan(40_000);
      expect(stderr).not.toContain('forced exit after grace period');
    } finally {
      if (!child.killed) {
        child.kill();
      }
      // maxRetries: the killed child may still be flushing a file into the sandbox for a moment (ENOTEMPTY).
      fs.rmSync(sandbox, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }, TEST_TIMEOUT_MS);
});
