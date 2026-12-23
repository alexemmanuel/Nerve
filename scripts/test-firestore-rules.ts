/**
 * Executable Firestore Security Rules Test Suite (Firestore Emulator)
 *
 * Executes all 14 adversarial specifications from `firestore.rules.test.ts`
 * (DIRTY_DOZEN_SECURITY_TESTS) plus positive owner-allow controls against the
 * real Firestore Emulator loaded with `firestore.rules`.
 *
 * Run via:
 *   npm run test:rules:emulator
 * or inside `firebase emulators:exec --only firestore --project demo-nerve-rules "npm run test:rules"`.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import { DIRTY_DOZEN_SECURITY_TESTS } from '../firestore.rules.test.ts';

const PROJECT_ID = 'demo-nerve-rules';

function parseEmulatorHost(): { host: string; port: number } {
  const raw = (process.env.FIRESTORE_EMULATOR_HOST || '').trim();
  if (!raw) {
    throw new Error(
      'FIRESTORE_EMULATOR_HOST is not set. Refusing to skip or mock Firestore rules checks.\n' +
        'Run against the real Firestore Emulator with:\n' +
        '  npm run test:rules:emulator\n' +
        'or:\n' +
        '  firebase emulators:exec --only firestore --project demo-nerve-rules "npm run test:rules"'
    );
  }
  const idx = raw.lastIndexOf(':');
  if (idx === -1) {
    throw new Error(`Invalid FIRESTORE_EMULATOR_HOST format: "${raw}" (expected host:port).`);
  }
  const host = raw.slice(0, idx);
  const port = Number(raw.slice(idx + 1));
  if (!host || !Number.isInteger(port) || port <= 0) {
    throw new Error(`Invalid FIRESTORE_EMULATOR_HOST value: "${raw}".`);
  }
  return { host, port };
}

function makeValidProfile(uid: string, overrides: Record<string, unknown> = {}) {
  return {
    uid,
    githubHandle: `dev_${uid}`,
    displayName: `Developer ${uid}`,
    avatarUrl: `https://avatars.githubusercontent.com/u/100?v=4`,
    publicRepos: 42,
    followers: 120,
    following: 30,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function makeValidPeer(ownerId: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerId,
    handle: 'gaearon',
    name: 'Dan Abramov',
    role: 'Core Maintainer',
    organization: 'Independent',
    avatarUrl: 'https://avatars.githubusercontent.com/u/810438?v=4',
    youFollowThem: true,
    theyFollowYou: true,
    proofOfWorkCommits: 256,
    focusModeOptOut: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function verifiedEmailContext(env: RulesTestEnvironment, uid: string) {
  return env.authenticatedContext(uid, {
    email: `${uid}@example.com`,
    email_verified: true,
    firebase: { sign_in_provider: 'password' },
  });
}

function unverifiedEmailContext(env: RulesTestEnvironment, uid: string) {
  return env.authenticatedContext(uid, {
    email: `${uid}@example.com`,
    email_verified: false,
    firebase: { sign_in_provider: 'password' },
  });
}

function githubOAuthContext(env: RulesTestEnvironment, uid: string) {
  return env.authenticatedContext(uid, {
    email: `${uid}@example.com`,
    email_verified: false,
    firebase: { sign_in_provider: 'github.com' },
  });
}

async function seedExistingDocs(env: RulesTestEnvironment) {
  const fixedTime = Timestamp.fromDate(new Date('2026-01-01T00:00:00.000Z'));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users_public', 'usr_1'), {
      ...makeValidProfile('usr_1'),
      createdAt: fixedTime,
      updatedAt: fixedTime,
    });
    await setDoc(doc(db, 'users_public', 'usr_2'), {
      ...makeValidProfile('usr_2'),
      createdAt: fixedTime,
      updatedAt: fixedTime,
    });
    await setDoc(doc(db, 'github_peers', 'peer_1'), {
      ...makeValidPeer('usr_1'),
      createdAt: fixedTime,
      updatedAt: fixedTime,
    });
    await setDoc(doc(db, 'github_peers', 'peer_owned_by_usr_1'), {
      ...makeValidPeer('usr_1'),
      createdAt: fixedTime,
      updatedAt: fixedTime,
    });
  });
}

async function main() {
  const { host, port } = parseEmulatorHost();
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  let testEnv: RulesTestEnvironment | undefined;
  const results: Array<{ id: string; name: string; status: 'PASS' | 'FAIL'; error?: string }> = [];
  const coveredDirtyDozenIds = new Set<number>();

  async function runCase(id: string, name: string, fn: () => Promise<void>, dirtyDozenId?: number) {
    try {
      await fn();
      results.push({ id, name, status: 'PASS' });
      if (dirtyDozenId !== undefined) coveredDirtyDozenIds.add(dirtyDozenId);
      console.log(`  PASS  [${id}] ${name}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ id, name, status: 'FAIL', error: message });
      console.error(`  FAIL  [${id}] ${name}\n        -> ${message}`);
    }
  }

  try {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: { rules, host, port },
    });

    console.log(`\nRunning Firestore Security Rules tests against emulator ${host}:${port}`);
    console.log(`Loaded rules: ${rulesPath} (${rules.length} bytes)`);
    console.log(`Adversarial specs defined in firestore.rules.test.ts: ${DIRTY_DOZEN_SECURITY_TESTS.length}\n`);

    await testEnv.clearFirestore();

    const env = testEnv;

    // ------------------------------------------------------------------
    // Adversarial Suite (14 cases from DIRTY_DOZEN_SECURITY_TESTS)
    // ------------------------------------------------------------------
    await runCase('DD-01', DIRTY_DOZEN_SECURITY_TESTS[0].name, async () => {
      const db = env.unauthenticatedContext().firestore();
      await assertFails(setDoc(doc(db, 'users_public', 'usr_1'), makeValidProfile('usr_1')));
    }, 1);

    await runCase('DD-02', DIRTY_DOZEN_SECURITY_TESTS[1].name, async () => {
      const db = unverifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(setDoc(doc(db, 'users_public', 'usr_1'), makeValidProfile('usr_1')));
    }, 2);

    await runCase('DD-03', DIRTY_DOZEN_SECURITY_TESTS[2].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(setDoc(doc(db, 'users_public', 'usr_2'), makeValidProfile('usr_2')));
    }, 3);

    await seedExistingDocs(env);

    await runCase('DD-04', DIRTY_DOZEN_SECURITY_TESTS[3].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(
        setDoc(
          doc(db, 'github_peers', 'peer_shadow_create'),
          makeValidPeer('usr_1', { isAdmin: true })
        )
      );
    }, 4);

    await runCase('DD-05', DIRTY_DOZEN_SECURITY_TESTS[4].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(
        updateDoc(doc(db, 'github_peers', 'peer_1'), {
          secretToken: 'leak',
          updatedAt: serverTimestamp(),
        })
      );
    }, 5);

    await runCase('DD-06', DIRTY_DOZEN_SECURITY_TESTS[5].name, async () => {
      const db = verifiedEmailContext(env, 'usr_2').firestore();
      await assertFails(getDoc(doc(db, 'github_peers', 'peer_owned_by_usr_1')));
    }, 6);

    await runCase('DD-07', DIRTY_DOZEN_SECURITY_TESTS[6].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(setDoc(doc(db, 'github_peers', 'bad$id!@#'), makeValidPeer('usr_1')));
    }, 7);

    await runCase('DD-08', DIRTY_DOZEN_SECURITY_TESTS[7].name, async () => {
      const db = verifiedEmailContext(env, 'usr_overflow').firestore();
      await assertFails(
        setDoc(
          doc(db, 'users_public', 'usr_overflow'),
          makeValidProfile('usr_overflow', { displayName: 'A'.repeat(250) })
        )
      );
    }, 8);

    await runCase('DD-09', DIRTY_DOZEN_SECURITY_TESTS[8].name, async () => {
      const db = verifiedEmailContext(env, 'usr_tsforge').firestore();
      await assertFails(
        setDoc(
          doc(db, 'users_public', 'usr_tsforge'),
          makeValidProfile('usr_tsforge', {
            createdAt: Timestamp.fromDate(new Date('1999-01-01T00:00:00Z')),
          })
        )
      );
    }, 9);

    await runCase('DD-10', DIRTY_DOZEN_SECURITY_TESTS[9].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(
        updateDoc(doc(db, 'github_peers', 'peer_1'), {
          ownerId: 'usr_2',
          updatedAt: serverTimestamp(),
        })
      );
    }, 10);

    await runCase('DD-11', DIRTY_DOZEN_SECURITY_TESTS[10].name, async () => {
      const db = verifiedEmailContext(env, 'usr_type').firestore();
      await assertFails(
        setDoc(
          doc(db, 'users_public', 'usr_type'),
          makeValidProfile('usr_type', { publicRepos: '100' })
        )
      );
    }, 11);

    await runCase('DD-12', DIRTY_DOZEN_SECURITY_TESTS[11].name, async () => {
      const db = verifiedEmailContext(env, 'usr_without_profile').firestore();
      await assertFails(
        setDoc(doc(db, 'github_peers', 'peer_orphan'), makeValidPeer('usr_without_profile'))
      );
    }, 12);

    await runCase('DD-13', DIRTY_DOZEN_SECURITY_TESTS[12].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(getDoc(doc(db, 'users_public', 'usr_2')));
    }, 13);

    await runCase('DD-14', DIRTY_DOZEN_SECURITY_TESTS[13].name, async () => {
      const db = verifiedEmailContext(env, 'usr_1').firestore();
      await assertFails(
        updateDoc(doc(db, 'users_public', 'usr_1'), {
          website: 'javascript:alert(1)',
          updatedAt: serverTimestamp(),
        })
      );
    }, 14);

    // Ensure every declared spec in DIRTY_DOZEN_SECURITY_TESTS was executed
    for (const spec of DIRTY_DOZEN_SECURITY_TESTS) {
      assert.equal(
        coveredDirtyDozenIds.has(spec.id),
        true,
        `Spec #${spec.id} (${spec.name}) was not covered by an executable emulator assertion.`
      );
    }

    // ------------------------------------------------------------------
    // Positive Owner Controls (verify rules permit valid owner workflows)
    // ------------------------------------------------------------------
    await runCase('OK-01', 'Verified owner can create own /users_public/{uid}', async () => {
      const db = verifiedEmailContext(env, 'usr_owner').firestore();
      await assertSucceeds(
        setDoc(doc(db, 'users_public', 'usr_owner'), makeValidProfile('usr_owner'))
      );
    });

    await runCase('OK-02', 'Verified owner can read own /users_public/{uid}', async () => {
      const db = verifiedEmailContext(env, 'usr_owner').firestore();
      await assertSucceeds(getDoc(doc(db, 'users_public', 'usr_owner')));
    });

    await runCase('OK-03', 'Verified owner can update allowed profile fields with https URL', async () => {
      const db = verifiedEmailContext(env, 'usr_owner').firestore();
      await assertSucceeds(
        updateDoc(doc(db, 'users_public', 'usr_owner'), {
          displayName: 'Updated Owner Name',
          website: 'https://nerve-henna-beta.vercel.app',
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCase('OK-04', 'Verified owner with parent profile can create /github_peers/{peerId}', async () => {
      const db = verifiedEmailContext(env, 'usr_owner').firestore();
      await assertSucceeds(
        setDoc(doc(db, 'github_peers', 'peer_owner_ok'), makeValidPeer('usr_owner'))
      );
    });

    await runCase('OK-05', 'Verified owner can read & update allowed peer fields', async () => {
      const db = verifiedEmailContext(env, 'usr_owner').firestore();
      await assertSucceeds(getDoc(doc(db, 'github_peers', 'peer_owner_ok')));
      await assertSucceeds(
        updateDoc(doc(db, 'github_peers', 'peer_owner_ok'), {
          youFollowThem: false,
          focusModeOptOut: true,
          updatedAt: serverTimestamp(),
        })
      );
    });

    await runCase('OK-06', 'Verified owner can delete own peer & profile', async () => {
      const db = verifiedEmailContext(env, 'usr_owner').firestore();
      await assertSucceeds(deleteDoc(doc(db, 'github_peers', 'peer_owner_ok')));
      await assertSucceeds(deleteDoc(doc(db, 'users_public', 'usr_owner')));
    });

    await runCase('OK-07', 'GitHub OAuth provider user can create own /users_public/{uid}', async () => {
      const db = githubOAuthContext(env, 'usr_gh_oauth').firestore();
      await assertSucceeds(
        setDoc(doc(db, 'users_public', 'usr_gh_oauth'), makeValidProfile('usr_gh_oauth'))
      );
    });
  } finally {
    if (testEnv) {
      await testEnv.cleanup();
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const failed = results.filter((r) => r.status === 'FAIL').length;
  console.log(`\nFirestore Rules Emulator Summary: ${passed} passed, ${failed} failed (${results.length} total)`);

  if (failed > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(`\nFirestore Rules Test Error:\n${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
