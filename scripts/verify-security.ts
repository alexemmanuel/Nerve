/**
 * Zero-Account Reproducible Security Verification Harness
 *
 * Exercises Nerve's core cryptographic, API key, fail-visible health, and
 * encrypted two-peer Socket.IO relay claims locally with NO accounts,
 * NO Firebase credentials, and NO external API keys.
 *
 * Run via:
 *   npm run verify:security
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn, type ChildProcess } from 'node:child_process';
import { io as ioClient, type Socket } from 'socket.io-client';
import {
  base64ToUint8,
  decryptBinaryChunk,
  decryptStringPayload,
  deriveRoomKey,
  encryptBinaryChunk,
  encryptStringPayload,
  type EncryptedEnvelope,
} from '../src/utils/cryptoEngine.ts';

interface CheckResult {
  id: string;
  section: string;
  name: string;
  status: 'PASS' | 'FAIL';
  detail?: string;
}

const results: CheckResult[] = [];

async function check(id: string, section: string, name: string, fn: () => Promise<string | void>) {
  try {
    const detail = await fn();
    results.push({ id, section, name, status: 'PASS', detail: detail || undefined });
    console.log(`  PASS  [${id}] ${name}${detail ? ` (${detail})` : ''}`);
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    results.push({ id, section, name, status: 'FAIL', detail });
    console.error(`  FAIL  [${id}] ${name}\n        -> ${detail}`);
  }
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        server.close(() => reject(new Error('Could not determine free ephemeral port.')));
        return;
      }
      const { port } = addr;
      server.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 20000): Promise<Record<string, unknown>> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/v1/health`);
      if (res.ok) {
        return (await res.json()) as Record<string, unknown>;
      }
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(
    `Server did not become healthy within ${timeoutMs}ms: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`
  );
}

function sha256Hex(bytes: Uint8Array): string {
  return crypto.createHash('sha256').update(bytes).digest('hex');
}

async function waitForSocketEvent<T>(socket: Socket, event: string, timeoutMs = 5000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, onEvent);
      reject(new Error(`Timed out waiting for Socket.IO event "${event}" (${timeoutMs}ms).`));
    }, timeoutMs);
    const onEvent = (payload: T) => {
      clearTimeout(timer);
      resolve(payload);
    };
    socket.once(event, onEvent);
  });
}

async function waitForSocketConnect(socket: Socket, timeoutMs = 5000): Promise<void> {
  if (socket.connected) return;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onError);
      reject(new Error(`Timed out connecting Socket.IO client (${timeoutMs}ms).`));
    }, timeoutMs);
    const onConnect = () => {
      clearTimeout(timer);
      socket.off('connect_error', onError);
      resolve();
    };
    const onError = (err: Error) => {
      clearTimeout(timer);
      socket.off('connect', onConnect);
      reject(err);
    };
    socket.once('connect', onConnect);
    socket.once('connect_error', onError);
  });
}

function spawnLocalServer(port: number): { proc: ChildProcess; stderrChunks: string[] } {
  const localTsx = path.resolve(
    process.cwd(),
    'node_modules',
    '.bin',
    process.platform === 'win32' ? 'tsx.cmd' : 'tsx'
  );
  const cmd = fs.existsSync(localTsx) ? localTsx : 'npx';
  const args = fs.existsSync(localTsx) ? ['server.ts'] : ['tsx', 'server.ts'];

  const env: NodeJS.ProcessEnv = {
    ...process.env,
    PORT: String(port),
    GEMINI_API_KEY: '',
    NERVE_LIVE_API_KEY: '',
    NERVE_TEST_API_KEY: '',
    VERCEL: '',
    NODE_ENV: 'production',
  };

  const proc = spawn(cmd, args, {
    cwd: process.cwd(),
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const stderrChunks: string[] = [];
  proc.stderr?.on('data', (chunk) => {
    stderrChunks.push(String(chunk));
  });
  return { proc, stderrChunks };
}

async function runCryptoChecks() {
  console.log('\n[1/4] Client-Side Web Crypto E2EE Engine (src/utils/cryptoEngine.ts)');
  const roomId = 'nerve-verify-room-alpha';
  const passphrase = 'correct-horse-battery-staple-verify';

  let peerA!: Awaited<ReturnType<typeof deriveRoomKey>>;
  let peerB!: Awaited<ReturnType<typeof deriveRoomKey>>;
  let wrongPeer!: Awaited<ReturnType<typeof deriveRoomKey>>;

  await check('E2EE-01', 'crypto', 'PBKDF2-SHA256 100k derivation is deterministic across two peers', async () => {
    peerA = await deriveRoomKey(passphrase, roomId);
    peerB = await deriveRoomKey(passphrase, roomId);
    assert.equal(peerA.fingerprint, peerB.fingerprint);
    assert.equal(peerA.saltBase64, peerB.saltBase64);
    assert.equal(base64ToUint8(peerA.saltBase64).byteLength, 16);
    return `fp=${peerA.fingerprint}`;
  });

  await check('E2EE-02', 'crypto', 'Distinct passphrase or room ID derives distinct key fingerprint', async () => {
    wrongPeer = await deriveRoomKey('wrong-passphrase-value', roomId);
    const otherRoom = await deriveRoomKey(passphrase, 'nerve-verify-room-beta');
    assert.notEqual(peerA.fingerprint, wrongPeer.fingerprint);
    assert.notEqual(peerA.fingerprint, otherRoom.fingerprint);
  });

  await check('E2EE-03', 'crypto', 'AES-GCM-256 string round-trip & unique 12-byte random IVs', async () => {
    const plaintext = 'Nerve E2EE check: {"incident":"INC-42","utf8":"✓🔒"}';
    const env1 = await encryptStringPayload(peerA.key, plaintext, peerA.saltBase64);
    const env2 = await encryptStringPayload(peerA.key, plaintext, peerA.saltBase64);

    assert.equal(env1.alg, 'AES-GCM-256');
    assert.equal(env1.iterations, 100000);
    assert.equal(base64ToUint8(env1.iv).byteLength, 12);
    assert.notEqual(env1.iv, env2.iv, 'IVs must not repeat across encryptions');
    assert.notEqual(env1.ciphertext, env2.ciphertext, 'Ciphertexts must differ with unique IVs');
    assert.ok(!env1.ciphertext.includes('INC-42'), 'Plaintext must not appear in ciphertext');

    const decrypted = await decryptStringPayload(peerB.key, env1);
    assert.equal(decrypted, plaintext);
  });

  await check('E2EE-04', 'crypto', 'Wrong key and tampered ciphertext/IV rejected by AES-GCM auth tag', async () => {
    const env = await encryptStringPayload(peerA.key, 'authenticated-payload', peerA.saltBase64);

    await assert.rejects(() => decryptStringPayload(wrongPeer.key, env));

    const tamperedCipher = base64ToUint8(env.ciphertext);
    tamperedCipher[0] ^= 0xff;
    const badCipherEnv: EncryptedEnvelope = {
      ...env,
      ciphertext: Buffer.from(tamperedCipher).toString('base64'),
    };
    await assert.rejects(() => decryptStringPayload(peerB.key, badCipherEnv));

    const tamperedIv = base64ToUint8(env.iv);
    tamperedIv[0] ^= 0x01;
    const badIvEnv: EncryptedEnvelope = {
      ...env,
      iv: Buffer.from(tamperedIv).toString('base64'),
    };
    await assert.rejects(() => decryptStringPayload(peerB.key, badIvEnv));
  });

  await check('E2EE-05', 'crypto', '64 KB buffer sliced into 4 × 16 KB encrypted chunks reassembles identically', async () => {
    const CHUNK_SIZE = 16384;
    const original = crypto.randomBytes(CHUNK_SIZE * 4);
    const chunkCount = original.byteLength / CHUNK_SIZE;
    assert.equal(chunkCount, 4);

    const encryptedChunks: EncryptedEnvelope[] = [];
    for (let i = 0; i < chunkCount; i++) {
      const slice = original.subarray(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      encryptedChunks.push(await encryptBinaryChunk(peerA.key, slice, peerA.saltBase64));
    }

    const reassembled = new Uint8Array(original.byteLength);
    let offset = 0;
    for (const chunkEnv of encryptedChunks) {
      const plainChunk = await decryptBinaryChunk(peerB.key, chunkEnv);
      assert.equal(plainChunk.byteLength, CHUNK_SIZE);
      reassembled.set(plainChunk, offset);
      offset += plainChunk.byteLength;
    }

    assert.equal(sha256Hex(reassembled), sha256Hex(original));
    return `4 chunks, sha256=${sha256Hex(original).slice(0, 12)}...`;
  });

  await check('E2EE-06', 'crypto', 'WebRTC transport constants match documented 16 KB / 256 KB / 64 KB watermarks', async () => {
    const p2pSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useP2PEngine.ts'), 'utf8');
    assert.match(p2pSrc, /export const CHUNK_SIZE_BYTES = 16384;/);
    assert.match(p2pSrc, /export const MAX_BUFFER_HIGH_WATERMARK = 262144;/);
    assert.match(p2pSrc, /export const BUFFER_LOW_WATERMARK = 65536;/);
    assert.match(p2pSrc, /createDataChannel\('nerve-e2ee-dc'/);
  });

  return { peerA, peerB, wrongPeer, roomId };
}

async function main() {
  console.log('=== Nerve Zero-Account Security Verification Harness ===');

  const cryptoState = await runCryptoChecks();

  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const { proc, stderrChunks } = spawnLocalServer(port);
  const sockets: Socket[] = [];

  try {
    console.log(`\n[2/4] Unauthenticated Server Boot & Fail-Visible Health (${baseUrl})`);
    let health: Record<string, unknown> = {};

    await check('SRV-01', 'server', 'Server boots with zero credentials & reports missing Gemini key fail-visibly', async () => {
      health = await waitForHealth(baseUrl);
      assert.equal(health.ok, true);
      assert.equal(health.protocol, 'nerve.health.v1');
      assert.equal(health.engineVersion, '2.0.0');
      assert.equal(health.runtime, 'node-express');
      assert.equal(health.geminiKeyConfigured, false);
      assert.equal(health.geminiKeyPrefix, 'missing');
      return `runtime=${String(health.runtime)}, geminiKeyConfigured=false`;
    });

    await check('SRV-02', 'server', 'Protected endpoints reject missing or invalid Bearer tokens with 401', async () => {
      const noTokenRes = await fetch(`${baseUrl}/api/v1/engine/manifest`);
      assert.equal(noTokenRes.status, 401);
      const noTokenJson = (await noTokenRes.json()) as Record<string, unknown>;
      assert.equal(noTokenJson.error, 'MISSING_API_KEY');

      const badTokenRes = await fetch(`${baseUrl}/api/v1/engine/manifest`, {
        headers: { Authorization: 'Bearer nrve_live_invalid_token_0000' },
      });
      assert.equal(badTokenRes.status, 401);
      const badTokenJson = (await badTokenRes.json()) as Record<string, unknown>;
      assert.equal(badTokenJson.error, 'UNAUTHORIZED_API_KEY');
    });

    await check('SRV-03', 'server', 'Workspace bootstrap blocks missing same-origin header (403)', async () => {
      const res = await fetch(`${baseUrl}/api/v1/keys/workspace-bootstrap`, { method: 'POST' });
      assert.equal(res.status, 403);
      const json = (await res.json()) as Record<string, unknown>;
      assert.equal(json.error, 'FORBIDDEN_BOOTSTRAP_ORIGIN');
    });

    console.log('\n[3/4] Integration Key Model (Live/Test, 92 Scopes, Copy-Once Sealing)');
    let bootstrapLiveKey = '';
    let createdLiveKey = '';

    await check('KEY-01', 'keys', 'Workspace bootstrap issues signed nrve_live_ & nrve_test_ session keys', async () => {
      const res = await fetch(`${baseUrl}/api/v1/keys/workspace-bootstrap`, {
        method: 'POST',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      assert.equal(res.status, 200);
      const json = (await res.json()) as { liveApiKey: string; testApiKey: string };
      assert.ok(json.liveApiKey.startsWith('nrve_live_'));
      assert.ok(json.testApiKey.startsWith('nrve_test_'));
      bootstrapLiveKey = json.liveApiKey;
    });

    await check('KEY-02', 'keys', 'Authenticated /api/v1/engine/manifest returns gateway metadata', async () => {
      const res = await fetch(`${baseUrl}/api/v1/engine/manifest`, {
        headers: { Authorization: `Bearer ${bootstrapLiveKey}` },
      });
      assert.equal(res.status, 200);
      const json = (await res.json()) as { protocol: string; engineVersion: string; availableEngines: unknown[] };
      assert.equal(json.protocol, 'nerve.engine.gateway.v1');
      assert.equal(json.engineVersion, '2.0.0');
      assert.ok(Array.isArray(json.availableEngines) && json.availableEngines.length > 0);
      return `${json.availableEngines.length} engines listed`;
    });

    await check('KEY-03', 'keys', 'Live & Test key creation grants all 92 ecosystem scopes', async () => {
      const liveRes = await fetch(`${baseUrl}/api/v1/keys/create`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bootstrapLiveKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Verify Live Key', environment: 'live', scopes: ['*'] }),
      });
      assert.equal(liveRes.status, 201);
      const liveJson = (await liveRes.json()) as {
        apiKey: string;
        environment: string;
        scopes: string[];
        sealedAfterIntegration: boolean;
      };
      assert.equal(liveJson.environment, 'live');
      assert.ok(liveJson.apiKey.startsWith('nrve_live_'));
      assert.equal(liveJson.scopes.length, 92);
      assert.equal(liveJson.sealedAfterIntegration, false);
      createdLiveKey = liveJson.apiKey;

      const testRes = await fetch(`${baseUrl}/api/v1/keys/create`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bootstrapLiveKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: 'Verify Test Key', environment: 'test', scopes: ['*'] }),
      });
      assert.equal(testRes.status, 201);
      const testJson = (await testRes.json()) as {
        apiKey: string;
        environment: string;
        scopes: string[];
      };
      assert.equal(testJson.environment, 'test');
      assert.ok(testJson.apiKey.startsWith('nrve_test_'));
      assert.equal(testJson.scopes.length, 92);
      return '92 live + 92 test scopes';
    });

    await check('KEY-04', 'keys', 'Post-integration sealing marks key sealed and /keys/list omits raw secret', async () => {
      const sealRes = await fetch(`${baseUrl}/api/v1/keys/seal`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bootstrapLiveKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ apiKey: createdLiveKey, targetApp: 'Zero-Account Verify Harness' }),
      });
      assert.equal(sealRes.status, 200);
      const sealJson = (await sealRes.json()) as { sealed: boolean; irreversibleDigest: string };
      assert.equal(sealJson.sealed, true);
      assert.ok(sealJson.irreversibleDigest.startsWith('sha256:'));

      const listRes = await fetch(`${baseUrl}/api/v1/keys/list`, {
        headers: { Authorization: `Bearer ${bootstrapLiveKey}` },
      });
      assert.equal(listRes.status, 200);
      const listRaw = await listRes.text();
      assert.ok(!listRaw.includes(createdLiveKey), 'Raw API key must never be returned by /api/v1/keys/list');
      const listJson = JSON.parse(listRaw) as {
        keys: Array<{ keyPrefix: string; sealedAfterIntegration: boolean; scopesCount: number }>;
      };
      const sealedEntry = listJson.keys.find((k) => createdLiveKey.startsWith(k.keyPrefix));
      assert.ok(sealedEntry, 'Sealed key entry should appear by prefix');
      assert.equal(sealedEntry.sealedAfterIntegration, true);
      assert.equal(sealedEntry.scopesCount, 92);
    });

    await check('KEY-05', 'keys', '/api/v1/p2p/e2ee-verify accepts AES-GCM-256/100k and rejects weakened parameters', async () => {
      const goodRes = await fetch(`${baseUrl}/api/v1/p2p/e2ee-verify`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bootstrapLiveKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: cryptoState.roomId,
          keyFingerprint: cryptoState.peerA.fingerprint,
          iterations: 100000,
          algorithm: 'AES-GCM-256',
        }),
      });
      assert.equal(goodRes.status, 200);
      const goodJson = (await goodRes.json()) as { verified: boolean };
      assert.equal(goodJson.verified, true);

      const weakRes = await fetch(`${baseUrl}/api/v1/p2p/e2ee-verify`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${bootstrapLiveKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          roomId: cryptoState.roomId,
          iterations: 1000,
          algorithm: 'AES-GCM-256',
        }),
      });
      assert.equal(weakRes.status, 200);
      const weakJson = (await weakRes.json()) as { verified: boolean };
      assert.equal(weakJson.verified, false);
    });

    console.log('\n[4/4] Two-Peer Encrypted Socket.IO Relay (Zero Accounts)');
    await check('P2P-01', 'p2p', 'Server blindly relays ciphertext between two peers; wrong-key peer rejected', async () => {
      const peerASocket = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
      const peerBSocket = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
      const peerCSocket = ioClient(baseUrl, { transports: ['websocket'], forceNew: true });
      sockets.push(peerASocket, peerBSocket, peerCSocket);

      await Promise.all([
        waitForSocketConnect(peerASocket),
        waitForSocketConnect(peerBSocket),
        waitForSocketConnect(peerCSocket),
      ]);

      const joinA = waitForSocketEvent(peerASocket, 'room:peers');
      peerASocket.emit('room:join', {
        roomId: cryptoState.roomId,
        peerId: 'verify-peer-a',
        handle: 'peer_a',
      });
      await joinA;

      const joinB = waitForSocketEvent(peerBSocket, 'room:peers');
      peerBSocket.emit('room:join', {
        roomId: cryptoState.roomId,
        peerId: 'verify-peer-b',
        handle: 'peer_b',
      });
      await joinB;

      const joinC = waitForSocketEvent(peerCSocket, 'room:peers');
      peerCSocket.emit('room:join', {
        roomId: cryptoState.roomId,
        peerId: 'verify-peer-c',
        handle: 'peer_c_wrong_key',
      });
      await joinC;

      const secretMessage = `nerve-relay-secret-${crypto.randomBytes(6).toString('hex')}`;
      const envelope = await encryptStringPayload(
        cryptoState.peerA.key,
        secretMessage,
        cryptoState.peerA.saltBase64
      );

      const recvBPromise = waitForSocketEvent<{ roomId: string; envelope: EncryptedEnvelope }>(
        peerBSocket,
        'p2p:encrypted-packet'
      );
      const recvCPromise = waitForSocketEvent<{ roomId: string; envelope: EncryptedEnvelope }>(
        peerCSocket,
        'p2p:encrypted-packet'
      );

      const wirePacket = { roomId: cryptoState.roomId, envelope };
      assert.ok(
        !JSON.stringify(wirePacket).includes(secretMessage),
        'Wire packet must contain zero plaintext'
      );
      peerASocket.emit('p2p:encrypted-packet', wirePacket);

      const [packetB, packetC] = await Promise.all([recvBPromise, recvCPromise]);
      const decryptedB = await decryptStringPayload(cryptoState.peerB.key, packetB.envelope);
      assert.equal(decryptedB, secretMessage);

      await assert.rejects(() => decryptStringPayload(cryptoState.wrongPeer.key, packetC.envelope));
      return 'Peer B decrypted, Peer C rejected, zero plaintext on relay';
    });
  } finally {
    for (const s of sockets) {
      s.disconnect();
    }
    if (proc.exitCode === null) {
      proc.kill('SIGTERM');
      await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
          proc.kill('SIGKILL');
          resolve();
        }, 3000);
        proc.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    if (results.some((r) => r.status === 'FAIL') && stderrChunks.length > 0) {
      console.error('\nServer stderr output:\n' + stderrChunks.join(''));
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nSecurity Verification Summary: ${passed} passed, ${failed} failed (${results.length} total)`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`\nSecurity Verification Fatal Error:\n${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
