import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import * as d3 from 'd3';
import {
  Key,
  Copy,
  Check,
  Code2,
  Plus,
  Webhook,
  Play,
  Activity,
  RefreshCw,
  TrendingUp,
  Clock,
  Filter,
  Shield,
  Trash2,
  Terminal,
  X,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  Globe,
  ShieldCheck,
  PenLine,
  Edit3,
  FileText,
  Send,
  Search,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { ENGINE_SDK_SPECS, RepositoryContext } from '../data/mockWorkspaceData';
import {
  IncidentWorkflowReport,
  isIncidentResolvedStatus,
} from '../data/incidentReports';
import { IntegrationUnlockOverlay } from './IntegrationUnlockOverlay';
import { EditableCodeBlock, MessageContentWithEditableCode } from './EditableCodeBlock';
import { maskSecretKey, isKeySealed, sealKeyAfterUse } from '../utils/securityEncoding';
import { copyTextToClipboard } from '../utils/clipboard';
import {
  auth,
  githubProvider,
  GithubAuthProvider,
  googleStandardProvider,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithGoogleForGmail,
  getCachedGmailAccessToken,
  setCachedGmailAccessToken,
  formatAuthErrorMessage,
  User,
} from '../firebase';

export interface SshKeyConfigItem {
  id: string;
  title: string;
  targetRepo: string;
  keyType: 'ed25519' | 'rsa';
  publicKey: string;
  fingerprint: string;
  gitSshCommand: string;
  status: 'Connected' | 'Verified';
  createdAt: string;
}

export interface GitHubSshKeyItem {
  id: number;
  title: string;
  key: string;
  fingerprint?: string;
  verified: boolean;
  read_only?: boolean;
  created_at: string;
  url?: string;
}

export type CiBuildState = 'Passing' | 'Failing' | 'Running' | 'Pending';

export interface CiBuildHistoryItem {
  buildId: string;
  status: CiBuildState;
  commit: string;
  duration: string;
  timestamp: string;
}

export interface CiBuildHealthItem {
  repo: string;
  branch: string;
  workflowName: string;
  status: CiBuildState;
  latestCommit: string;
  duration: string;
  lastRunAt: string;
  runner: string;
  recentBuilds?: CiBuildHistoryItem[];
}

export interface CiMetricDayPoint {
  dayIndex: number;
  dateLabel: string;
  successRate: number;
  avgDurationSec: number;
  deploymentsCount: number;
}

interface IntegrationProps {
  keyEnvironment: 'live' | 'test';
  onChangeEnvironment: (env: 'live' | 'test') => void;
  liveApiKey: string;
  testApiKey: string;
  onGenerateNewKey: (orgName: string, env: 'live' | 'test') => Promise<void>;
  onTriggerWebhook?: (eventType: 'issues' | 'pull_request') => Promise<void>;
  repositories: Record<string, RepositoryContext>;
  incidentReports?: IncidentWorkflowReport[];
  currentUser?: User | null;
  emailSession?: { uid: string; email: string; displayName: string } | null;
  verifiedEmail?: string;
  requiresReverification?: boolean;
  onChangeVerifiedEmail?: (email: string) => void;
  onSignOut?: () => Promise<void> | void;
  onAutoLockSignOut?: () => Promise<void> | void;
  onBackToWorkspace?: () => void;
  onOpenConnectedUsers?: (email: string) => void;
  onUserAuthenticated?: (
    user: User | null,
    emailSession?: { uid: string; email: string; displayName: string } | null
  ) => void;
  onUpdateRepoCiStatus?: (repo: string, status: 'Passing' | 'Failing' | 'Running') => void;
  onSyncTerminalExecution?: (
    command: string,
    output: string,
    exitCode: number,
    telemetry?: { cpuPercent: number; memoryMb: number } | null
  ) => void;
  isDark: boolean;
}

const NERVE_PROFILE_EMAIL = 'nervep2p@gmail.com';

const LIVE_ENDPOINTS: Array<{
  id: string;
  label: string;
  method?: 'GET' | 'POST';
  path: string;
  defaultBody: Record<string, unknown>;
}> = [
  {
    id: 'webhook',
    label: 'Webhook',
    path: '/api/v1/webhooks/github',
    defaultBody: {
      event: 'issues',
      action: 'opened',
      repository: { full_name: 'vitejs/vite' },
      sender: { login: 'developer-a' },
      issue: {
        title: 'Audit outbound security headers on preview server',
        body: 'Triggered from webhook integration verification on package.json:L1',
      },
      filePath: 'package.json',
      lineNumber: 1,
    },
  },
  {
    id: 'trust',
    label: '1. PoW Gate',
    path: '/api/v1/trust/verify-mutual',
    defaultBody: {
      initiatorHandle: 'developer-a',
      recipientHandle: 'developer-b',
      initiatorFollowsRecipient: true,
      recipientFollowsInitiator: true,
      proofOfWorkCommits: 120,
      requireMinCommits: 15,
    },
  },
  {
    id: 'sovereignty',
    label: '2. Focus Mode',
    path: '/api/v1/sovereignty/status',
    defaultBody: {
      developerHandle: 'developer-a',
      globalFocusMode: true,
      allowIncidentPingsFromMaintainedRepos: true,
    },
  },
  {
    id: 'syntax',
    label: '3. Deep-Link',
    path: '/api/v1/syntax/parse',
    defaultBody: {
      text: 'Inspecting vitejs/vite#main/package.json:L1',
    },
  },
  {
    id: 'codespaces',
    label: '4. Live HTTP / CLI Probe',
    path: '/api/v1/codespaces/execute',
    defaultBody: {
      command: 'curl -i https://api.example.com/health',
      repo: 'vitejs/vite',
      branch: 'main',
    },
  },
  {
    id: 'security_audit_cli',
    label: '4b. Security Audit',
    path: '/api/v1/codespaces/execute',
    defaultBody: {
      command: 'security audit https://api.example.com/health',
      repo: 'workspace',
      branch: 'main',
    },
  },
  {
    id: 'anchor_audit_cli',
    label: '4c. Endpoint Audit',
    path: '/api/v1/codespaces/execute',
    defaultBody: {
      command: 'anchor test https://api.example.com/health',
      repo: 'workspace',
      branch: 'main',
    },
  },
  {
    id: 'tls_check_cli',
    label: '4d. Live TLS / SSL',
    path: '/api/v1/codespaces/execute',
    defaultBody: {
      command: 'ssl check api.example.com',
      repo: 'workspace',
      branch: 'main',
    },
  },
  {
    id: 'shark',
    label: '5. Nerve Shark',
    path: '/api/v1/copilot/collaborate',
    defaultBody: {
      prompt: 'Audit package.json dependencies and outbound TLS headers for security issues.',
      repo: 'vitejs/vite',
      branch: 'main',
      filePath: 'package.json',
      participants: ['developer-a', 'developer-b'],
    },
  },
  {
    id: 'incident',
    label: '6. Multi-Scope /bug',
    path: '/api/v1/incidents/dispatch',
    defaultBody: {
      reporterHandle: 'developer-a',
      issueType: 'security_audit',
      targetUrl: 'https://api.example.com/health',
      httpMethod: 'GET',
      severity: 'Medium',
      verificationCommand: 'security audit https://api.example.com/health',
      targetRepo: 'api.example.com',
      branch: 'main',
      filePath: '/health',
      lineNumber: 1,
      summary: 'Live security header and TLS posture audit for tested endpoint',
    },
  },
  {
    id: 'ssh_generate',
    label: '7. SSH Key Gen',
    path: '/api/v1/ssh/generate',
    defaultBody: {
      title: 'Local Git Surface',
      targetRepo: 'vitejs/vite',
      keyType: 'ed25519',
    },
  },
  {
    id: 'ci_track',
    label: '8. Track Repo CI',
    path: '/api/v1/ci/track-repo',
    defaultBody: {
      repo: 'vitejs/vite',
      branch: 'main',
      workflowName: 'CI',
    },
  },
  {
    id: 'codespace_telemetry',
    label: '9. Runtime Telemetry',
    method: 'GET',
    path: '/api/v1/codespaces/telemetry?active=true',
    defaultBody: {},
  },
  {
    id: 'p2p_signaling',
    label: '10. WebRTC Signal',
    path: '/api/v1/p2p/signaling-status',
    defaultBody: {
      roomId: 'global-dev-room',
    },
  },
  {
    id: 'p2p_e2ee',
    label: '11. E2EE Verify',
    path: '/api/v1/p2p/e2ee-verify',
    defaultBody: {
      roomId: 'global-dev-room',
      algorithm: 'AES-GCM-256',
      iterations: 100000,
    },
  },
  {
    id: 'p2p_datachannel_stream',
    label: '12. P2P 16KB Stream',
    path: '/api/v1/p2p/datachannel-stream',
    defaultBody: {
      roomId: 'global-dev-room',
      channelLabel: 'nerve-e2ee-dc',
      chunkSizeBytes: 16384,
      highWatermarkBytes: 262144,
      lowWatermarkBytes: 65536,
    },
  },
  {
    id: 'incident_triage_logs',
    label: '13. AI Log Triage',
    path: '/api/v1/incidents/triage-logs',
    defaultBody: {
      ticketId: 'INC-709',
      repo: 'api.example.com',
      branch: 'main',
      targetUrl: 'https://api.example.com/health',
      filePath: '/health',
      lineNumber: 1,
      failureLogs: [
        'Missing Content-Security-Policy header on https://api.example.com/health',
        'Process completed with exit code 1.',
      ],
    },
  },
  {
    id: 'engine_callout',
    label: '14. 3P Engine Call',
    path: '/api/v1/engine/call',
    defaultBody: {
      engine: 'codespaces',
      action: 'execute',
      payload: {
        command: 'security audit https://api.example.com/health',
        repo: 'workspace',
        branch: 'main',
      },
    },
  },
  {
    id: 'terminal_export',
    label: '15. Log Copy & .txt',
    path: '/api/v1/terminal/export-logs',
    defaultBody: {
      instanceName: 'terminal',
      subTab: 'build',
      logs: [
        '$ curl -i https://api.example.com/health',
        'HTTP/1.1 200 OK',
        'Content-Type: application/json',
      ],
    },
  },
  {
    id: 'firebase_sync',
    label: '16. Firebase Sync',
    path: '/api/v1/firebase/sync-status',
    defaultBody: {
      projectId: 'gen-lang-client-0310681320',
      firestoreDatabaseId: 'ai-studio-gitsurfacenative-a6673b36-a9a3-4ed1-b52e-1d3c6bf8ad06',
      region: 'europe-west2',
    },
  },
  {
    id: 'peer_delete',
    label: '17. Peer Manage',
    path: '/api/v1/peers/manage',
    defaultBody: {
      operation: 'track',
      peerHandle: 'yyx990803',
      ownerUid: 'authenticated-user',
    },
  },
  {
    id: 'github_oauth',
    label: '18. GitHub OAuth',
    path: '/api/v1/auth/github-oauth',
    defaultBody: {
      providerId: 'github.com',
      scopes: ['read:user'],
      syncFirestorePeers: true,
    },
  },
  {
    id: 'google_oauth',
    label: '19. Google OAuth',
    path: '/api/v1/auth/google-oauth',
    defaultBody: {
      providerId: 'google.com',
      scopes: ['https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/gmail.send'],
      syncFirestorePeers: true,
    },
  },
  {
    id: 'github_ssh_keys',
    label: '20. GitHub SSH Keys',
    method: 'GET',
    path: '/api/v1/github/ssh-keys?username=torvalds',
    defaultBody: {},
  },
  {
    id: 'pr_diff',
    label: '21. Live Commit Diff',
    path: '/api/v1/pull-requests/diff',
    defaultBody: {
      repo: 'vitejs/vite',
      branch: 'main',
      filePath: 'package.json',
    },
  },
  {
    id: 'third_party_ssh',
    label: '22. 3P Multi-Repo SSH',
    path: '/api/v1/ssh-keys/third-party',
    defaultBody: {
      provider: 'gitlab',
      title: 'GitLab CI/CD Deploy Key',
      keyType: 'ed25519',
      host: 'gitlab.com',
      purpose: 'both',
    },
  },
  {
    id: 'offline_flush',
    label: '23. Offline Queue Flush',
    path: '/api/v1/offline/flush',
    defaultBody: {
      queue: [
        {
          id: 'off_act_01',
          type: 'bug_dispatch',
          createdAt: new Date().toISOString(),
        },
      ],
    },
  },
  {
    id: 'p2p_message_lifecycle',
    label: '24. Msg Edit/Delete',
    path: '/api/v1/p2p/message-lifecycle',
    defaultBody: {
      action: 'edit',
      scope: 'both',
      messageId: 'msg_01',
      roomId: 'global-dev-room',
    },
  },
  {
    id: 'users_by_email',
    label: '25. Email @users',
    path: '/api/v1/users/by-email',
    defaultBody: {
      email: NERVE_PROFILE_EMAIL,
    },
  },
  {
    id: 'p2p_message_search',
    label: '26. Chat Msg Search',
    path: '/api/v1/p2p/messages/search',
    defaultBody: {
      channelId: 'developer-b',
      query: 'health',
      messages: [
        {
          id: 'msg_01',
          senderHandle: 'developer-b',
          senderName: 'Developer B',
          senderRole: 'peer',
          timestamp: '10:12 AM',
          text: 'Verified https://api.example.com/health headers and vitejs/vite#main/package.json:L1.',
        },
      ],
    },
  },
  {
    id: 'p2p_channel_control',
    label: '27. Channel Close/Exit',
    path: '/api/v1/p2p/channel-control',
    defaultBody: {
      channelId: 'nerve-shark',
      command: '/exit',
      isSharkThinking: true,
    },
  },
  {
    id: 'health_gemini_probe',
    label: '28. Health & Gemini Probe',
    method: 'GET',
    path: '/api/v1/health?probe=gemini',
    defaultBody: {
      probe: 'gemini',
      contactEmail: NERVE_PROFILE_EMAIL,
    },
  },
  {
    id: 'profile_verify_sync',
    label: '29. Profile Sync (Email)',
    path: '/api/v1/profile/verify-sync',
    defaultBody: {
      platform: 'github',
      username: 'torvalds',
      signedInEmail: NERVE_PROFILE_EMAIL,
    },
  },
  {
    id: 'incident_workflow_control',
    label: '30. Incident STOP / Log',
    path: '/api/v1/incidents/workflow-control',
    defaultBody: {
      action: 'stop_discard',
      ticketId: 'INC-709',
      status: 'Investigating',
    },
  },
  {
    id: 'ui_navigation_menu',
    label: '31. Full-View Plain Drawer',
    path: '/api/v1/ui/navigation-menu',
    defaultBody: {
      isAuthenticated: true,
      email: NERVE_PROFILE_EMAIL,
    },
  },
  {
    id: 'engine_manifest',
    label: '32. Engine Manifest',
    method: 'GET',
    path: '/api/v1/engine/manifest',
    defaultBody: {},
  },
  {
    id: 'webhooks_events',
    label: '33. Webhook Feed',
    method: 'GET',
    path: '/api/v1/webhooks/events',
    defaultBody: {},
  },
  {
    id: 'trust_follow',
    label: '34. Follow Graph Sync',
    path: '/api/v1/trust/follow',
    defaultBody: {
      followerHandle: 'developer-a',
      targetHandle: 'developer-b',
      action: 'follow',
    },
  },
  {
    id: 'keys_list',
    label: '35. Live/Test Key Attributes',
    method: 'GET',
    path: '/api/v1/keys/list',
    defaultBody: {},
  },
  {
    id: 'output_analyzer_call',
    label: '36. Output Analyzer Engine',
    path: '/api/v1/engine/call',
    defaultBody: {
      engine: 'output_analyzer',
      action: 'execute',
      payload: {
        command: 'curl -i https://api.example.com/health',
        exitCode: 0,
      },
    },
  },
  {
    id: 'display_board_call',
    label: '37. Display Board, Chambers & Rotate',
    path: '/api/v1/engine/call',
    defaultBody: {
      engine: 'display_board',
      action: 'execute',
      payload: {
        mode: 'split',
        rotateSwap: false,
        accordionCollapse: true,
        silentInletChambers: true,
        fullDisplayToggle: true,
        restorePreSplitOnCollapse: true,
      },
    },
  },
  {
    id: 'integration_sync_call',
    label: '38. Integration Terminal Sync',
    path: '/api/v1/engine/call',
    defaultBody: {
      engine: 'integration_sync',
      action: 'execute',
      payload: {
        syncTerminal: true,
        environment: 'live',
      },
    },
  },
];

// Safe ISO timestamp formatter preventing RangeError: Invalid time value crashes
const safeFormatIsoTime = (dateStr?: string): string => {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toISOString().slice(11, 19) + ' UTC';
  } catch {
    return '—';
  }
};

export const Integration: React.FC<IntegrationProps> = ({
  keyEnvironment,
  onChangeEnvironment,
  liveApiKey,
  testApiKey,
  onGenerateNewKey,
  onTriggerWebhook,
  repositories,
  incidentReports = [],
  currentUser = null,
  emailSession: _emailSession = null,
  verifiedEmail,
  requiresReverification,
  onChangeVerifiedEmail,
  onSignOut,
  onAutoLockSignOut,
  onBackToWorkspace,
  onOpenConnectedUsers,
  onUserAuthenticated,
  onUpdateRepoCiStatus,
  onSyncTerminalExecution,
  isDark,
}) => {
  const activeKey = keyEnvironment === 'live' ? liveApiKey : testApiKey;

  const [selectedSdkId, setSelectedSdkId] = useState<string>(ENGINE_SDK_SPECS[0].id);
  const [copiedKey, setCopiedKey] = useState<boolean>(false);
  const [copiedSnippet, setCopiedSnippet] = useState<boolean>(false);
  const [copiedQuickstart, setCopiedQuickstart] = useState<boolean>(false);
  const [customOrg, setCustomOrg] = useState<string>('');
  const [isCreatingKey, setIsCreatingKey] = useState<boolean>(false);
  const [activeKeySealed, setActiveKeySealed] = useState<boolean>(() => isKeySealed(activeKey));

  const needsReverificationGate = Boolean(
    requiresReverification ?? (currentUser || _emailSession)
  );

  // Ephemeral Unlock State: shows reverification overlay when returning/reloading, or normal sign-in after explicit Sign Out
  const [localVerifiedEmail, setLocalVerifiedEmail] = useState<string>('');
  const [isUnlockPromptConfirmed, setIsUnlockPromptConfirmed] = useState<boolean>(
    () => !needsReverificationGate
  );
  const integrationVerifiedEmail =
    verifiedEmail !== undefined ? verifiedEmail : localVerifiedEmail;

  useEffect(() => {
    if (!integrationVerifiedEmail && !needsReverificationGate) {
      setIsUnlockPromptConfirmed(true);
    }
  }, [integrationVerifiedEmail, needsReverificationGate]);

  const setAndPersistVerifiedEmail = (email: string) => {
    setLocalVerifiedEmail(email);
    if (onChangeVerifiedEmail) {
      onChangeVerifiedEmail(email);
    }
  };

  const [integrationProviderType, setIntegrationProviderType] = useState<'user' | 'third-party'>('user');
  const [gateEmailInput, setGateEmailInput] = useState<string>('');
  const [gateCodeInput, setGateCodeInput] = useState<string>('');
  const [gateStep, setGateStep] = useState<'email' | 'code'>('email');
  const [gateError, setGateError] = useState<string>('');
  const [gateDispatchMessage, setGateDispatchMessage] = useState<string>('');
  const [isVerifyingGate, setIsVerifyingGate] = useState<boolean>(false);
  const [showGmailSendConfirmModal, setShowGmailSendConfirmModal] = useState<boolean>(false);

  // Auto-dismiss gate warnings & notices after 6 seconds
  useEffect(() => {
    if (!gateError) return;
    const timer = setTimeout(() => setGateError(''), 6000);
    return () => clearTimeout(timer);
  }, [gateError]);

  useEffect(() => {
    if (!gateDispatchMessage) return;
    const timer = setTimeout(() => setGateDispatchMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [gateDispatchMessage]);

  // Auto-lock and auto-sign out when user switches browser tabs/windows while unlocked
  useEffect(() => {
    if (!integrationVerifiedEmail) return;

    const handleTabHide = () => {
      if (document.visibilityState === 'hidden' && !isVerifyingGate) {
        setAndPersistVerifiedEmail('');
        setIsUnlockPromptConfirmed(false);
        setGateStep('email');
        setGateCodeInput('');
        setGateError('');
        setGateDispatchMessage('');
        if (onAutoLockSignOut) {
          void onAutoLockSignOut();
        } else {
          void onSignOut?.();
        }
      }
    };

    document.addEventListener('visibilitychange', handleTabHide);
    return () => {
      document.removeEventListener('visibilitychange', handleTabHide);
    };
  }, [integrationVerifiedEmail, isVerifyingGate]);
  const [pendingGmailToken, setPendingGmailToken] = useState<string | null>(() =>
    getCachedGmailAccessToken()
  );

  // GitHub Settings-style Navigation Tabs & Collapsible Scopes State
  const [activeIntegrationTab, setActiveIntegrationTab] = useState<
    'overview' | 'keys' | 'ssh' | 'api' | 'shark'
  >('overview');
  const [showAllScopes, setShowAllScopes] = useState<boolean>(false);
  const [scopeSearchQuery, setScopeSearchQuery] = useState<string>('');

  // Embedded Nerve Shark Integration Chatbox State
  interface IntegrationSharkMessage {
    id: string;
    role: 'user' | 'assistant';
    text: string;
    timestamp: string;
    edited?: boolean;
    suggestedPatch?: string;
    suggestedFollowUps?: string[];
  }
  interface IntegrationSharkDraft {
    id: string;
    savedAt: string;
    unsentText: string;
    messages: IntegrationSharkMessage[];
    preview: string;
  }
  const [integrationSharkDrafts, setIntegrationSharkDrafts] = useState<IntegrationSharkDraft[]>(
    () => {
      try {
        const saved = localStorage.getItem('nerve_integration_shark_drafts_v1');
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) return parsed;
        }
      } catch {
        // Ignore storage error
      }
      return [];
    }
  );
  const [showIntegrationDraftsMenu, setShowIntegrationDraftsMenu] = useState<boolean>(false);
  const [editingIntegrationMsgId, setEditingIntegrationMsgId] = useState<string | null>(null);
  const [editingIntegrationMsgText, setEditingIntegrationMsgText] = useState<string>('');
  const [integrationSharkMessages, setIntegrationSharkMessages] = useState<
    IntegrationSharkMessage[]
  >(() => {
    try {
      const archived = localStorage.getItem('nerve_integration_shark_archived_v1') === '1';
      if (archived) {
        return [];
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  useEffect(() => {
    try {
      if (localStorage.getItem('nerve_integration_shark_archived_v1') === '1') {
        localStorage.removeItem('nerve_integration_shark_archived_v1');
      }
    } catch {
      // Ignore storage error
    }
  }, []);
  const [integrationSharkInput, setIntegrationSharkInput] = useState<string>('');
  const [isIntegrationSharkThinking, setIsIntegrationSharkThinking] = useState<boolean>(false);
  const integrationSharkAbortRef = useRef<AbortController | null>(null);
  const integrationSharkReqIdRef = useRef<number>(0);
  const integrationSharkMsgsRef = useRef<IntegrationSharkMessage[]>(integrationSharkMessages);
  const integrationSharkInputRef = useRef<string>(integrationSharkInput);
  const integrationTabArchivedRef = useRef<boolean>(false);

  useEffect(() => {
    integrationSharkMsgsRef.current = integrationSharkMessages;
  }, [integrationSharkMessages]);

  useEffect(() => {
    integrationSharkInputRef.current = integrationSharkInput;
  }, [integrationSharkInput]);

  useEffect(() => {
    try {
      localStorage.setItem(
        'nerve_integration_shark_drafts_v1',
        JSON.stringify(integrationSharkDrafts)
      );
    } catch {
      // Ignore storage error
    }
  }, [integrationSharkDrafts]);

  useEffect(() => {
    const archiveIntegrationSharkOnClose = () => {
      if (integrationTabArchivedRef.current) return;
      const msgs = integrationSharkMsgsRef.current;
      const unsent = integrationSharkInputRef.current.trim();
      if (msgs.length === 0 && !unsent) return;

      integrationTabArchivedRef.current = true;
      const lastMsg = msgs[msgs.length - 1];
      const draft: IntegrationSharkDraft = {
        id: `int-draft-${Date.now()}`,
        savedAt: new Date().toLocaleTimeString(),
        unsentText: unsent,
        messages: msgs,
        preview: unsent
          ? `Draft: ${unsent}`
          : lastMsg?.text
          ? lastMsg.text.slice(0, 90)
          : `${msgs.length} message(s)`,
      };
      try {
        const existingRaw = localStorage.getItem('nerve_integration_shark_drafts_v1');
        const existing: IntegrationSharkDraft[] = existingRaw ? JSON.parse(existingRaw) : [];
        const merged = [draft, ...(Array.isArray(existing) ? existing : [])].slice(0, 20);
        localStorage.setItem('nerve_integration_shark_drafts_v1', JSON.stringify(merged));
        localStorage.setItem('nerve_integration_shark_archived_v1', '1');
      } catch {
        // Ignore storage error on unload
      }
    };

    window.addEventListener('pagehide', archiveIntegrationSharkOnClose);
    window.addEventListener('beforeunload', archiveIntegrationSharkOnClose);
    return () => {
      window.removeEventListener('pagehide', archiveIntegrationSharkOnClose);
      window.removeEventListener('beforeunload', archiveIntegrationSharkOnClose);
    };
  }, []);

  // Third-Party Engine Callout Gateway State
  const [selectedEngineModule, setSelectedEngineModule] = useState<string>('nerve_shark');
  const [engineCalloutOutput, setEngineCalloutOutput] = useState<string>('');
  const [isCallingEngine, setIsCallingEngine] = useState<boolean>(false);
  const [copiedEngineFetch, setCopiedEngineFetch] = useState<boolean>(false);

  // Synced Integration Profile & Live Runtime Health State
  const [profileHealth, setProfileHealth] = useState<{
    engineVersion: string;
    contactEmail: string;
    runtime: string;
    geminiModel: string;
    geminiKeyConfigured: boolean;
    geminiKeyPrefix: string;
    geminiLiveProbe?: {
      active: boolean;
      model: string;
      latencyMs: number;
      status?: string;
      error?: string;
    };
  }>({
    engineVersion: '2.0.0',
    contactEmail: NERVE_PROFILE_EMAIL,
    runtime: 'node-express',
    geminiModel: 'gemini-4-hydrogen',
    geminiKeyConfigured: false,
    geminiKeyPrefix: 'checking',
  });
  const [isProbingGemini, setIsProbingGemini] = useState<boolean>(false);

  const fetchRuntimeProfileHealth = async (runLiveGeminiProbe = false) => {
    if (runLiveGeminiProbe) setIsProbingGemini(true);
    try {
      const url = runLiveGeminiProbe ? '/api/v1/health?probe=gemini' : '/api/v1/health';
      const res = await fetch(url, {
        headers: {
          'X-Integrator-Email': integrationVerifiedEmail || NERVE_PROFILE_EMAIL,
        },
      });
      if (res.ok) {
        const data = await res.json();
        setProfileHealth({
          engineVersion: data.engineVersion || '2.0.0',
          contactEmail: data.contactEmail || NERVE_PROFILE_EMAIL,
          runtime: data.runtime || 'node-express',
          geminiModel: data.geminiModel || 'gemini-4-hydrogen',
          geminiKeyConfigured: Boolean(data.geminiKeyConfigured),
          geminiKeyPrefix: data.geminiKeyPrefix || 'missing',
          geminiLiveProbe: data.geminiLiveProbe,
        });
      }
    } catch {
      // Keep last known profile defaults if offline
    } finally {
      if (runLiveGeminiProbe) setIsProbingGemini(false);
    }
  };

  const handleCancelIntegrationShark = () => {
    integrationSharkReqIdRef.current += 1;
    if (integrationSharkAbortRef.current) {
      integrationSharkAbortRef.current.abort();
      integrationSharkAbortRef.current = null;
    }
    setIsIntegrationSharkThinking(false);
  };

  const archiveAndClearIntegrationShark = () => {
    handleCancelIntegrationShark();
    const msgs = [...integrationSharkMsgsRef.current];
    const unsent = integrationSharkInputRef.current.trim();
    if (msgs.length > 0 || unsent) {
      const lastMsg = msgs[msgs.length - 1];
      const draft: IntegrationSharkDraft = {
        id: `int-draft-${Date.now()}`,
        savedAt: new Date().toLocaleTimeString(),
        unsentText: unsent,
        messages: msgs,
        preview: unsent
          ? `Draft: ${unsent}`
          : lastMsg?.text
          ? lastMsg.text.slice(0, 140)
          : `${msgs.length} message(s)`,
      };
      setIntegrationSharkDrafts((prev) => {
        const nextDrafts = [draft, ...prev].slice(0, 20);
        try {
          localStorage.setItem('nerve_integration_shark_drafts_v1', JSON.stringify(nextDrafts));
        } catch {
          // Ignore storage error
        }
        return nextDrafts;
      });
    }
    integrationSharkMsgsRef.current = [];
    integrationSharkInputRef.current = '';
    setIntegrationSharkMessages([]);
    setIntegrationSharkInput('');
    setEditingIntegrationMsgId(null);
    setEditingIntegrationMsgText('');
    setShowIntegrationDraftsMenu(false);
  };

  const handleSendIntegrationShark = async (
    e?: React.FormEvent,
    explicitPrompt?: string
  ) => {
    if (e) e.preventDefault();
    const promptText = (explicitPrompt ?? integrationSharkInput).trim();
    if (!promptText) return;

    if (explicitPrompt === undefined) {
      integrationSharkInputRef.current = '';
      setIntegrationSharkInput('');
    }

    if (['/exit', '/clear', '/close'].includes(promptText.toLowerCase())) {
      archiveAndClearIntegrationShark();
      return;
    }

    const userMsg: IntegrationSharkMessage = {
      id: `ishark-u-${Date.now()}`,
      role: 'user',
      text: promptText,
      timestamp: new Date().toLocaleTimeString(),
    };

    const nextHistory = [...integrationSharkMsgsRef.current, userMsg]
      .slice(-10)
      .map((m) => ({ role: m.role, text: m.text }));

    integrationSharkMsgsRef.current = [...integrationSharkMsgsRef.current, userMsg];
    setIntegrationSharkMessages((prev) => [...prev, userMsg]);

    integrationSharkReqIdRef.current += 1;
    const reqId = integrationSharkReqIdRef.current;
    if (integrationSharkAbortRef.current) {
      integrationSharkAbortRef.current.abort();
    }
    const controller = new AbortController();
    integrationSharkAbortRef.current = controller;
    setIsIntegrationSharkThinking(true);

    try {
      let data: any = null;
      try {
        const res = await fetch('/api/v1/copilot/collaborate', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${activeKey}`,
            'X-Integrator-Email': integrationVerifiedEmail || NERVE_PROFILE_EMAIL,
          },
          body: JSON.stringify({
            prompt: promptText,
            mode: 'auto',
            surface: 'integration',
            history: nextHistory,
            repo: Object.keys(repositories)[0] || 'owner/repository',
            branch: 'main',
            filePath: 'integration/api-config.ts',
          }),
        });
        if (res.ok) {
          const parsed = await res.json().catch(() => null);
          if (parsed && typeof parsed.summary === 'string' && parsed.summary.trim()) {
            data = parsed;
          }
        }
      } catch (err: any) {
        if (controller.signal.aborted || err?.name === 'AbortError' || reqId !== integrationSharkReqIdRef.current) {
          return;
        }
      }

      if (controller.signal.aborted || reqId !== integrationSharkReqIdRef.current) {
        return;
      }

      const replyText =
        data?.summary ||
        `Here is how Nerve Integration works (v${profileHealth.engineVersion}, ${NERVE_PROFILE_EMAIL}):\n\n• API Keys tab: Switch between Live (nrve_live_) and Test (nrve_test_) keys, copy once before sealing, or roll a fresh secret.\n• SSH Keys tab: Generate ed25519/RSA deploy keys or connect GitHub account SSH keys via /user/keys.\n• API & SDKs tab: Call any Nerve engine module via POST /api/v1/engine/call with Authorization: Bearer <key>, or test live HTTP/PowerShell/Python probes, TLS checks, security audits, and multi-scope /bug incidents.\n• Overview tab: Click Verify Live Gemini to confirm your server-side Gemini API key and Node Express runtime.`;

      const cleanedPatch =
        data?.mode === 'code' && typeof data?.suggestedPatch === 'string'
          ? data.suggestedPatch.trim()
          : '';

      const followUps = Array.isArray(data?.suggestedFollowUps)
        ? data.suggestedFollowUps
            .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 3)
        : [
            'How do I connect my app with a Live API key?',
            'How do I run a live security audit or HTTP probe via API?',
            'Show me a multi-scope /bug incident payload',
          ];

      const assistantMsg: IntegrationSharkMessage = {
        id: `ishark-a-${Date.now()}`,
        role: 'assistant',
        text: replyText,
        timestamp: new Date().toLocaleTimeString(),
        suggestedPatch: cleanedPatch || undefined,
        suggestedFollowUps: followUps,
      };

      setIntegrationSharkMessages((prev) => [...prev, assistantMsg]);
    } finally {
      if (reqId === integrationSharkReqIdRef.current) {
        integrationSharkAbortRef.current = null;
        setIsIntegrationSharkThinking(false);
      }
    }
  };

  useEffect(() => {
    const sealed = isKeySealed(activeKey);
    setActiveKeySealed(sealed);
  }, [activeKey]);

  const dispatchAccessCodeWithToken = async (
    targetEmail: string,
    token: string
  ): Promise<{ ok: boolean; requiresReauth?: boolean; message?: string }> => {
    const res = await fetch('/api/v1/integration/request-access', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        email: targetEmail,
        providerType: integrationProviderType,
        gmailAccessToken: token,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return {
        ok: false,
        requiresReauth: Boolean(data.requiresReauth || res.status === 401),
        message: data.message || 'Unable to send verification code to email.',
      };
    }
    return {
      ok: true,
      message:
        data.message ||
        `A 6-digit verification code has been sent to ${targetEmail}. Check your Gmail inbox and enter the code below.`,
    };
  };

  const handleRequestIntegrationAccess = (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    setGateDispatchMessage('');
    const cleanEmail = gateEmailInput.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setGateError('Please enter a valid user or third-party email address.');
      return;
    }
    setShowGmailSendConfirmModal(true);
  };

  const handleConfirmSendGmailCode = async () => {
    let cleanEmail = gateEmailInput.trim().toLowerCase();
    setShowGmailSendConfirmModal(false);
    setGateError('');
    setIsVerifyingGate(true);
    try {
      let token = getCachedGmailAccessToken() || pendingGmailToken || '';
      if (!token) {
        const authResult = await signInWithGoogleForGmail();
        token = authResult.accessToken;
        setPendingGmailToken(token);
        if (!cleanEmail && authResult.userEmail) {
          cleanEmail = authResult.userEmail.toLowerCase();
          setGateEmailInput(cleanEmail);
        }
      }

      if (!cleanEmail || !cleanEmail.includes('@')) {
        setGateError('Please enter a valid recipient email address.');
        return;
      }

      let attempt = await dispatchAccessCodeWithToken(cleanEmail, token);
      if (!attempt.ok && attempt.requiresReauth) {
        setCachedGmailAccessToken(null);
        setPendingGmailToken(null);
        const reauthResult = await signInWithGoogleForGmail();
        token = reauthResult.accessToken;
        setPendingGmailToken(token);
        attempt = await dispatchAccessCodeWithToken(cleanEmail, token);
      }

      if (!attempt.ok) {
        setGateError(
          attempt.message ||
            'Unable to send verification code via Gmail. Please sign in with Google and allow Gmail send permission.'
        );
        return;
      }

      setGateCodeInput('');
      setGateDispatchMessage(
        attempt.message ||
          `A 6-digit verification code has been sent to ${cleanEmail}. Check your Gmail inbox and enter the code below.`
      );
      setGateStep('code');
    } catch (err: any) {
      setGateError(
        formatAuthErrorMessage(
          err,
          'Google Sign-In authorization is required to send the verification code to your email.'
        )
      );
    } finally {
      setIsVerifyingGate(false);
    }
  };

  // Direct Google OAuth confirmation (instant 1-click unlock, standard email/profile scope)
  const handleGoogleOAuthConfirm = async () => {
    setGateError('');
    setIsVerifyingGate(true);
    try {
      const result = await signInWithPopup(auth, googleStandardProvider);
      const oauthAccessToken = GoogleAuthProvider.credentialFromResult(result)?.accessToken || '';
      const confirmedEmail = result.user?.email || NERVE_PROFILE_EMAIL;
      try {
        await fetch('/api/v1/integration/request-access', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: confirmedEmail,
            providerType: 'user',
            instantConfirm: true,
            oauthProvider: 'google',
            oauthAccessToken,
          }),
        });
      } catch {
        // Backend ping non-fatal on Vercel
      }
      setAndPersistVerifiedEmail(confirmedEmail);
      if (result.user) {
        onUserAuthenticated?.(result.user, null);
      }
    } catch (err: any) {
      console.error('Google confirmation error:', err);
      setGateError(formatAuthErrorMessage(err, 'Unable to sign in with Google account.'));
    } finally {
      setIsVerifyingGate(false);
    }
  };

  const handleConnectGoogleForGmailCode = async () => {
    setGateError('');
    setIsVerifyingGate(true);
    try {
      const { userEmail, accessToken, user } = await signInWithGoogleForGmail();
      setPendingGmailToken(accessToken);
      if (user) {
        onUserAuthenticated?.(user, null);
      }
      const targetEmail = gateEmailInput.trim().toLowerCase() || userEmail.toLowerCase();
      if (targetEmail) {
        setGateEmailInput(targetEmail);
        setShowGmailSendConfirmModal(true);
      } else {
        setGateError('Signed in with Google. Enter your target email above and click Send Verification Code.');
      }
    } catch (err: any) {
      setGateError(formatAuthErrorMessage(err, 'Google Sign-In could not complete.'));
    } finally {
      setIsVerifyingGate(false);
    }
  };

  const handleThirdPartyOAuthConfirm = async () => {
    setGateError('');
    setIsVerifyingGate(true);
    try {
      const result = await signInWithPopup(auth, githubProvider);
      const oauthAccessToken = GithubAuthProvider.credentialFromResult(result)?.accessToken || '';
      const confirmedEmail = result.user?.email || NERVE_PROFILE_EMAIL;
      try {
        await fetch('/api/v1/integration/request-access', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: confirmedEmail,
            providerType: 'third-party',
            instantConfirm: true,
            oauthProvider: 'github',
            oauthAccessToken,
          }),
        });
      } catch {
        // Backend ping non-fatal on Vercel
      }
      setAndPersistVerifiedEmail(confirmedEmail);
      if (result.user) {
        onUserAuthenticated?.(result.user, null);
      }
    } catch (err: any) {
      console.error('GitHub confirmation error:', err);
      setGateError(formatAuthErrorMessage(err, 'Unable to confirm via GitHub email.'));
    } finally {
      setIsVerifyingGate(false);
    }
  };

  const handleVerifyIntegrationAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError('');
    const cleanEmail = gateEmailInput.trim().toLowerCase();
    setIsVerifyingGate(true);
    try {
      const res = await fetch('/api/v1/integration/verify-access', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          code: gateCodeInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setGateError(data.message || 'Invalid verification code.');
        return;
      }
      setAndPersistVerifiedEmail(cleanEmail);
      const emailUserSession = {
        uid: `email_user_${Date.now()}`,
        email: cleanEmail,
        displayName: '',
      };
      onUserAuthenticated?.(null, emailUserSession);
    } catch (err: any) {
      setGateError(err?.message || 'Verification failed.');
    } finally {
      setIsVerifyingGate(false);
    }
  };

  const handleExplicitSignOut = async () => {
    setAndPersistVerifiedEmail('');
    setIsUnlockPromptConfirmed(true);
    setGateStep('email');
    setGateCodeInput('');
    setGateError('');
    setGateDispatchMessage('');
    if (onSignOut) {
      await onSignOut();
    }
  };

  const getEngineCalloutPayload = (engineId: string): Record<string, unknown> => {
    const targetRepo = Object.keys(repositories)[0] || 'vitejs/vite';
    const callerEmail = integrationVerifiedEmail || NERVE_PROFILE_EMAIL;
    switch (engineId) {
      case 'codespaces':
        return {
          repo: targetRepo,
          branch: 'main',
          command: 'security audit https://api.example.com/health',
          targetUrl: 'https://api.example.com/health',
        };
      case 'incidents':
        return {
          issueType: 'security_audit',
          targetRepo: 'api.example.com',
          targetUrl: 'https://api.example.com/health',
          ticketId: 'INC-709',
        };
      case 'nerve_shark':
      case 'triage':
        return {
          repo: targetRepo,
          branch: 'main',
          filePath: 'package.json',
          prompt: 'Analyze live headers, TLS posture, and repository dependencies',
        };
      case 'profile_sync':
        return {
          platform: 'github',
          username: 'torvalds',
          signedInEmail: callerEmail,
        };
      case 'incident_workflow_control':
        return {
          ticketId: 'INC-709',
          action: 'stop_discard',
          status: 'Investigating',
        };
      case 'navigation_menu':
        return {
          isAuthenticated: Boolean(currentUser || _emailSession || integrationVerifiedEmail),
        };
      case 'p2p_channel_control':
        return {
          action: 'close',
          command: '/exit',
          channelId: 'nerve-shark',
          isSharkThinking: true,
        };
      case 'p2p_message_search':
        return {
          channelId: 'developer-b',
          query: 'health',
          repo: targetRepo,
          filePath: 'package.json',
          lineNumber: 1,
        };
      case 'p2p_message_lifecycle':
        return {
          action: 'edit',
          scope: 'both',
          messageId: 'msg_01',
        };
      case 'users_by_email':
        return {
          email: callerEmail,
        };
      case 'terminal_log_export':
        return {
          instanceName: 'terminal',
          subTab: 'build',
        };
      case 'pull_request_diff':
        return {
          ticketId: 'INC-709',
          repo: targetRepo,
          branch: 'main',
          filePath: 'package.json',
        };
      case 'syntax':
        return {
          text: `${targetRepo}#main/package.json:L1`,
          repo: targetRepo,
          branch: 'main',
          filePath: 'package.json',
          lineNumber: 1,
        };
      case 'p2p_datachannel':
      case 'p2p_e2ee':
        return {
          roomId: 'global-dev-room',
        };
      case 'third_party_ssh':
        return {
          provider: 'gitlab',
          host: 'gitlab.com',
          keyType: 'ed25519',
        };
      case 'peer_lifecycle':
        return {
          operation: 'track',
          peerHandle: '@developer-b',
        };
      case 'trust':
        return {
          proofOfWorkCommits: 128,
        };
      case 'sovereignty':
        return {
          developerHandle: 'developer-a',
          globalFocusMode: true,
        };
      case 'offline_flush':
        return {
          queue: [{ id: 'off_01', type: 'bug_dispatch' }],
        };
      case 'health_probe':
        return {
          probe: 'gemini',
          contactEmail: callerEmail,
        };
      case 'output_analyzer':
        return {
          command: 'curl -i https://api.example.com/health',
          exitCode: 0,
        };
      case 'display_board':
        return {
          mode: 'split',
          rotateSwap: false,
          accordionCollapse: true,
          silentInletChambers: true,
          fullDisplayToggle: true,
          restorePreSplitOnCollapse: true,
        };
      case 'integration_sync':
        return {
          syncTerminal: true,
          environment: keyEnvironment,
        };
      default:
        return {
          repo: targetRepo,
          signedInEmail: callerEmail,
        };
    }
  };

  const handleCallThirdPartyEngine = async () => {
    setIsCallingEngine(true);
    try {
      const payloadForEngine = getEngineCalloutPayload(selectedEngineModule);

      const res = await fetch('/api/v1/engine/call', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
          'X-Integrator-Email': integrationVerifiedEmail || NERVE_PROFILE_EMAIL,
        },
        body: JSON.stringify({
          engine: selectedEngineModule,
          action: 'execute',
          callerEmail: integrationVerifiedEmail || NERVE_PROFILE_EMAIL,
          payload: payloadForEngine,
        }),
      });
      const data = await res.json();
      setEngineCalloutOutput(JSON.stringify(data, null, 2));
    } catch (err: any) {
      setEngineCalloutOutput(
        JSON.stringify({ error: 'Engine callout failed', details: err?.message }, null, 2)
      );
    } finally {
      setIsCallingEngine(false);
    }
  };

  const [ciFeed, setCiFeed] = useState<CiBuildHealthItem[]>([]);
  const [isRefreshingCi, setIsRefreshingCi] = useState<boolean>(false);
  const [ciStatusFilter, setCiStatusFilter] = useState<
    'All' | 'Passing' | 'Failing' | 'Running' | 'Pending'
  >('All');
  const [hoveredStatusRepo, setHoveredStatusRepo] = useState<string | null>(null);

  const [selectedChartRepo, setSelectedChartRepo] = useState<string>('all');
  const [metrics30d, setMetrics30d] = useState<CiMetricDayPoint[]>([]);
  const [hoveredPoint, setHoveredPoint] = useState<CiMetricDayPoint | null>(null);
  const chartSvgRef = useRef<SVGSVGElement | null>(null);

  const [selectedEndpointId, setSelectedEndpointId] = useState<string>(LIVE_ENDPOINTS[0].id);
  const [requestJson, setRequestJson] = useState<string>(
    JSON.stringify(LIVE_ENDPOINTS[0].defaultBody, null, 2)
  );
  const [responseJson, setResponseJson] = useState<string>('');
  const [endpointVerdict, setEndpointVerdict] = useState<{ status: 'success' | 'failure'; label: string } | null>(null);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);

  // SSH Key Configuration state & Modal for local Git surfaces -> GitHub authentication
  const [sshKeys, setSshKeys] = useState<SshKeyConfigItem[]>(() => {
    try {
      const saved = localStorage.getItem('nerve_saved_ssh_keys_v1');
      return saved ? (JSON.parse(saved) as SshKeyConfigItem[]) : [];
    } catch {
      return [];
    }
  });
  const defaultRepoKey = Object.keys(repositories)[0] || 'owner/private-repo';
  const userGithubHandle =
    (currentUser as any)?._tokenResponse?.screenName ||
    (currentUser as any)?.reloadUserInfo?.screenName ||
    '';

  const [showSshKeyModal, setShowSshKeyModal] = useState<boolean>(false);
  const [sshTitle, setSshTitle] = useState<string>(() =>
    userGithubHandle ? `@${userGithubHandle} Workstation (ed25519)` : 'Local Git Surface'
  );
  const [sshTargetRepo, setSshTargetRepo] = useState<string>(() => defaultRepoKey);
  const [sshKeyType, setSshKeyType] = useState<'ed25519' | 'rsa'>('ed25519');
  const [sshPublicKeyInput, setSshPublicKeyInput] = useState<string>('');
  const [isGeneratingSsh, setIsGeneratingSsh] = useState<boolean>(false);
  const [sshError, setSshError] = useState<string>('');
  const [copiedSshId, setCopiedSshId] = useState<string | null>(null);

  // GitHub API Account SSH Keys Management State
  const [gitHubSshKeys, setGitHubSshKeys] = useState<GitHubSshKeyItem[]>([]);
  const [isLoadingGitHubKeys, setIsLoadingGitHubKeys] = useState<boolean>(false);
  const [gitHubKeyError, setGitHubKeyError] = useState<string>('');
  const [gitHubKeySuccess, setGitHubKeySuccess] = useState<string>('');
  const [showAddGitHubKeyForm, setShowAddGitHubKeyForm] = useState<boolean>(false);
  const [newGitHubKeyTitle, setNewGitHubKeyTitle] = useState<string>(() =>
    userGithubHandle ? `@${userGithubHandle} GitHub Workstation` : 'Personal Workstation (ed25519)'
  );
  const [newGitHubKeyBody, setNewGitHubKeyBody] = useState<string>('');
  const [newGitHubKeyType, setNewGitHubKeyType] = useState<'authentication' | 'signing'>('authentication');
  const [isSubmittingGitHubKey, setIsSubmittingGitHubKey] = useState<boolean>(false);
  const [gitHubUsernameFilter, setGitHubUsernameFilter] = useState<string>(() => userGithubHandle);
  const [copiedGitHubKeyId, setCopiedGitHubKeyId] = useState<number | null>(null);

  // Auto-dismiss SSH & GitHub key warnings/notices after 6 seconds
  useEffect(() => {
    if (!sshError) return;
    const timer = setTimeout(() => setSshError(''), 6000);
    return () => clearTimeout(timer);
  }, [sshError]);

  useEffect(() => {
    if (!gitHubKeyError) return;
    const timer = setTimeout(() => setGitHubKeyError(''), 6000);
    return () => clearTimeout(timer);
  }, [gitHubKeyError]);

  useEffect(() => {
    if (!gitHubKeySuccess) return;
    const timer = setTimeout(() => setGitHubKeySuccess(''), 6000);
    return () => clearTimeout(timer);
  }, [gitHubKeySuccess]);

  useEffect(() => {
    try {
      localStorage.setItem('nerve_saved_ssh_keys_v1', JSON.stringify(sshKeys));
    } catch {
      // Ignore storage error
    }
  }, [sshKeys]);

  useEffect(() => {
    if (userGithubHandle && !gitHubUsernameFilter) {
      setGitHubUsernameFilter(userGithubHandle);
      fetchGitHubSshKeys(userGithubHandle);
    }
  }, [userGithubHandle]);

  const activeSdk =
    ENGINE_SDK_SPECS.find((s) => s.id === selectedSdkId) || ENGINE_SDK_SPECS[0];
  const activeEndpoint =
    LIVE_ENDPOINTS.find((e) => e.id === selectedEndpointId) || LIVE_ENDPOINTS[0];

  const fetchSshKeys = async () => {
    try {
      const res = await fetch('/api/v1/ssh/keys', {
        headers: { Authorization: `Bearer ${activeKey}` },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.keys) && data.keys.length > 0) {
          setSshKeys((prev) => {
            const existingIds = new Set(prev.map((k) => k.id));
            const merged = [...prev];
            for (const serverKey of data.keys) {
              if (!existingIds.has(serverKey.id)) {
                merged.push(serverKey);
              }
            }
            return merged;
          });
        }
      }
    } catch {
      // Ignore network error during initial load
    }
  };

  const handleGenerateSshKey = async (populateModalOnly = false) => {
    setSshError('');
    setIsGeneratingSsh(true);
    const cleanTitle =
      sshTitle.trim() || (userGithubHandle ? `@${userGithubHandle} Workstation` : 'Local Git Surface');
    const cleanRepo = sshTargetRepo.trim() || defaultRepoKey;
    try {
      const res = await fetch('/api/v1/ssh/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          title: cleanTitle,
          targetRepo: cleanRepo,
          keyType: sshKeyType,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.publicKey) {
        throw new Error(data.message || `SSH generation failed (HTTP ${res.status}).`);
      }
      if (populateModalOnly) {
        setSshPublicKeyInput(data.publicKey || '');
      } else {
        setSshKeys((prev) => [data, ...prev]);
        setShowSshKeyModal(false);
      }
    } catch (err: any) {
      setSshError(err?.message || 'Unable to generate SSH key from live server.');
    } finally {
      setIsGeneratingSsh(false);
    }
  };

  const handleRegisterCustomSshKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setSshError('');
    const cleanPub = sshPublicKeyInput.trim();
    if (!cleanPub) {
      setSshError('Paste an ssh-ed25519 or ssh-rsa public key or click Generate Public Key.');
      return;
    }
    const cleanTitle =
      sshTitle.trim() || (userGithubHandle ? `@${userGithubHandle} Workstation` : 'Local Git Surface');
    const cleanRepo = sshTargetRepo.trim() || defaultRepoKey;
    setIsGeneratingSsh(true);
    try {
      const res = await fetch('/api/v1/ssh/keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          title: cleanTitle,
          targetRepo: cleanRepo,
          publicKey: cleanPub,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.id) {
        throw new Error(data.message || `Failed to register SSH key (HTTP ${res.status}).`);
      }
      setSshKeys((prev) => [data, ...prev]);
      setSshPublicKeyInput('');
      setShowSshKeyModal(false);
    } catch (err: any) {
      setSshError(err?.message || 'Unable to register SSH key on live server.');
    } finally {
      setIsGeneratingSsh(false);
    }
  };

  const handleDeleteSshKey = async (id: string) => {
    try {
      await fetch(`/api/v1/ssh/keys/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${activeKey}` },
      });
    } finally {
      setSshKeys((prev) => prev.filter((k) => k.id !== id));
    }
  };

  const handleCopySshItem = (text: string, token: string) => {
    void copyTextToClipboard(text);
    setCopiedSshId(token);
    setTimeout(() => setCopiedSshId(null), 2000);
  };

  const fetchGitHubSshKeys = async (usernameParam?: string) => {
    setIsLoadingGitHubKeys(true);
    setGitHubKeyError('');
    try {
      const queryUser = usernameParam !== undefined ? usernameParam : gitHubUsernameFilter;
      const url = queryUser.trim()
        ? `/api/v1/github/ssh-keys?username=${encodeURIComponent(queryUser.trim())}`
        : '/api/v1/github/ssh-keys';
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${activeKey}`,
        },
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.keys)) {
          setGitHubSshKeys(data.keys);
          return;
        }
      }

      // Direct public GitHub keys lookup when username is specified and backend proxy wasn't ok
      if (queryUser.trim()) {
        const ghRes = await fetch(
          `https://api.github.com/users/${encodeURIComponent(queryUser.trim())}/keys`
        );
        if (ghRes.ok) {
          const rawKeys = await ghRes.json();
          if (Array.isArray(rawKeys)) {
            const mapped: GitHubSshKeyItem[] = rawKeys.map((item: any, idx: number) => ({
              id: Number(item.id || idx + 1),
              title: `@${queryUser.trim()} Public SSH Key #${idx + 1}`,
              key: String(item.key || ''),
              verified: true,
              read_only: false,
              created_at: new Date().toISOString(),
              url: `https://github.com/${encodeURIComponent(queryUser.trim())}.keys`,
            }));
            setGitHubSshKeys(mapped);
            return;
          }
        }
      }

      const errData = await res.json().catch(() => ({}));
      setGitHubKeyError(errData.message || `Failed to fetch GitHub SSH keys (HTTP ${res.status}).`);
    } catch (err: any) {
      setGitHubKeyError(err?.message || 'Unable to reach GitHub SSH keys endpoint.');
    } finally {
      setIsLoadingGitHubKeys(false);
    }
  };

  const handleAddGitHubSshKey = async (e: React.FormEvent) => {
    e.preventDefault();
    setGitHubKeyError('');
    setGitHubKeySuccess('');
    const cleanKey = newGitHubKeyBody.trim();
    if (!cleanKey) {
      setGitHubKeyError('Please provide a valid OpenSSH public key (starts with ssh-ed25519 or ssh-rsa).');
      return;
    }
    setIsSubmittingGitHubKey(true);
    try {
      const res = await fetch('/api/v1/github/ssh-keys', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          title: newGitHubKeyTitle.trim() || 'GitHub SSH Key',
          key: cleanKey,
          read_only: newGitHubKeyType === 'signing',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.key) {
        setGitHubKeyError(data.message || 'Failed to add SSH key to GitHub.');
        return;
      }
      setGitHubSshKeys((prev) => [data.key, ...prev]);
      setGitHubKeySuccess(`Successfully added SSH key "${newGitHubKeyTitle}"!`);
      setNewGitHubKeyTitle('');
      setNewGitHubKeyBody('');
      setShowAddGitHubKeyForm(false);
      setTimeout(() => setGitHubKeySuccess(''), 4000);
    } catch (err: any) {
      setGitHubKeyError(err?.message || 'Error communicating with GitHub API endpoint.');
    } finally {
      setIsSubmittingGitHubKey(false);
    }
  };

  const handleDeleteGitHubSshKey = async (id: number) => {
    setGitHubKeyError('');
    try {
      const res = await fetch(`/api/v1/github/ssh-keys/${id}`, {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${activeKey}`,
        },
      });
      if (res.ok) {
        setGitHubSshKeys((prev) => prev.filter((k) => k.id !== id));
        setGitHubKeySuccess('SSH key revoked from GitHub account.');
        setTimeout(() => setGitHubKeySuccess(''), 3000);
      }
    } catch (err: any) {
      setGitHubKeyError(err?.message || 'Failed to revoke key from GitHub.');
    }
  };

  const handleGenerateRealEd25519ForGitHub = async () => {
    setGitHubKeyError('');
    setIsSubmittingGitHubKey(true);
    try {
      const title = newGitHubKeyTitle.trim() || 'Workstation (ed25519)';
      const res = await fetch('/api/v1/ssh/generate', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({
          title,
          targetRepo: 'github.com',
          keyType: 'ed25519',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.publicKey) {
        throw new Error(data.message || `Failed to generate Ed25519 key (HTTP ${res.status}).`);
      }
      if (!newGitHubKeyTitle.trim()) {
        setNewGitHubKeyTitle(title);
      }
      setNewGitHubKeyBody(data.publicKey);
    } catch (err: any) {
      setGitHubKeyError(err?.message || 'Unable to generate Ed25519 key from server.');
    } finally {
      setIsSubmittingGitHubKey(false);
    }
  };

  const handleCopyGitHubKey = (keyText: string, id: number) => {
    void copyTextToClipboard(keyText);
    setCopiedGitHubKeyId(id);
    setTimeout(() => setCopiedGitHubKeyId(null), 2000);
  };

  const fetchCiStatusFeed = async () => {
    setIsRefreshingCi(true);
    try {
      const [statusRes, metricsRes] = await Promise.all([
        fetch('/api/v1/ci/status', {
          headers: { Authorization: `Bearer ${activeKey}` },
        }),
        fetch(`/api/v1/ci/metrics-30d?repo=${encodeURIComponent(selectedChartRepo)}`, {
          headers: { Authorization: `Bearer ${activeKey}` },
        }),
      ]);

      let statusData: any = {};
      let metricsData: any = {};
      if (statusRes.ok) {
        statusData = await statusRes.json().catch(() => ({}));
      }
      if (metricsRes.ok) {
        metricsData = await metricsRes.json().catch(() => ({}));
      }

      if (Array.isArray(statusData.repositories)) {
        setCiFeed(statusData.repositories);
      } else {
        setCiFeed([]);
      }

      if (Array.isArray(metricsData.series)) {
        setMetrics30d(metricsData.series);
      } else {
        setMetrics30d([]);
      }
    } catch {
      setCiFeed([]);
      setMetrics30d([]);
    } finally {
      setIsRefreshingCi(false);
    }
  };

  useEffect(() => {
    fetchCiStatusFeed();
    fetchSshKeys();
    fetchGitHubSshKeys();
    fetchRuntimeProfileHealth(false);
    const interval = setInterval(fetchCiStatusFeed, 8000);
    return () => clearInterval(interval);
  }, [activeKey, repositories, selectedChartRepo]);

  // Render D3.js 30-Day Deployment Success Rate (%) & Build Duration (s) Chart
  useEffect(() => {
    const svgEl = chartSvgRef.current;
    if (!svgEl || metrics30d.length === 0) return;

    const width = 860;
    const height = 220;
    const margin = { top: 18, right: 50, bottom: 30, left: 44 };
    const innerWidth = width - margin.left - margin.right;
    const innerHeight = height - margin.top - margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const gridStroke = isDark ? '#262626' : '#e5e5e5';
    const axisText = isDark ? '#ffffff' : '#000000';
    const successStroke = '#10b981';
    const durationStroke = '#3b82f6';

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left},${margin.top})`);

    const x = d3
      .scaleLinear()
      .domain([1, metrics30d.length])
      .range([0, innerWidth]);

    const ySuccess = d3
      .scaleLinear()
      .domain([70, 100])
      .range([innerHeight, 0]);

    const maxDuration = Math.max(140, d3.max(metrics30d, (d) => d.avgDurationSec) || 140);
    const yDuration = d3
      .scaleLinear()
      .domain([20, maxDuration + 10])
      .range([innerHeight, 0]);

    const yTicks = [75, 85, 95, 100];
    g.selectAll('line.grid-line')
      .data(yTicks)
      .enter()
      .append('line')
      .attr('class', 'grid-line')
      .attr('x1', 0)
      .attr('x2', innerWidth)
      .attr('y1', (d) => ySuccess(d))
      .attr('y2', (d) => ySuccess(d))
      .attr('stroke', gridStroke)
      .attr('stroke-dasharray', '3,3');

    g.selectAll('text.y-left-label')
      .data(yTicks)
      .enter()
      .append('text')
      .attr('class', 'y-left-label')
      .attr('x', -8)
      .attr('y', (d) => ySuccess(d) + 4)
      .attr('text-anchor', 'end')
      .attr('fill', successStroke)
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-size', '10px')
      .text((d) => `${d}%`);

    const durationTicks = [40, 80, 120];
    g.selectAll('text.y-right-label')
      .data(durationTicks)
      .enter()
      .append('text')
      .attr('class', 'y-right-label')
      .attr('x', innerWidth + 8)
      .attr('y', (d) => yDuration(d) + 4)
      .attr('text-anchor', 'start')
      .attr('fill', durationStroke)
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-size', '10px')
      .text((d) => `${d}s`);

    const xTickPoints = metrics30d.filter(
      (_d, idx) => idx === 0 || (idx + 1) % 5 === 0 || idx === metrics30d.length - 1
    );
    g.selectAll('text.x-label')
      .data(xTickPoints)
      .enter()
      .append('text')
      .attr('class', 'x-label')
      .attr('x', (d) => x(d.dayIndex))
      .attr('y', innerHeight + 20)
      .attr('text-anchor', 'middle')
      .attr('fill', axisText)
      .attr('font-family', 'JetBrains Mono, monospace')
      .attr('font-size', '10px')
      .text((d) => d.dateLabel);

    const areaSuccess = d3
      .area<CiMetricDayPoint>()
      .x((d) => x(d.dayIndex))
      .y0(innerHeight)
      .y1((d) => ySuccess(d.successRate))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(metrics30d)
      .attr('fill', isDark ? 'rgba(16, 185, 129, 0.12)' : 'rgba(16, 185, 129, 0.10)')
      .attr('d', areaSuccess);

    const lineSuccess = d3
      .line<CiMetricDayPoint>()
      .x((d) => x(d.dayIndex))
      .y((d) => ySuccess(d.successRate))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(metrics30d)
      .attr('fill', 'none')
      .attr('stroke', successStroke)
      .attr('stroke-width', 2.5)
      .attr('d', lineSuccess);

    const lineDuration = d3
      .line<CiMetricDayPoint>()
      .x((d) => x(d.dayIndex))
      .y((d) => yDuration(d.avgDurationSec))
      .curve(d3.curveMonotoneX);

    g.append('path')
      .datum(metrics30d)
      .attr('fill', 'none')
      .attr('stroke', durationStroke)
      .attr('stroke-width', 2)
      .attr('stroke-dasharray', '4,3')
      .attr('d', lineDuration);

    g.selectAll('circle.success-dot')
      .data(metrics30d)
      .enter()
      .append('circle')
      .attr('class', 'success-dot')
      .attr('cx', (d) => x(d.dayIndex))
      .attr('cy', (d) => ySuccess(d.successRate))
      .attr('r', 3.5)
      .attr('fill', successStroke)
      .style('cursor', 'pointer')
      .on('mouseenter', (_event, d) => setHoveredPoint(d))
      .on('click', (_event, d) => setHoveredPoint(d));

    g.selectAll('circle.duration-dot')
      .data(metrics30d)
      .enter()
      .append('circle')
      .attr('class', 'duration-dot')
      .attr('cx', (d) => x(d.dayIndex))
      .attr('cy', (d) => yDuration(d.avgDurationSec))
      .attr('r', 3)
      .attr('fill', durationStroke)
      .style('cursor', 'pointer')
      .on('mouseenter', (_event, d) => setHoveredPoint(d))
      .on('click', (_event, d) => setHoveredPoint(d));
  }, [metrics30d, isDark, activeIntegrationTab]);

  const handleSetRepoCiBuildStatus = async (repoName: string, nextStatus: CiBuildState) => {
    try {
      const res = await fetch('/api/v1/ci/trigger', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeKey}`,
        },
        body: JSON.stringify({ repo: repoName, status: nextStatus }),
      });
      const data = await res.json();
      if (Array.isArray(data.repositories)) {
        setCiFeed(data.repositories);
      }
      if (
        onUpdateRepoCiStatus &&
        (nextStatus === 'Passing' || nextStatus === 'Failing' || nextStatus === 'Running')
      ) {
        onUpdateRepoCiStatus(repoName, nextStatus);
      }
      fetchCiStatusFeed();
    } catch (err) {
      console.error('Failed to trigger CI build:', err);
    }
  };

  // Mean Time to Recovery (MTTR) calculation per repository based on reportedAtIso vs mergedAtIso
  const formatSecondsToMttr = (totalSeconds: number): string => {
    if (totalSeconds <= 0) return '—';
    const clamped = Math.max(1, Math.round(totalSeconds));
    const mins = Math.floor(clamped / 60);
    const secs = clamped % 60;
    return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
  };

  const trackedRepoKeys = Array.from(
    new Set([
      ...Object.keys(repositories),
      ...ciFeed.map((c) => c.repo),
      ...incidentReports.map((r) => r.repo),
    ])
  );

  const repoMttrStats = trackedRepoKeys.map((repoKey) => {
    const repoIncidents = incidentReports.filter((r) => r.repo === repoKey);
    const recoveryDurationsSec: number[] = [];
    let latestReportedLabel = '—';
    let latestMergedLabel = '—';

    repoIncidents.forEach((inc) => {
      if (inc.reportedAtIso) {
        latestReportedLabel = safeFormatIsoTime(inc.reportedAtIso);
      }
      if (inc.reportedAtIso && inc.mergedAtIso) {
        const startMs = new Date(inc.reportedAtIso).getTime();
        const endMs = new Date(inc.mergedAtIso).getTime();
        if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs >= startMs) {
          recoveryDurationsSec.push(Math.max(1, Math.round((endMs - startMs) / 1000)));
          latestMergedLabel = safeFormatIsoTime(inc.mergedAtIso);
        }
      }
    });

    const avgSec =
      recoveryDurationsSec.length > 0
        ? Math.round(
            recoveryDurationsSec.reduce((acc, v) => acc + v, 0) / recoveryDurationsSec.length
          )
        : 0;

    const resolvedCount = repoIncidents.filter((r) => isIncidentResolvedStatus(r.status)).length;

    return {
      repo: repoKey,
      incidentsCount: repoIncidents.length,
      resolvedCount,
      avgSeconds: avgSec,
      formattedMttr: formatSecondsToMttr(avgSec),
      latestReportedLabel,
      latestMergedLabel,
    };
  });

  const activeMttrRepos = repoMttrStats.filter((r) => r.avgSeconds > 0);
  const fleetAvgSeconds =
    activeMttrRepos.length > 0
      ? Math.round(
          activeMttrRepos.reduce((sum, r) => sum + r.avgSeconds, 0) / activeMttrRepos.length
        )
      : 0;

  const filteredCiFeed = ciFeed.filter((item) =>
    ciStatusFilter === 'All' ? true : item.status === ciStatusFilter
  );

  const handleCopy = (text: string, type: 'key' | 'snippet' | 'quickstart') => {
    if (type === 'key' && activeKeySealed) return;
    void copyTextToClipboard(text);
    if (type === 'key') {
      setCopiedKey(true);
      sealKeyAfterUse(text);
      setActiveKeySealed(true);
      fetch('/api/v1/keys/seal', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${text || activeKey}`,
        },
        body: JSON.stringify({
          apiKey: text,
          targetApp: customOrg.trim() || integrationVerifiedEmail || 'Third-Party App Integration',
        }),
      }).catch(() => {});
      setTimeout(() => setCopiedKey(false), 2000);
    } else if (type === 'snippet') {
      setCopiedSnippet(true);
      setTimeout(() => setCopiedSnippet(false), 2000);
    } else {
      setCopiedQuickstart(true);
      setTimeout(() => setCopiedQuickstart(false), 2000);
    }
  };

  const handleKeyCreation = async () => {
    setIsCreatingKey(true);
    try {
      await onGenerateNewKey(customOrg.trim() || 'Production Integration', keyEnvironment);
      setCustomOrg('');
    } finally {
      setIsCreatingKey(false);
    }
  };

  const handleExecuteEndpoint = async () => {
    setIsExecuting(true);
    setEndpointVerdict(null);
    try {
      const method = activeEndpoint.method || 'POST';
      let parsedBody: Record<string, any> | undefined;
      const fetchInit: RequestInit = {
        method,
        headers: {
          Authorization: `Bearer ${activeKey}`,
          'X-Integrator-Email': integrationVerifiedEmail || NERVE_PROFILE_EMAIL,
          ...(method === 'POST' ? { 'Content-Type': 'application/json' } : {}),
        },
      };
      if (method === 'POST') {
        parsedBody = JSON.parse(requestJson);
        fetchInit.body = JSON.stringify(parsedBody);
      }
      const res = await fetch(activeEndpoint.path, fetchInit);
      const data = await res.json();
      const formattedJson = JSON.stringify(data, null, 2);
      setResponseJson(formattedJson);

      const exitCode =
        typeof data?.exitCode === 'number'
          ? data.exitCode
          : res.ok && !data?.error
          ? 0
          : 1;
      const syncedCommand =
        typeof parsedBody?.command === 'string' && parsedBody.command.trim()
          ? parsedBody.command.trim()
          : `${method} ${activeEndpoint.path}`;
      const syncedOutput =
        typeof data?.output === 'string' && data.output
          ? data.output
          : formattedJson;

      setEndpointVerdict({
        status: exitCode === 0 ? 'success' : 'failure',
        label:
          exitCode === 0
            ? `PASS · Synced to Terminal`
            : `FAIL (exit ${exitCode}) · Synced to Terminal`,
      });

      onSyncTerminalExecution?.(
        syncedCommand,
        syncedOutput,
        exitCode,
        data?.telemetry ?? null
      );
      fetchCiStatusFeed();
    } catch (err: any) {
      const errMsg = err?.message || 'Execution error';
      const errJson = JSON.stringify({ error: 'Execution error', details: errMsg }, null, 2);
      setResponseJson(errJson);
      setEndpointVerdict({ status: 'failure', label: 'FAIL · Synced to Terminal' });
      onSyncTerminalExecution?.(`${activeEndpoint.method || 'POST'} ${activeEndpoint.path}`, errJson, 1, null);
    } finally {
      setIsExecuting(false);
    }
  };

  const originBase =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://api.nerve.dev';

  const curlQuickstart = `curl -X POST ${originBase}/api/v1/codespaces/execute \\
  -H "Authorization: Bearer ${activeKey}" \\
  -H "Content-Type: application/json" \\
  -d '{"command":"security audit https://api.example.com/health","repo":"workspace"}'`;

  const latestMetric = hoveredPoint || metrics30d[metrics30d.length - 1];

  const getStatusBadgeClasses = (status: CiBuildState) => {
    if (status === 'Passing') {
      return 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300';
    }
    if (status === 'Failing') {
      return 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300';
    }
    if (status === 'Running') {
      return 'bg-blue-100 dark:bg-blue-950/70 text-blue-700 dark:text-blue-300';
    }
    return 'bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-300';
  };

  const getStatusDotClasses = (status: CiBuildState) => {
    if (status === 'Passing') return 'bg-emerald-500';
    if (status === 'Failing') return 'bg-red-500';
    if (status === 'Running') return 'bg-blue-500';
    return 'bg-amber-500';
  };

  const formattedEnginePayload = JSON.stringify(
    getEngineCalloutPayload(selectedEngineModule),
    null,
    2
  )
    .split('\n')
    .map((line, i) => (i === 0 ? line : `    ${line}`))
    .join('\n');

  const thirdPartyFetchSnippet = `// Third-Party App Callout to Nerve Engine API (CORS enabled)
const response = await fetch(\`\${window.location.origin}/api/v1/engine/call\`, {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer ${activeKeySealed ? maskSecretKey(activeKey) : activeKey}',
    'X-Integrator-Email': '${integrationVerifiedEmail || NERVE_PROFILE_EMAIL}'
  },
  body: JSON.stringify({
    engine: '${selectedEngineModule}',
    action: 'execute',
    payload: ${formattedEnginePayload}
  })
});
const data = await response.json();`;

  if (!integrationVerifiedEmail) {
    return (
      <IntegrationUnlockOverlay
        requiresReverification={needsReverificationGate}
        isUnlockPromptConfirmed={isUnlockPromptConfirmed}
        onStartUnlock={() => {
          setGateError('');
          setIsUnlockPromptConfirmed(true);
        }}
        onResetUnlockPrompt={() => {
          setGateError('');
          setGateStep('email');
          setIsUnlockPromptConfirmed(false);
        }}
        onBackToWorkspace={onBackToWorkspace}
        providerType={integrationProviderType}
        onChangeProviderType={(next) => {
          setIntegrationProviderType(next);
          setGateError('');
        }}
        gateStep={gateStep}
        onChangeGateStep={(step) => setGateStep(step)}
        gateEmailInput={gateEmailInput}
        onChangeGateEmailInput={(val) => setGateEmailInput(val)}
        gateCodeInput={gateCodeInput}
        onChangeGateCodeInput={(val) => setGateCodeInput(val)}
        gateError={gateError}
        gateDispatchMessage={gateDispatchMessage}
        onDismissGateError={() => setGateError('')}
        onDismissGateDispatchMessage={() => setGateDispatchMessage('')}
        isVerifyingGate={isVerifyingGate}
        showGmailSendConfirmModal={showGmailSendConfirmModal}
        onOpenGmailSendConfirmModal={() => setShowGmailSendConfirmModal(true)}
        onCloseGmailSendConfirmModal={() => setShowGmailSendConfirmModal(false)}
        onRequestEmailAccess={handleRequestIntegrationAccess}
        onConfirmSendGmailCode={handleConfirmSendGmailCode}
        onVerifyCodeAccess={handleVerifyIntegrationAccess}
        onGoogleOAuthConfirm={handleGoogleOAuthConfirm}
        onGitHubOAuthConfirm={handleThirdPartyOAuthConfirm}
      />
    );
  }

  const ALL_INTEGRATION_SCOPES = [
    'trust.verify',
    'sovereignty.read',
    'sovereignty.write',
    'p2p.messaging',
    'p2p.channel_control',
    'p2p.message_search',
    'p2p.message_edit',
    'p2p.message_delete',
    'p2p.reactions',
    'p2p.webrtc_signaling',
    'p2p.broadcast_fallback',
    'p2p.e2ee_aes_gcm_256',
    'p2p.pbkdf2_100k',
    'p2p.chunked_file_stream',
    'p2p.datachannel_16kb_backpressure',
    'p2p.terminal_log_stream',
    'p2p.json_inspector',
    'p2p.quick_reply',
    'p2p.share_snippet',
    'p2p.repo_autodeploy',
    'peers.search_and_delete',
    'users.email_lookup',
    'pull_request.diff_review',
    'syntax.parse',
    'syntax.highlighter',
    'ansi.color_schemes',
    'explorer.tree',
    'codespaces.exec',
    'codespaces.http_probe',
    'codespaces.tls_inspect',
    'codespaces.security_audit',
    'codespaces.multi_terminal',
    'codespaces.split_terminal',
    'codespaces.macros',
    'codespaces.log_filter',
    'codespaces.log_copy',
    'codespaces.log_download_txt',
    'codespaces.history',
    'codespaces.autoscroll',
    'codespaces.build_summary',
    'codespaces.cmd_suggestions',
    'codespaces.line_numbers',
    'codespaces.terminal_theme',
    'codespaces.resource_telemetry',
    'codespaces.output_analyzer',
    'codespaces.line_diagnostics',
    'codespaces.display_board_split',
    'codespaces.display_board_rotate',
    'codespaces.display_board_accordion',
    'codespaces.display_board_inlet_chambers',
    'codespaces.display_board_full_expand',
    'codespaces.display_board_restore',
    'codespaces.continuous_workflow_routing',
    'ssh.keys',
    'ssh.generate',
    'ssh.universal_remotes',
    'ci.telemetry',
    'ci.d3_30d_trends',
    'ci.mttr',
    'ci.build_history',
    'copilot.collaborate',
    'shark.collaborate',
    'shark.cancel',
    'shark.chatbox_guide',
    'shark.multi_turn',
    'incidents.dispatch',
    'incidents.multi_scope_dispatch',
    'incidents.ai_log_triage',
    'incidents.line_numbered_log_triage',
    'incidents.d3_pipeline',
    'incidents.stop_discard',
    'incidents.workflow_cancel',
    'incidents.log_delete',
    'profile.email_verified_sync',
    'profile.multi_platform_fetch',
    'ui.avatar_account_menu',
    'webhooks.listen',
    'engine.third_party_callout',
    'integration.gmail_gate_autolock',
    'integration.terminal_sync',
    'keys.live_test_parity',
    'firebase.firestore_sync',
    'firebase.security_rules',
    'offline.queue_sync',
    'offline.queue_auto_flush',
    'auth.multi_provider',
    'auth.github_provider_oauth',
    'auth.google_provider_oauth',
    'auth.google_oauth',
    'github.ssh_keys_manage',
    'health.gemini_probe',
    'runtime.node_express',
  ];

  const filteredScopes = scopeSearchQuery.trim()
    ? ALL_INTEGRATION_SCOPES.filter((s) =>
        s.toLowerCase().includes(scopeSearchQuery.trim().toLowerCase())
      )
    : ALL_INTEGRATION_SCOPES;

  const INTEGRATION_TABS: Array<{
    id: 'overview' | 'keys' | 'ssh' | 'api' | 'shark';
    label: string;
    icon: React.ReactNode;
  }> = [
    { id: 'overview', label: 'Overview', icon: <Activity className="w-3.5 h-3.5" /> },
    { id: 'keys', label: 'API Keys', icon: <Key className="w-3.5 h-3.5" /> },
    { id: 'ssh', label: 'SSH Keys', icon: <Shield className="w-3.5 h-3.5" /> },
    { id: 'api', label: 'API & SDKs', icon: <Code2 className="w-3.5 h-3.5" /> },
    { id: 'shark', label: 'Ask Nerve Shark', icon: <PenLine className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" /> },
  ];

  return (
    <div className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 space-y-5">
      {/* GitHub Settings-Style Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h1 className="text-lg sm:text-xl font-bold text-[#1f2328] dark:text-[#e6edf3]">
            Integration Settings
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#656d76] dark:text-[#8b949e]">
            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{integrationVerifiedEmail}</span>
            </span>
            <span>·</span>
            <span className="font-mono">v{profileHealth.engineVersion}</span>
            {onOpenConnectedUsers && (
              <>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => onOpenConnectedUsers(integrationVerifiedEmail)}
                  className="font-mono text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  title={`View @users connected to ${integrationVerifiedEmail}`}
                >
                  @users
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onTriggerWebhook && (
            <>
              <button
                onClick={async () => {
                  await onTriggerWebhook('issues');
                  fetchCiStatusFeed();
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-[#f6f8fa] dark:bg-[#21262d] hover:bg-[#e6ebf1] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Webhook className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Test Issue Webhook</span>
              </button>
              <button
                onClick={async () => {
                  await onTriggerWebhook('pull_request');
                  fetchCiStatusFeed();
                }}
                className="px-2.5 py-1.5 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-[#f6f8fa] dark:bg-[#21262d] hover:bg-[#e6ebf1] dark:hover:bg-[#30363d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Webhook className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Test PR Webhook</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleExplicitSignOut}
            className="px-2.5 py-1.5 rounded-md text-xs font-medium text-[#656d76] dark:text-[#8b949e] hover:text-red-600 dark:hover:text-red-400 border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] cursor-pointer flex items-center gap-1.5 whitespace-nowrap"
            title="Sign out of Integration Console"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* GitHub-Style Tab Navigation Bar */}
      <nav
        aria-label="Integration sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-[#d0d7de] dark:border-[#30363d]"
      >
        {INTEGRATION_TABS.map((tab) => {
          const isActive = activeIntegrationTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (activeIntegrationTab === 'shark' && tab.id !== 'shark') {
                  archiveAndClearIntegrationShark();
                }
                setActiveIntegrationTab(tab.id);
              }}
              className={`px-3.5 py-2.5 text-xs sm:text-sm font-medium border-b-2 transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                isActive
                  ? 'border-blue-600 dark:border-blue-400 text-[#1f2328] dark:text-[#e6edf3] font-semibold'
                  : 'border-transparent text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:border-[#d0d7de] dark:hover:border-[#30363d]'
              }`}
            >
              <span className={isActive ? 'text-blue-600 dark:text-blue-400' : ''}>{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* =====================================================================
          TAB 1: OVERVIEW (Runtime Profile, CI/CD Health, MTTR, 30-Day Trends)
      ===================================================================== */}
      {activeIntegrationTab === 'overview' && (
        <div className="space-y-4">
          {/* Runtime Profile & Live Gemini Probe */}
          <div className="p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Runtime &amp; Integration Profile
                </h2>
                <p className="text-xs text-[#656d76] dark:text-[#8b949e]">
                  Synced with Nerve v{profileHealth.engineVersion}, custom-domain CORS API, and server-side Gemini AI.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveIntegrationTab('shark')}
                  className="px-3 py-1.5 rounded-md text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] hover:border-blue-500 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <PenLine className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                  <span>Need help? Ask Shark</span>
                </button>
                <button
                  type="button"
                  disabled={isProbingGemini}
                  onClick={() => fetchRuntimeProfileHealth(true)}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isProbingGemini ? 'animate-spin' : ''}`} />
                  <span>{isProbingGemini ? 'Verifying...' : 'Verify Live Gemini'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="min-w-0 p-3 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-1">
                <div className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                  Platform Contact Email
                </div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  {profileHealth.contactEmail}
                </div>
                <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                  Session: {integrationVerifiedEmail}
                </div>
              </div>

              <div className="min-w-0 p-3 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-1">
                <div className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                  Engine &amp; Origin
                </div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  v{profileHealth.engineVersion} · {profileHealth.runtime}
                </div>
                <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                  {originBase}
                </div>
              </div>

              <div className="min-w-0 p-3 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-1">
                <div className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                  Nerve Shark Model
                </div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  {profileHealth.geminiModel}
                </div>
                <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                  Key:{' '}
                  {profileHealth.geminiKeyConfigured
                    ? `Configured (${profileHealth.geminiKeyPrefix})`
                    : profileHealth.geminiKeyPrefix === 'checking'
                    ? 'Checking...'
                    : 'Not configured'}
                </div>
              </div>

              <div className="min-w-0 p-3 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-1">
                <div className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                  Live Gemini Probe
                </div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  {profileHealth.geminiLiveProbe
                    ? profileHealth.geminiLiveProbe.active
                      ? `ACTIVE (${profileHealth.geminiLiveProbe.latencyMs}ms)`
                      : 'ERROR'
                    : 'Ready (on-demand)'}
                </div>
                <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                  {profileHealth.geminiLiveProbe?.error || 'Dual-mode chatbox & code guide'}
                </div>
              </div>
            </div>
          </div>

          {/* CI/CD Build Health */}
          <div className="p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  CI/CD Build Health
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-1.5">
                  <Filter className="w-3.5 h-3.5 text-[#656d76]" />
                  <select
                    id="ci-status-filter"
                    aria-label="Filter CI status"
                    value={ciStatusFilter}
                    onChange={(e) =>
                      setCiStatusFilter(
                        e.target.value as 'All' | 'Passing' | 'Failing' | 'Running' | 'Pending'
                      )
                    }
                    className="px-2 py-1 text-xs font-medium rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none cursor-pointer"
                  >
                    <option value="All">All ({ciFeed.length})</option>
                    <option value="Passing">
                      Passing ({ciFeed.filter((i) => i.status === 'Passing').length})
                    </option>
                    <option value="Failing">
                      Failing ({ciFeed.filter((i) => i.status === 'Failing').length})
                    </option>
                    <option value="Running">
                      Running ({ciFeed.filter((i) => i.status === 'Running').length})
                    </option>
                    <option value="Pending">
                      Pending ({ciFeed.filter((i) => i.status === 'Pending').length})
                    </option>
                  </select>
                </div>

                <button
                  onClick={fetchCiStatusFeed}
                  disabled={isRefreshingCi}
                  className="px-2.5 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${isRefreshingCi ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {filteredCiFeed.length === 0 ? (
              <div className="p-4 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                {ciFeed.length === 0
                  ? 'No repositories tracked yet. Search and track a repository in Workspace.'
                  : `No repositories in "${ciStatusFilter}" state.`}
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {filteredCiFeed.map((item) => {
                  const last5Builds: CiBuildHistoryItem[] =
                    item.recentBuilds && item.recentBuilds.length > 0
                      ? item.recentBuilds.slice(0, 5)
                      : [];
                  const isTooltipOpen = hoveredStatusRepo === item.repo;

                  return (
                    <div
                      key={item.repo}
                      className="min-w-0 p-3.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex flex-col justify-between gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 min-w-0">
                        <span className="text-xs font-bold font-mono text-[#1f2328] dark:text-[#e6edf3] truncate">
                          {item.repo}
                        </span>

                        <button
                          type="button"
                          aria-expanded={isTooltipOpen}
                          title="Toggle Last 5 Builds"
                          onClick={() => setHoveredStatusRepo(isTooltipOpen ? null : item.repo)}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer ${getStatusBadgeClasses(
                            item.status
                          )}`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${getStatusDotClasses(item.status)}`}
                          />
                          <span>{item.status}</span>
                          <ChevronDown
                            className={`w-3 h-3 transition-transform ${
                              isTooltipOpen ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      </div>

                      {isTooltipOpen && (
                        <div className="rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] p-2.5 space-y-1.5">
                          <div className="flex items-center justify-between border-b border-[#d0d7de] dark:border-[#30363d] pb-1 text-[11px]">
                            <span className="font-bold text-[#1f2328] dark:text-[#e6edf3]">
                              Last 5 Builds
                            </span>
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-[#656d76] dark:text-[#8b949e]">
                                #{item.branch}
                              </span>
                              <button
                                type="button"
                                aria-label={`Close build history for ${item.repo}`}
                                onClick={() => setHoveredStatusRepo(null)}
                                className="p-0.5 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1">
                            {last5Builds.length === 0 ? (
                              <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] py-1">
                                No GitHub Actions runs recorded.
                              </div>
                            ) : (
                              last5Builds.map((b) => (
                                <div
                                  key={`${item.repo}-${b.buildId}-${b.timestamp}`}
                                  className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] font-mono py-1 px-1.5 rounded bg-[#f6f8fa] dark:bg-[#161b22]"
                                >
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${getStatusDotClasses(
                                        b.status
                                      )}`}
                                    />
                                    <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3] shrink-0">
                                      {b.buildId}
                                    </span>
                                    <span className="text-[#656d76] dark:text-[#8b949e] truncate">
                                      {b.commit}
                                    </span>
                                  </div>
                                  <span className="text-[#656d76] dark:text-[#8b949e] tabular-nums shrink-0">
                                    {b.status} · {b.duration}
                                  </span>
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#d0d7de] dark:border-[#30363d] text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] min-w-0">
                        <span className="min-w-0 truncate">
                          #{item.branch} · {item.latestCommit}
                        </span>
                        <select
                          aria-label={`Set status for ${item.repo}`}
                          value={item.status}
                          onChange={(e) =>
                            handleSetRepoCiBuildStatus(item.repo, e.target.value as CiBuildState)
                          }
                          className="px-1.5 py-0.5 rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[11px] font-sans font-medium text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                        >
                          <option value="Passing">Passing</option>
                          <option value="Failing">Failing</option>
                          <option value="Running">Running</option>
                          <option value="Pending">Pending</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Mean Time to Recovery (MTTR) */}
          <div className="p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Mean Time to Recovery (MTTR)
                </h2>
              </div>

              <div className="text-xs font-mono text-[#656d76] dark:text-[#8b949e] tabular-nums">
                Avg MTTR:{' '}
                <strong className="text-emerald-600 dark:text-emerald-400">
                  {formatSecondsToMttr(fleetAvgSeconds)}
                </strong>{' '}
                · {incidentReports.length} incidents
              </div>
            </div>

            {repoMttrStats.length === 0 ? (
              <div className="p-3.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-center text-xs text-[#656d76] dark:text-[#8b949e]">
                MTTR metrics populate automatically when issues are reported and resolved via PR merge.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {repoMttrStats.map((stat) => (
                  <div
                    key={stat.repo}
                    className="min-w-0 p-3.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <span className="text-xs font-bold font-mono text-[#1f2328] dark:text-[#e6edf3] truncate">
                        {stat.repo}
                      </span>
                      <span className="text-xs font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        {stat.formattedMttr}
                      </span>
                    </div>

                    <div className="space-y-1 text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] tabular-nums">
                      <div className="flex items-center justify-between">
                        <span>Reported</span>
                        <span className="text-[#1f2328] dark:text-[#e6edf3]">{stat.latestReportedLabel}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Resolved</span>
                        <span className="text-[#1f2328] dark:text-[#e6edf3]">{stat.latestMergedLabel}</span>
                      </div>
                    </div>

                    <div className="pt-1.5 border-t border-[#d0d7de] dark:border-[#30363d] text-[11px] text-[#656d76] dark:text-[#8b949e]">
                      {stat.resolvedCount}/{stat.incidentsCount} resolved
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* 30-Day Deployment Success & Build Duration D3 Chart */}
          <div className="p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  30-Day Deployment Success (%) &amp; Build Duration (s)
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {['all', ...trackedRepoKeys].map((repoOption) => (
                  <button
                    key={repoOption}
                    onClick={() => {
                      setSelectedChartRepo(repoOption);
                      setHoveredPoint(null);
                    }}
                    className={`px-2.5 py-1 rounded-md text-xs font-mono transition-colors cursor-pointer ${
                      selectedChartRepo === repoOption
                        ? 'bg-blue-600 text-white font-semibold'
                        : 'bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3]'
                    }`}
                  >
                    {repoOption === 'all' ? 'All Repos' : repoOption.split('/')[1] || repoOption}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#f6f8fa] dark:bg-[#161b22] px-3 py-2 rounded-md border border-[#d0d7de] dark:border-[#30363d]">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                  <span>Success Rate (%)</span>
                </span>
                <span className="flex items-center gap-1.5 font-medium text-blue-700 dark:text-blue-400">
                  <span className="w-2.5 h-0.5 bg-blue-500 inline-block"></span>
                  <span>Duration (s)</span>
                </span>
              </div>

              {latestMetric && (
                <div className="font-mono text-xs text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-2 tabular-nums">
                  <span>{latestMetric.dateLabel}:</span>
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                    {latestMetric.successRate}%
                  </span>
                  <span>·</span>
                  <span className="text-blue-600 dark:text-blue-400 font-bold">
                    {latestMetric.avgDurationSec}s
                  </span>
                </div>
              )}
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                ref={chartSvgRef}
                className="w-full min-w-[560px] h-[220px] select-none"
              />
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: API KEYS (Live/Test Switcher, Roll Key, cURL, Collapsible Scopes)
      ===================================================================== */}
      {activeIntegrationTab === 'keys' && (
        <div className="p-4 sm:p-5 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <Key className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                API Keys
              </h2>

              <div className="inline-flex rounded-md p-0.5 bg-[#f6f8fa] dark:bg-[#161b22] border border-[#d0d7de] dark:border-[#30363d]">
                <button
                  onClick={() => onChangeEnvironment('live')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                    keyEnvironment === 'live'
                      ? 'bg-emerald-600 text-white'
                      : 'text-[#656d76] dark:text-[#8b949e]'
                  }`}
                >
                  Live (nrve_live_)
                </button>
                <button
                  onClick={() => onChangeEnvironment('test')}
                  className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors cursor-pointer ${
                    keyEnvironment === 'test'
                      ? 'bg-amber-600 text-white'
                      : 'text-[#656d76] dark:text-[#8b949e]'
                  }`}
                >
                  Test (nrve_test_)
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto min-w-0">
              <input
                type="text"
                value={customOrg}
                onChange={(e) => setCustomOrg(e.target.value)}
                placeholder="Label or org name..."
                className="min-w-0 flex-1 sm:w-44 px-2.5 py-1.5 text-xs rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                onClick={handleKeyCreation}
                disabled={isCreatingKey}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{isCreatingKey ? 'Rolling...' : 'Roll Key'}</span>
              </button>
            </div>
          </div>

          <div className="p-4 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                  Active {keyEnvironment === 'live' ? 'Live' : 'Test'} Secret Key
                </span>
                <div className="text-xs sm:text-sm font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  {activeKeySealed ? maskSecretKey(activeKey) : activeKey}
                </div>
                {activeKeySealed && (
                  <div className="text-[11px] text-amber-700 dark:text-amber-400">
                    Key sealed after first copy. Click <strong>Roll Key</strong> to issue a new key.
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={activeKeySealed}
                onClick={() => handleCopy(activeKey, 'key')}
                className="px-3 py-1.5 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1.5 shrink-0 self-start sm:self-auto cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {copiedKey ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedKey ? 'Copied' : 'Copy Key'}</span>
              </button>
            </div>

            {/* Synced Live / Test API Key Attributes */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-3 border-t border-[#d0d7de] dark:border-[#30363d] text-[11px]">
              <div className="p-2 rounded border border-[#d0d7de]/70 dark:border-[#30363d]/70 bg-white dark:bg-[#0d1117]">
                <div className="text-[#656d76] dark:text-[#8b949e]">Environment</div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  {keyEnvironment === 'live' ? 'Live (Production)' : 'Test (Sandbox)'}
                </div>
              </div>
              <div className="p-2 rounded border border-[#d0d7de]/70 dark:border-[#30363d]/70 bg-white dark:bg-[#0d1117]">
                <div className="text-[#656d76] dark:text-[#8b949e]">Rate Limit</div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] tabular-nums">
                  {keyEnvironment === 'live' ? '1,200 req/min' : '600 req/min'}
                </div>
              </div>
              <div className="p-2 rounded border border-[#d0d7de]/70 dark:border-[#30363d]/70 bg-white dark:bg-[#0d1117]">
                <div className="text-[#656d76] dark:text-[#8b949e]">Engine Sync</div>
                <div className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                  v{profileHealth.engineVersion} · Active
                </div>
              </div>
              <div className="p-2 rounded border border-[#d0d7de]/70 dark:border-[#30363d]/70 bg-white dark:bg-[#0d1117]">
                <div className="text-[#656d76] dark:text-[#8b949e]">Auth Headers</div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  Bearer / X-Nerve-API-Key
                </div>
              </div>
              <div className="p-2 rounded border border-[#d0d7de]/70 dark:border-[#30363d]/70 bg-white dark:bg-[#0d1117]">
                <div className="text-[#656d76] dark:text-[#8b949e]">Terminal &amp; Board</div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Synced ({ALL_INTEGRATION_SCOPES.length} scopes)
                </div>
              </div>
              <div className="p-2 rounded border border-[#d0d7de]/70 dark:border-[#30363d]/70 bg-white dark:bg-[#0d1117]">
                <div className="text-[#656d76] dark:text-[#8b949e]">Seal State</div>
                <div className="font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  {activeKeySealed ? 'Sealed (One-Time)' : 'Unsealed (Ready)'}
                </div>
              </div>
            </div>

            {/* Clean Collapsible & Searchable Granted Scopes */}
            <div className="pt-3 border-t border-[#d0d7de] dark:border-[#30363d] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowAllScopes((prev) => !prev)}
                  className="text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:text-blue-600 dark:hover:text-blue-400 flex items-center gap-1.5 cursor-pointer"
                >
                  {showAllScopes ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                  <span>Granted Scopes ({ALL_INTEGRATION_SCOPES.length})</span>
                </button>
                {showAllScopes && (
                  <div className="relative w-full sm:w-48">
                    <Search className="w-3 h-3 text-[#656d76] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={scopeSearchQuery}
                      onChange={(e) => setScopeSearchQuery(e.target.value)}
                      placeholder="Filter scopes..."
                      className="w-full pl-6 pr-2 py-1 text-[11px] font-mono rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none"
                    />
                  </div>
                )}
              </div>

              {showAllScopes && (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5 max-h-52 overflow-y-auto pt-1 font-mono text-[11px] text-[#656d76] dark:text-[#8b949e]">
                  {filteredScopes.map((scope) => (
                    <div key={scope} className="truncate py-0.5">
                      • {scope}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">Quickstart cURL</span>
              <button
                onClick={() => handleCopy(curlQuickstart, 'quickstart')}
                className="text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] flex items-center gap-1 cursor-pointer font-medium"
              >
                {copiedQuickstart ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedQuickstart ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
            <pre className="p-3.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] text-xs font-mono overflow-x-auto leading-relaxed">
              {curlQuickstart}
            </pre>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: SSH KEYS (Workspace Deploy Keys + GitHub Account SSH Keys)
      ===================================================================== */}
      {activeIntegrationTab === 'ssh' && (
        <div className="space-y-4">
          {/* Workspace Deploy SSH Keys */}
          <div className="p-4 sm:p-5 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Deploy &amp; Remote SSH Keys
                  </h2>
                  <p className="text-xs text-[#656d76] dark:text-[#8b949e]">
                    Generate or attach ed25519 / RSA keys for GitHub, GitLab, Bitbucket, or custom Git remotes.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSshError('');
                  setShowSshKeyModal(true);
                }}
                className="px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 flex items-center gap-1.5 cursor-pointer self-start sm:self-auto whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>New SSH Key</span>
              </button>
            </div>

            {sshKeys.length === 0 ? (
              <div className="p-5 rounded-md border border-dashed border-[#d0d7de] dark:border-[#30363d] text-xs text-[#656d76] dark:text-[#8b949e] flex flex-col items-center justify-center gap-2.5 text-center">
                <span>No deploy SSH keys added yet.</span>
                <button
                  type="button"
                  onClick={() => {
                    setSshError('');
                    setShowSshKeyModal(true);
                  }}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add SSH Key</span>
                </button>
              </div>
            ) : (
              <div className="divide-y divide-[#d0d7de] dark:divide-[#30363d] rounded-md border border-[#d0d7de] dark:border-[#30363d] overflow-hidden">
                {sshKeys.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-[#f6f8fa] dark:bg-[#161b22] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          {item.title}
                        </div>
                        <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e]">
                          {item.targetRepo.includes('@') || item.targetRepo.includes(':')
                            ? item.targetRepo
                            : `ssh://git@${item.targetRepo}.git`}{' '}
                          · {item.status} · {item.keyType}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopySshItem(item.publicKey, `pub-${item.id}`)}
                          className="px-2 py-1 text-[11px] font-medium rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1 cursor-pointer"
                        >
                          {copiedSshId === `pub-${item.id}` ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedSshId === `pub-${item.id}` ? 'Copied' : 'Public Key'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopySshItem(item.gitSshCommand, `cmd-${item.id}`)}
                          className="px-2 py-1 text-[11px] font-medium rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1 cursor-pointer"
                        >
                          {copiedSshId === `cmd-${item.id}` ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Terminal className="w-3 h-3" />
                          )}
                          <span>{copiedSshId === `cmd-${item.id}` ? 'Copied' : 'Git SSH Cmd'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSshKey(item.id)}
                          title="Delete SSH Key"
                          className="p-1 rounded border border-[#d0d7de] dark:border-[#30363d] text-[#656d76] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                      {item.fingerprint}
                    </div>
                    <div className="text-[11px] font-mono text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 rounded border border-[#d0d7de] dark:border-[#30363d] truncate">
                      {item.publicKey}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* GitHub Account SSH Keys */}
          <div className="p-4 sm:p-5 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="w-4 h-4 fill-current text-[#1f2328] dark:text-[#e6edf3] shrink-0"
                >
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                  />
                </svg>
                <div>
                  <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    GitHub Account SSH Keys
                  </h2>
                  <p className="text-xs text-[#656d76] dark:text-[#8b949e]">
                    Manage authentication and signing keys via GitHub API /user/keys.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isLoadingGitHubKeys}
                  onClick={() => fetchGitHubSshKeys()}
                  className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingGitHubKeys ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setShowAddGitHubKeyForm(!showAddGitHubKeyForm);
                    setGitHubKeyError('');
                  }}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{showAddGitHubKeyForm ? 'Close Form' : 'Add GitHub Key'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-[#d0d7de] dark:border-[#30363d]">
              <input
                type="text"
                value={gitHubUsernameFilter}
                onChange={(e) => setGitHubUsernameFilter(e.target.value)}
                placeholder="Query public SSH keys by GitHub username (e.g. torvalds)..."
                className="flex-1 px-3 py-1.5 text-xs font-mono rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
              <button
                type="button"
                disabled={isLoadingGitHubKeys}
                onClick={() => fetchGitHubSshKeys(gitHubUsernameFilter)}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer shrink-0"
              >
                {gitHubUsernameFilter.trim() ? `Fetch @${gitHubUsernameFilter}` : 'Fetch Account Keys'}
              </button>
            </div>

            {gitHubKeyError && (
              <div className="p-2.5 rounded-md border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 text-xs flex items-start justify-between gap-2">
                <span>{gitHubKeyError}</span>
                <button
                  type="button"
                  onClick={() => setGitHubKeyError('')}
                  aria-label="Dismiss warning"
                  className="p-0.5 shrink-0 text-current cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
            {gitHubKeySuccess && (
              <div className="p-2.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs flex items-start justify-between gap-2">
                <span>{gitHubKeySuccess}</span>
                <button
                  type="button"
                  onClick={() => setGitHubKeySuccess('')}
                  aria-label="Dismiss notification"
                  className="p-0.5 shrink-0 text-current cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {showAddGitHubKeyForm && (
              <form
                onSubmit={handleAddGitHubSshKey}
                className="p-3.5 rounded-md border border-blue-500/40 bg-[#f6f8fa] dark:bg-[#161b22] space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Add New GitHub SSH Key
                  </span>
                  <button
                    type="button"
                    disabled={isSubmittingGitHubKey}
                    onClick={() => void handleGenerateRealEd25519ForGitHub()}
                    className="text-[11px] text-blue-600 dark:text-blue-400 hover:underline cursor-pointer font-medium disabled:opacity-50"
                  >
                    + Generate Real ed25519 Key
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="font-medium text-[#1f2328] dark:text-[#e6edf3] block">
                      Title
                    </label>
                    <input
                      type="text"
                      required
                      value={newGitHubKeyTitle}
                      onChange={(e) => setNewGitHubKeyTitle(e.target.value)}
                      placeholder="e.g. Workstation ed25519"
                      className="w-full px-2.5 py-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-[#1f2328] dark:text-[#e6edf3] block">
                      Key Type
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNewGitHubKeyType('authentication')}
                        className={`py-1.5 px-2 rounded-md border text-center font-medium cursor-pointer ${
                          newGitHubKeyType === 'authentication'
                            ? 'border-blue-600 bg-blue-600 text-white font-semibold'
                            : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                        }`}
                      >
                        Authentication
                      </button>
                      <button
                        type="button"
                        onClick={() => setNewGitHubKeyType('signing')}
                        className={`py-1.5 px-2 rounded-md border text-center font-medium cursor-pointer ${
                          newGitHubKeyType === 'signing'
                            ? 'border-blue-600 bg-blue-600 text-white font-semibold'
                            : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3]'
                        }`}
                      >
                        Signing
                      </button>
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-[#1f2328] dark:text-[#e6edf3] block">
                    OpenSSH Public Key
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={newGitHubKeyBody}
                    onChange={(e) => setNewGitHubKeyBody(e.target.value)}
                    placeholder="Begins with 'ssh-ed25519', 'ssh-rsa'..."
                    className="w-full px-2.5 py-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddGitHubKeyForm(false)}
                    className="px-3 py-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingGitHubKey}
                    className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer flex items-center gap-1.5"
                  >
                    {isSubmittingGitHubKey && <RefreshCw className="w-3 h-3 animate-spin" />}
                    <span>{isSubmittingGitHubKey ? 'Adding...' : 'Add Key to GitHub'}</span>
                  </button>
                </div>
              </form>
            )}

            {gitHubSshKeys.length === 0 ? (
              <div className="p-4 rounded-md border border-dashed border-[#d0d7de] dark:border-[#30363d] text-xs text-[#656d76] dark:text-[#8b949e] text-center">
                {gitHubUsernameFilter.trim()
                  ? `No public SSH keys found for @${gitHubUsernameFilter}.`
                  : 'No GitHub SSH keys loaded yet. Click Add GitHub Key or query a username above.'}
              </div>
            ) : (
              <div className="divide-y divide-[#d0d7de] dark:divide-[#30363d] rounded-md border border-[#d0d7de] dark:border-[#30363d] overflow-hidden">
                {gitHubSshKeys.map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 bg-[#f6f8fa] dark:bg-[#161b22] space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          {item.title}
                        </div>
                        <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e]">
                          {item.verified ? 'Verified' : 'Unverified'} ·{' '}
                          {item.read_only ? 'Signing Key' : 'Authentication Key'} · ID #{item.id}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyGitHubKey(item.key, item.id)}
                          className="px-2 py-1 rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[11px] font-mono text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1 cursor-pointer"
                        >
                          {copiedGitHubKeyId === item.id ? (
                            <Check className="w-3 h-3 text-emerald-500" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                          <span>{copiedGitHubKeyId === item.id ? 'Copied' : 'Copy'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteGitHubSshKey(item.id)}
                          title="Revoke SSH Key from GitHub"
                          className="p-1 rounded border border-[#d0d7de] dark:border-[#30363d] text-[#656d76] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="text-[11px] font-mono text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 rounded border border-[#d0d7de] dark:border-[#30363d] truncate">
                      {item.key}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal for Adding & Saving SSH Public Keys */}
      {showSshKeyModal && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-3">
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] p-4 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#d0d7de] dark:border-[#30363d] pb-2.5">
              <div className="flex items-center gap-2">
                <Shield className="w-4 h-4 text-emerald-500" />
                <h3 className="text-sm font-bold">Add SSH Public Key</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowSshKeyModal(false)}
                className="p-1 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRegisterCustomSshKey} className="space-y-3 text-xs">
              <div className="space-y-1">
                <label className="font-semibold block">Surface Label</label>
                <input
                  type="text"
                  required
                  value={sshTitle}
                  onChange={(e) => setSshTitle(e.target.value)}
                  placeholder="e.g. Local Git Surface / MacBook-Pro"
                  className="w-full px-3 py-2 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-semibold block">Target Repository or App Remote</label>
                <input
                  type="text"
                  required
                  value={sshTargetRepo}
                  onChange={(e) => setSshTargetRepo(e.target.value)}
                  placeholder="owner/private-repo or app-remote"
                  className="w-full px-3 py-2 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  {(['ed25519', 'rsa'] as const).map((kType) => (
                    <button
                      key={kType}
                      type="button"
                      onClick={() => setSshKeyType(kType)}
                      className={`px-2.5 py-1 rounded-md text-xs font-mono font-semibold uppercase cursor-pointer border ${
                        sshKeyType === kType
                          ? 'bg-blue-600 text-white border-blue-600'
                          : 'bg-[#f6f8fa] dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] border-[#d0d7de] dark:border-[#30363d]'
                      }`}
                    >
                      {kType}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isGeneratingSsh}
                  onClick={() => handleGenerateSshKey(true)}
                  className="px-2.5 py-1 rounded-md text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1 cursor-pointer"
                >
                  <Key className="w-3.5 h-3.5" />
                  <span>
                    {isGeneratingSsh ? 'Generating...' : `Generate ${sshKeyType.toUpperCase()}`}
                  </span>
                </button>
              </div>

              <div className="space-y-1">
                <label className="font-semibold block">SSH Public Key</label>
                <textarea
                  rows={4}
                  required
                  value={sshPublicKeyInput}
                  onChange={(e) => setSshPublicKeyInput(e.target.value)}
                  placeholder="ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAI... nervep2p@gmail.com"
                  className="w-full p-2.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] font-mono text-[11px] focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              {sshError && (
                <div className="text-xs font-medium text-red-600 dark:text-red-400 flex items-start justify-between gap-2">
                  <span>{sshError}</span>
                  <button
                    type="button"
                    onClick={() => setSshError('')}
                    aria-label="Dismiss warning"
                    className="p-0.5 shrink-0 text-current cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setShowSshKeyModal(false)}
                  className="px-3 py-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isGeneratingSsh}
                  className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                >
                  {isGeneratingSsh ? 'Saving...' : 'Save SSH Key'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: API & SDKS (Engine Callout Gateway, SDK Snippets, Endpoint Runner)
      ===================================================================== */}
      {activeIntegrationTab === 'api' && (
        <div className="space-y-4">
          {/* Third-Party Engine Callout Gateway */}
          <div className="p-4 sm:p-5 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] space-y-3 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 min-w-0">
              <div className="flex items-start sm:items-center gap-2 min-w-0">
                <Globe className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5 sm:mt-0" />
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Third-Party Engine Callout Gateway
                  </h2>
                  <p className="text-xs text-[#656d76] dark:text-[#8b949e] break-words">
                    Invoke any Nerve module from external apps or CI via <code className="font-mono">/api/v1/engine/call</code>.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto min-w-0">
                <select
                  aria-label="Select engine module to call"
                  value={selectedEngineModule}
                  onChange={(e) => setSelectedEngineModule(e.target.value)}
                  className="w-full sm:w-auto sm:max-w-[260px] min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                >
                  <option value="codespaces">codespaces (Live Terminal, HTTP Probes &amp; Security CLI)</option>
                  <option value="output_analyzer">output_analyzer (Verdict &amp; Line-by-Line Diagnostics)</option>
                  <option value="display_board">display_board (Accordion, Chambers, br Split &amp; Rotate)</option>
                  <option value="integration_sync">integration_sync (Terminal &amp; Live/Test Key Sync)</option>
                  <option value="incidents">incidents (Multi-Scope /bug: Repo, App, Security)</option>
                  <option value="nerve_shark">nerve_shark (Dual-Mode Chatbox &amp; Code AI)</option>
                  <option value="profile_sync">profile_sync (Multi-Platform Same-Email Sync)</option>
                  <option value="incident_workflow_control">incident_workflow_control (STOP / Cancel / Delete Log)</option>
                  <option value="navigation_menu">navigation_menu (Full-View Plain Left Drawer)</option>
                  <option value="health_probe">health_probe (Vercel Runtime &amp; Gemini Probe)</option>
                  <option value="p2p_channel_control">p2p_channel_control (Close / Cancel / /exit)</option>
                  <option value="p2p_message_search">p2p_message_search (In-Chat Search)</option>
                  <option value="p2p_message_lifecycle">p2p_message_lifecycle (Edit &amp; Delete)</option>
                  <option value="users_by_email">users_by_email (Email-Linked @users)</option>
                  <option value="triage">triage (Automated CI &amp; Security Log Triage)</option>
                  <option value="p2p_datachannel">p2p_datachannel (WebRTC 16KB Stream)</option>
                  <option value="terminal_log_export">terminal_log_export (Log Copy &amp; .txt Export)</option>
                  <option value="firebase_firestore">firebase_firestore (Firestore Sync)</option>
                  <option value="peer_lifecycle">peer_lifecycle (Peer Search &amp; Delete)</option>
                  <option value="github_oauth">github_oauth (GitHub OAuth)</option>
                  <option value="google_oauth">google_oauth (Google OAuth)</option>
                  <option value="github_ssh_keys">github_ssh_keys (GitHub SSH Keys)</option>
                  <option value="third_party_ssh">third_party_ssh (GitLab/Bitbucket SSH)</option>
                  <option value="p2p_e2ee">p2p_e2ee (AES-GCM-256 Verification)</option>
                  <option value="offline_flush">offline_flush (Offline Queue Flush)</option>
                  <option value="syntax">syntax (Deep-Link &amp; Live Repo Parser)</option>
                  <option value="pull_request_diff">pull_request_diff (Unified &amp; Split PR Diff Review)</option>
                  <option value="ci_telemetry">ci_telemetry (GitHub Actions Trends &amp; MTTR)</option>
                  <option value="ssh_surface">ssh_surface (Universal SSH Auth)</option>
                  <option value="trust">trust (PoW &amp; Follow Graph)</option>
                  <option value="sovereignty">sovereignty (Focus Switch)</option>
                </select>
                <button
                  type="button"
                  onClick={handleCallThirdPartyEngine}
                  disabled={isCallingEngine}
                  className="px-3 py-1.5 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 flex items-center justify-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
                >
                  <Play className="w-3 h-3 shrink-0" />
                  <span>{isCallingEngine ? 'Calling...' : 'Test Call'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 min-w-0">
              <div className="space-y-1 min-w-0">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-mono text-[11px] text-[#656d76] dark:text-[#8b949e]">
                    fetch() Example
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      void copyTextToClipboard(thirdPartyFetchSnippet);
                      setCopiedEngineFetch(true);
                      setTimeout(() => setCopiedEngineFetch(false), 2000);
                    }}
                    className="text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] flex items-center gap-1 cursor-pointer font-medium"
                  >
                    {copiedEngineFetch ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedEngineFetch ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <pre className="p-3 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] text-[11px] font-mono overflow-x-auto leading-relaxed">
                  {thirdPartyFetchSnippet}
                </pre>
              </div>

              <div className="space-y-1 min-w-0">
                <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e]">
                  Live Response
                </div>
                <div className="h-[155px] overflow-auto rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] p-3 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                  {engineCalloutOutput ? (
                    <pre className="whitespace-pre-wrap break-words">{engineCalloutOutput}</pre>
                  ) : (
                    <div className="h-full flex items-center justify-center text-[#656d76] dark:text-[#8b949e] text-center">
                      Click Test Call to invoke /api/v1/engine/call.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* SDK Snippets */}
          <div className="border border-[#d0d7de] dark:border-[#30363d] rounded-lg bg-white dark:bg-[#0d1117] p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Code2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  SDK Snippets
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {ENGINE_SDK_SPECS.map((sdk) => (
                  <button
                    key={sdk.id}
                    onClick={() => setSelectedSdkId(sdk.id)}
                    className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      selectedSdkId === sdk.id
                        ? 'bg-blue-600 text-white'
                        : 'bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3]'
                    }`}
                  >
                    {sdk.platformName}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[#656d76] dark:text-[#8b949e]">
                {activeSdk.platformName} · {activeSdk.language}
              </span>
              <button
                onClick={() => handleCopy(activeSdk.codeSnippet, 'snippet')}
                className="px-2.5 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md flex items-center gap-1 cursor-pointer"
              >
                {copiedSnippet ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                <span>{copiedSnippet ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] p-3 overflow-x-auto">
              <pre className="font-mono text-xs text-[#1f2328] dark:text-[#e6edf3] leading-relaxed">
                {activeSdk.codeSnippet}
              </pre>
            </div>
          </div>

          {/* Interactive Endpoint Runner */}
          <div className="border border-[#d0d7de] dark:border-[#30363d] rounded-lg bg-white dark:bg-[#0d1117] p-4 sm:p-5 space-y-3 overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Endpoint Runner ({keyEnvironment.toUpperCase()})
                </h2>
                {endpointVerdict && (
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border ${
                      endpointVerdict.status === 'success'
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                    }`}
                  >
                    {endpointVerdict.label}
                  </span>
                )}
              </div>
              <button
                onClick={handleExecuteEndpoint}
                disabled={isExecuting}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md flex items-center gap-1.5 cursor-pointer self-start max-w-full min-w-0"
              >
                <Play className="w-3 h-3 shrink-0" />
                <span className="truncate">
                  {isExecuting
                    ? 'Running...'
                    : `${activeEndpoint.method || 'POST'} ${activeEndpoint.path}`}
                </span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {LIVE_ENDPOINTS.map((ep) => (
                <button
                  key={ep.id}
                  onClick={() => {
                    setSelectedEndpointId(ep.id);
                    setRequestJson(JSON.stringify(ep.defaultBody, null, 2));
                    setResponseJson('');
                    setEndpointVerdict(null);
                  }}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    ep.id === selectedEndpointId
                      ? 'bg-blue-600 text-white'
                      : 'bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3]'
                  }`}
                >
                  {ep.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <textarea
                value={requestJson}
                onChange={(e) => setRequestJson(e.target.value)}
                rows={6}
                spellCheck={false}
                className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] p-2.5 font-mono text-xs text-[#1f2328] dark:text-[#e6edf3] focus:outline-none"
              />
              <div className="h-[146px] overflow-auto rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] p-2.5 font-mono text-xs text-emerald-700 dark:text-emerald-300">
                {responseJson ? (
                  <pre className="whitespace-pre-wrap">{responseJson}</pre>
                ) : (
                  <div className="h-full flex items-center justify-center text-[#656d76] dark:text-[#8b949e] text-center text-xs">
                    {activeEndpoint.method || 'POST'} {activeEndpoint.path}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 5: ASK NERVE SHARK (Embedded Integration Chatbox & Guide)
      ===================================================================== */}
      {activeIntegrationTab === 'shark' && (
        <div className="rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] flex flex-col min-h-[540px] overflow-hidden">
          <div className="relative px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <PenLine className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                  Nerve Shark · Integration Assistant
                </h2>
                <p className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                  Ask how to use API keys, SSH keys, webhooks, SDKs, or Vercel + Gemini deployment
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowIntegrationDraftsMenu((prev) => !prev)}
                  className={`relative px-2.5 py-1 text-xs font-medium rounded-md border flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                    showIntegrationDraftsMenu
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Drafts</span>
                  {integrationSharkDrafts.length > 0 && (
                    <span className="font-mono text-[11px] tabular-nums">
                      ({integrationSharkDrafts.length})
                    </span>
                  )}
                  {integrationSharkDrafts.length > 0 && (
                    <span
                      aria-label="Unattended drafts notification"
                      className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                    >
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-90" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.95)]" />
                    </span>
                  )}
                </button>

                {showIntegrationDraftsMenu &&
                  typeof document !== 'undefined' &&
                  createPortal(
                    <div
                      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
                      onClick={() => setShowIntegrationDraftsMenu(false)}
                    >
                      <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Saved Integration Drafts"
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-lg max-h-[82vh] flex flex-col rounded-xl border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#161b22] shadow-2xl overflow-hidden"
                      >
                        <div className="px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117] flex items-center justify-between gap-2 shrink-0">
                          <div className="flex items-center gap-2">
                            <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                            <span className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                              Saved Drafts ({integrationSharkDrafts.length})
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5">
                            {integrationSharkDrafts.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setIntegrationSharkDrafts([])}
                                className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                              >
                                Clear all
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowIntegrationDraftsMenu(false)}
                              aria-label="Close drafts menu"
                              className="p-1 rounded-md text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        <div className="flex-1 overflow-y-auto divide-y divide-[#d0d7de] dark:divide-[#30363d]">
                          {integrationSharkDrafts.length === 0 ? (
                            <div className="p-8 text-center text-xs sm:text-sm text-[#656d76] dark:text-[#8b949e]">
                              No saved drafts. Entries automatically move here when you close Ask Nerve Shark or leave the tab.
                            </div>
                          ) : (
                            integrationSharkDrafts.map((draft) => (
                              <div key={draft.id} className="p-4 space-y-2.5 text-xs">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-sm text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1.5">
                                    <PenLine className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                    <span>Nerve Shark</span>
                                    {draft.messages.length > 0 && (
                                      <span className="text-[11px] font-mono font-normal text-[#656d76] dark:text-[#8b949e]">
                                        · {draft.messages.length} entr
                                        {draft.messages.length === 1 ? 'y' : 'ies'}
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-mono text-[11px] text-[#656d76] dark:text-[#8b949e]">
                                    {draft.savedAt}
                                  </span>
                                </div>

                                {draft.messages.length > 0 && (
                                  <div className="space-y-1.5 max-h-44 overflow-y-auto rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117] p-2.5">
                                    {draft.messages.map((entry, idx) => (
                                      <div
                                        key={entry.id || `${draft.id}-m-${idx}`}
                                        className="text-xs leading-relaxed text-[#1f2328] dark:text-[#e6edf3]"
                                      >
                                        <span className="font-semibold text-[#656d76] dark:text-[#8b949e] mr-1.5">
                                          {entry.role === 'assistant' ? 'Nerve Shark:' : 'You:'}
                                        </span>
                                        <span className="whitespace-pre-wrap break-words">
                                          {entry.text}
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {draft.unsentText && (
                                  <div className="rounded-md border border-blue-500/30 bg-blue-50/50 dark:bg-blue-950/30 px-2.5 py-2 text-xs text-[#1f2328] dark:text-[#e6edf3] whitespace-pre-wrap break-words">
                                    <span className="font-semibold text-blue-600 dark:text-blue-400 mr-1.5">
                                      Unsent draft:
                                    </span>
                                    {draft.unsentText}
                                  </div>
                                )}

                                <div className="flex justify-end gap-2 pt-0.5">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setIntegrationSharkDrafts((prev) =>
                                        prev.filter((d) => d.id !== draft.id)
                                      )
                                    }
                                    className="px-2.5 py-1 rounded-md text-xs font-medium border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] text-[#656d76] hover:text-red-500 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (draft.messages.length > 0) {
                                        integrationSharkMsgsRef.current = [
                                          ...integrationSharkMsgsRef.current,
                                          ...draft.messages,
                                        ];
                                        setIntegrationSharkMessages((prev) => [
                                          ...prev,
                                          ...draft.messages,
                                        ]);
                                      }
                                      if (draft.unsentText) {
                                        integrationSharkInputRef.current = draft.unsentText;
                                        setIntegrationSharkInput(draft.unsentText);
                                      }
                                      setIntegrationSharkDrafts((prev) =>
                                        prev.filter((d) => d.id !== draft.id)
                                      );
                                      setShowIntegrationDraftsMenu(false);
                                    }}
                                    className="px-3 py-1 rounded-md text-xs font-semibold bg-blue-600 text-white hover:bg-blue-500 cursor-pointer"
                                  >
                                    Resume
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>,
                    document.body
                  )}
              </div>

              {integrationSharkMessages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    handleCancelIntegrationShark();
                    integrationSharkMsgsRef.current = [];
                    setIntegrationSharkMessages([]);
                    setEditingIntegrationMsgId(null);
                    setEditingIntegrationMsgText('');
                  }}
                  title="Delete all entries and start fresh"
                  className="px-2.5 py-1 text-xs font-medium text-[#656d76] dark:text-[#8b949e] hover:text-red-600 dark:hover:text-red-400 border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear All</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  archiveAndClearIntegrationShark();
                  setActiveIntegrationTab('overview');
                }}
                title="Close Ask Nerve Shark (moves entries to Drafts)"
                aria-label="Close Ask Nerve Shark"
                className="px-2.5 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:text-red-600 dark:hover:text-red-400 border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <X className="w-3.5 h-3.5" />
                <span>Close</span>
              </button>
            </div>
          </div>

          <div className="flex-1 p-4 sm:p-6 space-y-3.5 overflow-y-auto max-h-[460px]">
            {integrationSharkMessages.length === 0 ? (
              <div className="max-w-xl mx-auto py-8 space-y-5">
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2">
                    <PenLine className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    <h3 className="text-base font-bold text-[#1f2328] dark:text-[#e6edf3]">
                      How can Nerve Shark help with your integration?
                    </h3>
                  </div>
                  <p className="text-xs sm:text-sm text-[#656d76] dark:text-[#8b949e] leading-relaxed">
                    Ask plain-English questions about Live/Test API keys, live HTTP/TLS &amp; security probes, multi-scope /bug incidents, SSH keys, webhooks, or SDKs.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    'How do I connect my app with a Live API key?',
                    'How do I run a live security audit or HTTP probe via API?',
                    'How do I verify my Vercel deployment and Gemini API?',
                    'Show me a multi-scope /bug incident payload',
                  ].map((starter) => (
                    <button
                      key={starter}
                      type="button"
                      onClick={() => void handleSendIntegrationShark(undefined, starter)}
                      className="text-left px-3 py-2.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] hover:border-blue-500 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] transition-colors cursor-pointer"
                    >
                      {starter}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              integrationSharkMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`rounded-lg border p-3.5 space-y-2.5 max-w-2xl ${
                    msg.role === 'user'
                      ? 'ml-auto border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-[#13233a]'
                      : 'border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22]'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs text-[#656d76] dark:text-[#8b949e] gap-2">
                    <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1.5">
                      {msg.role === 'assistant' && (
                        <PenLine className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                      )}
                      <span>{msg.role === 'assistant' ? 'Nerve Shark' : 'You'}</span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[11px]">
                        {msg.timestamp}
                        {msg.edited ? ' · edited' : ''}
                      </span>
                      {msg.role === 'user' && (
                        <button
                          type="button"
                          title="Edit question"
                          aria-label="Edit question"
                          onClick={() => {
                            setEditingIntegrationMsgId(msg.id);
                            setEditingIntegrationMsgText(msg.text);
                          }}
                          className="p-0.5 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {editingIntegrationMsgId === msg.id && msg.role === 'user' ? (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={editingIntegrationMsgText}
                        onChange={(e) => setEditingIntegrationMsgText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setEditingIntegrationMsgId(null);
                            setEditingIntegrationMsgText('');
                          }
                        }}
                        className="w-full px-3 py-2 text-xs sm:text-sm rounded-md border border-blue-500 bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none"
                        autoFocus
                      />
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingIntegrationMsgId(null);
                            setEditingIntegrationMsgText('');
                          }}
                          className="px-2.5 py-1 rounded-md text-xs border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={!editingIntegrationMsgText.trim()}
                          onClick={() => {
                            const trimmed = editingIntegrationMsgText.trim();
                            if (!trimmed) return;
                            setIntegrationSharkMessages((prev) =>
                              prev.map((item) =>
                                item.id === msg.id
                                  ? { ...item, text: trimmed, edited: true }
                                  : item
                              )
                            );
                            setEditingIntegrationMsgId(null);
                            setEditingIntegrationMsgText('');
                          }}
                          className="px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  ) : msg.role === 'assistant' ? (
                    <MessageContentWithEditableCode
                      text={msg.text}
                      onUpdateText={(nextText) =>
                        setIntegrationSharkMessages((prev) =>
                          prev.map((item) =>
                            item.id === msg.id ? { ...item, text: nextText } : item
                          )
                        )
                      }
                    />
                  ) : (
                    <p className="text-xs sm:text-sm text-[#1f2328] dark:text-[#e6edf3] leading-relaxed whitespace-pre-wrap">
                      {msg.text}
                    </p>
                  )}

                  {msg.suggestedPatch && (
                    <EditableCodeBlock
                      code={msg.suggestedPatch}
                      onSave={(nextCode) =>
                        setIntegrationSharkMessages((prev) =>
                          prev.map((item) =>
                            item.id === msg.id
                              ? { ...item, suggestedPatch: nextCode }
                              : item
                          )
                        )
                      }
                    />
                  )}

                  {msg.role === 'assistant' &&
                    msg.suggestedFollowUps &&
                    msg.suggestedFollowUps.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {msg.suggestedFollowUps.map((followUp) => (
                          <button
                            key={followUp}
                            type="button"
                            disabled={isIntegrationSharkThinking}
                            onClick={() => void handleSendIntegrationShark(undefined, followUp)}
                            className="px-2.5 py-1 rounded-md text-[11px] font-medium text-left break-words max-w-full border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            {followUp}
                          </button>
                        ))}
                      </div>
                    )}
                </div>
              ))
            )}

            {isIntegrationSharkThinking && (
              <div className="rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] p-3.5 max-w-md flex items-center justify-between gap-3 text-xs text-[#656d76] dark:text-[#8b949e]">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                  <span>Nerve Shark is thinking...</span>
                </div>
                <button
                  type="button"
                  onClick={handleCancelIntegrationShark}
                  className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => void handleSendIntegrationShark(e)}
            className="p-3.5 border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center gap-2"
          >
            <input
              type="text"
              value={integrationSharkInput}
              onChange={(e) => setIntegrationSharkInput(e.target.value)}
              placeholder="Ask Nerve Shark about API keys, SSH keys, webhooks, or SDKs... (/clear to reset)"
              className="flex-1 min-w-0 px-3.5 py-2 text-xs sm:text-sm rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] placeholder:text-[#656d76] dark:placeholder:text-[#8b949e] focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
            {isIntegrationSharkThinking ? (
              <button
                type="button"
                onClick={handleCancelIntegrationShark}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!integrationSharkInput.trim()}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Ask</span>
              </button>
            )}
          </form>
        </div>
      )}
    </div>
  );
};
