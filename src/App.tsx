import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import {
  ShieldAlert,
  Lock,
  UserPlus,
  Terminal,
  Code2,
  Send,
  GitPullRequest,
  Sun,
  Moon,
  FolderGit2,
  SlidersHorizontal,
  X,
  PanelRightClose,
  PanelRightOpen,
  Wifi,
  WifiOff,
  RefreshCw,
  LogIn,
  LogOut,
  Plus,
  Search,
  AlertTriangle,
  GitCommit,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  Folder,
  FolderOpen,
  FileCode,
  Bell,
  Menu,
  Mail,
  KeyRound,
  Smartphone,
  CheckCircle2,
  Share2,
  Check,
  Trash2,
  Edit3,
  Cpu,
  Layers,
  Grid,
  RotateCcw,
  Smile,
  Download,
  Globe,
  Shield,
  FileText,
  Users,
  MessageSquare,
  PenLine,
  Bookmark,
  History,
  Play,
  Copy,
  ExternalLink,
  Star,
  MoreHorizontal,
  Columns2,
  ArrowLeftRight,
  Maximize2,
  Minimize2,
  User as UserIcon,
} from 'lucide-react';
import {
  DeveloperPeer,
  ChatMessage,
  ChatReaction,
  RepositoryContext,
  IncidentTicket,
  searchChatMessages,
} from './data/mockWorkspaceData';
import {
  IncidentWorkflowReport,
  IncidentIssueCategory,
  isIncidentResolvedStatus,
  getIncidentCategoryLabel,
  getIncidentTargetLabel,
} from './data/incidentReports';
const IncidentWorkflowView = lazy(() =>
  import('./components/IncidentWorkflowView').then((m) => ({ default: m.IncidentWorkflowView }))
);
const Integration = lazy(() =>
  import('./components/Integration').then((m) => ({ default: m.Integration }))
);
const LegalDocumentView = lazy(() =>
  import('./components/LegalDocumentView').then((m) => ({ default: m.LegalDocumentView }))
);
const ConnectedEmailUsersModal = lazy(() =>
  import('./components/ConnectedEmailUsersModal').then((m) => ({ default: m.ConnectedEmailUsersModal }))
);
const UserProfileModal = lazy(() =>
  import('./components/UserProfileModal').then((m) => ({ default: m.UserProfileModal }))
);
import { EditableCodeBlock, MessageContentWithEditableCode } from './components/EditableCodeBlock';
import { ChamberedWorkflowViewport } from './components/ChamberedWorkflowViewport';
import { useP2PEngine, SignalingTransportMode } from './hooks/useP2PEngine';
import {
  getOfflineQueue,
  enqueueOfflineAction,
  clearOfflineQueue,
  QueuedOfflineAction,
} from './utils/offlineQueue';
import {
  detectCodeLanguage,
  renderSyntaxHighlightedLine,
} from './utils/syntaxHighlighter';
import {
  renderAnsiFormattedLog,
  ANSI_COLOR_SCHEMES,
  AnsiColorSchemeId,
} from './utils/ansiParser';
import { evaluateClientTerminalCommand } from './utils/terminalEvaluator';
import {
  analyzeTerminalExecutionOutput,
  TerminalExecutionAnalysis,
  TerminalContinuousRun,
  isRepoFocusedTerminalCommand,
  formatTerminalAnalysisAsText,
  isGenuineTerminalErrorLine,
  isLikelyHtmlPayloadBlock,
} from './utils/terminalOutputAnalyzer';
import { useWorkspacePersistence } from './hooks/useWorkspacePersistence';
import { setEnvEncodedStorage, getEnvEncodedStorage } from './utils/securityEncoding';
import { copyTextToClipboard } from './utils/clipboard';
import {
  auth,
  githubProvider,
  GithubAuthProvider,
  signInWithPopup,
  signInWithGoogleForGmail,
  getCachedGmailAccessToken,
  setCachedGmailAccessToken,
  getCachedGitHubAccessToken,
  setCachedGitHubAccessToken,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signOut,
  onAuthStateChanged,
  User,
  NerveUserProfile,
  fetchUserProfileFromFirestore,
  saveUserProfileToFirestore,
  syncAuthenticatedUserAndPeers,
  addRealGitHubPeerToFirestore,
  updateGitHubPeerFollowInFirestore,
  deleteGitHubPeerFromFirestore,
  formatAuthErrorMessage,
} from './firebase';

type ActiveTab = 'workspace' | 'incidents' | 'integration' | 'privacy' | 'terms';
type AuthModalMode = 'signin' | 'signup' | 'forgot';
type SignUpStep = 'credentials' | 'verify_code';
type ForgotPasswordStep = 'request' | 'verify_reset';

const generateTicketNumber = (): number => {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return 1000 + (arr[0] % 9000);
  }
  return 1000 + (Date.now() % 9000);
};

const generateRandomHex = (byteLength = 4): string => {
  const bytes = new Uint8Array(byteLength);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Date.now().toString(16);
};

const resolveTabFromLocation = (): ActiveTab => {
  if (typeof window === 'undefined') return 'workspace';
  const path = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const hash = window.location.hash.toLowerCase().replace(/^#\/?/, '');
  if (path === '/privacy' || path === '/privacy-policy' || hash === 'privacy' || hash === 'privacy-policy') {
    return 'privacy';
  }
  if (path === '/terms' || path === '/terms-and-conditions' || hash === 'terms' || hash === 'terms-and-conditions') {
    return 'terms';
  }
  if (path === '/incidents' || hash === 'incidents') {
    return 'incidents';
  }
  if (path === '/integration' || hash === 'integration') {
    return 'integration';
  }
  return 'workspace';
};

const TAB_PATH_MAP: Record<ActiveTab, string> = {
  workspace: '/',
  incidents: '/incidents',
  integration: '/integration',
  privacy: '/privacy',
  terms: '/terms',
};

export type TerminalSubTabKey = 'build' | 'logs';
export type TerminalSplitDirection = 'none' | 'vertical' | 'horizontal' | 'grid';

export interface TerminalMacro {
  id: string;
  label: string;
  shortcut: string;
  command: string;
}

export interface TerminalSessionTab {
  id: TerminalSubTabKey;
  label: string;
  logs: string[];
  input: string;
  isRunning: boolean;
  lastExitCode?: number | null;
  lastCommand?: string;
}

export interface TerminalTask {
  id: string;
  name: string;
  pid: number;
  status: 'running' | 'idle' | 'success' | 'error';
  startTime: string;
}

export interface TerminalWorkspaceInstance {
  id: string;
  name: string;
  isDeletable: boolean;
  activeSubTab: TerminalSubTabKey;
  secondarySubTab: TerminalSubTabKey;
  splitDirection: TerminalSplitDirection;
  subTabs: Record<TerminalSubTabKey, TerminalSessionTab>;
  cwd?: string;
  history?: string[];
  tasks?: TerminalTask[];
  status?: 'idle' | 'running' | 'success' | 'error';
}

const DEFAULT_TERMINAL_MACROS: TerminalMacro[] = [
  {
    id: 'macro-build-test',
    label: 'Build & Test',
    shortcut: 'Alt+B',
    command: 'npm run build && npm test',
  },
  {
    id: 'macro-quick-test',
    label: 'Run Suite',
    shortcut: 'Alt+T',
    command: 'npm test',
  },
  {
    id: 'macro-git-status',
    label: 'Git Status',
    shortcut: 'Alt+S',
    command: 'git status',
  },
];

function formatKeyboardEventShortcut(e: KeyboardEvent | React.KeyboardEvent): string {
  const mods: string[] = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');

  const rawKey = e.key;
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(rawKey)) {
    return mods.join('+');
  }
  const normalizedKey = rawKey.length === 1 ? rawKey.toUpperCase() : rawKey;
  return [...mods, normalizedKey].join('+');
}

function createTerminalSubTabs(initialLogs?: string[]): Record<TerminalSubTabKey, TerminalSessionTab> {
  const cleanedInitial = Array.isArray(initialLogs)
    ? initialLogs.filter(
        (l) =>
          typeof l === 'string' &&
          !l.includes('Nerve Codespace Terminal Ready') &&
          !l.includes('Ready]') &&
          !l.includes('Full Codespace session initialized')
      )
    : [];

  return {
    build: {
      id: 'build',
      label: 'Build',
      logs: cleanedInitial,
      input: '',
      isRunning: false,
      lastExitCode: null,
      lastCommand: undefined,
    },
    logs: {
      id: 'logs',
      label: 'Logs',
      logs: [],
      input: '',
      isRunning: false,
      lastExitCode: null,
      lastCommand: undefined,
    },
  };
}

function isHtmlTagOnlyLine(line: string): boolean {
  return (
    /^<\/?(?:!doctype|html|head|body|meta|link|title|script|style|div|span|p|section|main|header|footer|ul|ol|li|pre|code|h[1-6]|br|hr)\b[^>]*>?$/i.test(
      line
    ) ||
    /^<\/[a-z][a-z0-9]*>$/i.test(line)
  );
}

function classifyTerminalCommandRoute(cmd: string): TerminalSubTabKey {
  const parts = cmd
    .split('&&')
    .map((p) => p.trim().toLowerCase())
    .filter(Boolean);

  for (const part of parts) {
    if (
      /^(npm\s+(test|run\s+(build|test|lint|typecheck))|pnpm\s+(test|build|run\s+(build|test|lint))|yarn\s+(test|build)|vitest\b|jest\b|tsc\b|gh\s+run\b|ci\s+status\b)/i.test(
        part
      )
    ) {
      return 'build';
    }
  }
  return 'logs';
}

function deriveBuildSubTabSummary(buildSession: TerminalSessionTab): {
  status: 'Running' | 'Passing' | 'Failing' | 'Idle';
  label: string;
  detail: string;
} {
  if (buildSession.isRunning) {
    return {
      status: 'Running',
      label: 'BUILDING',
      detail: 'Executing build & test pipeline...',
    };
  }

  const allRawLines = buildSession.logs
    .flatMap((block) => (typeof block === 'string' ? block : String(block || '')).split('\n'))
    .map((line) => line.replace(/\x1b\[[0-9;]*m/g, '').trim())
    .filter(Boolean);

  const promptLine = [...allRawLines]
    .reverse()
    .find((line) => line.startsWith('codespace@') || line.startsWith('PS C:\\'));

  const flatLines = allRawLines.filter(
    (line) => !line.startsWith('codespace@') && !line.startsWith('PS C:\\')
  );

  if (flatLines.length === 0) {
    return {
      status: 'Idle',
      label: 'IDLE',
      detail: 'No build output in this terminal yet',
    };
  }

  const latestBlockRaw = buildSession.logs[buildSession.logs.length - 1] || '';
  const latestBlockClean = latestBlockRaw.replace(/\x1b\[[0-9;]*m/g, '');
  const meaningfulLines = flatLines.filter((line) => !isHtmlTagOnlyLine(line));
  const rawLastLine = flatLines[flatLines.length - 1];
  const looksLikeHtmlResponse =
    /<!doctype\s+html|<html[\s>]|<\/html>|<p\s+class=|<\/script>/i.test(latestBlockClean);

  const inferredCommand =
    buildSession.lastCommand ||
    (promptLine ? promptLine.replace(/^codespace@[^:]+:\$\s*|^PS C:\\[^>]+>\s*/i, '').trim() : '');

  const summaryDetail =
    meaningfulLines.length > 0
      ? meaningfulLines[meaningfulLines.length - 1]
      : looksLikeHtmlResponse
      ? inferredCommand
        ? `${inferredCommand} (HTML response received)`
        : 'HTML response received'
      : rawLastLine;

  if (typeof buildSession.lastExitCode === 'number') {
    if (buildSession.lastExitCode !== 0) {
      const errorDetail =
        looksLikeHtmlResponse && inferredCommand
          ? `${inferredCommand} failed (exit ${buildSession.lastExitCode})`
          : summaryDetail;
      return {
        status: 'Failing',
        label: 'FAILURE',
        detail: errorDetail,
      };
    }
    const passDetail =
      looksLikeHtmlResponse && inferredCommand
        ? `${inferredCommand} completed (200 / exit 0)`
        : summaryDetail;
    return {
      status: 'Passing',
      label: 'SUCCESS',
      detail: passDetail,
    };
  }

  // Fallback for legacy persisted logs without explicit lastExitCode:
  // never treat arbitrary words inside fetched HTML documents as build failures.
  const hasExplicitFailure = looksLikeHtmlResponse
    ? /^(curl:|Invoke-WebRequest\s*:|urllib\.error\.|Error:\s+Live execution backend|HTTP\/[0-9.]+\s+[45]\d\d\b)/im.test(
        latestBlockClean
      ) || latestBlockRaw.includes('\x1b[31m')
    : /\b(FAIL|FAILED|ERR!|Error:|Exception|Command failed|exit code [1-9])\b/i.test(
        latestBlockClean
      ) || latestBlockRaw.includes('\x1b[31m');

  if (hasExplicitFailure) {
    return {
      status: 'Failing',
      label: 'FAILURE',
      detail: looksLikeHtmlResponse
        ? inferredCommand
          ? `${inferredCommand} returned an error`
          : 'Request returned an error'
        : summaryDetail,
    };
  }

  return {
    status: 'Passing',
    label: 'SUCCESS',
    detail: looksLikeHtmlResponse
      ? inferredCommand
        ? `${inferredCommand} completed`
        : 'Response received'
      : summaryDetail,
  };
}

function deriveTerminalInstanceSummary(inst: TerminalWorkspaceInstance): {
  status: 'Running' | 'Passing' | 'Failing' | 'Idle';
  label: string;
  detail: string;
} {
  const activeSession = inst.subTabs[inst.activeSubTab];
  const activeSummary = deriveBuildSubTabSummary(activeSession);
  if (activeSummary.status !== 'Idle') {
    return activeSummary;
  }
  const fallbackSession =
    inst.activeSubTab === 'build' ? inst.subTabs.logs : inst.subTabs.build;
  return deriveBuildSubTabSummary(fallbackSession);
}

export interface FileExplorerTreeNode {
  name: string;
  fullPath: string;
  type: 'folder' | 'file';
  children?: FileExplorerTreeNode[];
}

function buildRepositoryFileTree(filePaths: string[]): FileExplorerTreeNode[] {
  const rootNodes: FileExplorerTreeNode[] = [];

  const sortedPaths = [...filePaths].sort((a, b) => a.localeCompare(b));
  for (const rawPath of sortedPaths) {
    const parts = rawPath.split('/').filter(Boolean);
    let currentLevel = rootNodes;
    let accumulatedPath = '';

    parts.forEach((segment, idx) => {
      accumulatedPath = accumulatedPath ? `${accumulatedPath}/${segment}` : segment;
      const isFile = idx === parts.length - 1;

      if (isFile) {
        currentLevel.push({
          name: segment,
          fullPath: rawPath,
          type: 'file',
        });
      } else {
        let folderNode = currentLevel.find(
          (n) => n.type === 'folder' && n.name === segment
        );
        if (!folderNode) {
          folderNode = {
            name: segment,
            fullPath: accumulatedPath,
            type: 'folder',
            children: [],
          };
          currentLevel.push(folderNode);
        }
        currentLevel = folderNode.children!;
      }
    });
  }

  // Sort folders first, then files alphabetically at each level
  const sortTree = (nodes: FileExplorerTreeNode[]): FileExplorerTreeNode[] =>
    nodes
      .sort((a, b) => {
        if (a.type !== b.type) return a.type === 'folder' ? -1 : 1;
        return a.name.localeCompare(b.name);
      })
      .map((node) =>
        node.children ? { ...node, children: sortTree(node.children) } : node
      );

  return sortTree(rootNodes);
}

interface VerifiedEmailSession {
  uid: string;
  email: string;
  displayName: string;
}

const LOCAL_AUTH_SESSION_KEY = 'nerve_verified_email_session_v1';
const LOCAL_INTEGRATION_SESSION_KEY = 'nerve_integration_verified_email_v1';
const SESSION_INTEGRATION_REAUTH_KEY = 'nerve_integration_requires_reauth_v1';

export default function App() {
  const [activeTab, setActiveTabState] = useState<ActiveTab>(() => resolveTabFromLocation());
  const [isDark, setIsDark] = useState<boolean>(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState<boolean>(false);
  const [showConnectedUsersModal, setShowConnectedUsersModal] = useState<boolean>(false);
  const [connectedUsersLookupEmail, setConnectedUsersLookupEmail] = useState<string>('');

  const [integrationVerifiedEmail, setIntegrationVerifiedEmail] = useState<string>('');
  const [requiresIntegrationReauth, setRequiresIntegrationReauth] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SESSION_INTEGRATION_REAUTH_KEY) === '1';
    } catch {
      return false;
    }
  });
  const wasOnIntegrationRef = useRef<boolean>(false);
  const integrationUnlockedSessionRef = useRef<boolean>(false);
  const integrationVerifiedEmailRef = useRef<string>('');

  const updateRequiresIntegrationReauth = (next: boolean) => {
    setRequiresIntegrationReauth(next);
    try {
      if (next) {
        sessionStorage.setItem(SESSION_INTEGRATION_REAUTH_KEY, '1');
      } else {
        sessionStorage.removeItem(SESSION_INTEGRATION_REAUTH_KEY);
      }
    } catch {
      // Ignore storage error
    }
  };

  // Clear any legacy persisted Integration unlock key on mount so reloads always require Unlock Session
  useEffect(() => {
    try {
      localStorage.removeItem(LOCAL_INTEGRATION_SESSION_KEY);
    } catch {
      // Ignore storage error
    }
  }, []);

  const saveIntegrationVerifiedEmail = (email: string) => {
    integrationVerifiedEmailRef.current = email;
    setIntegrationVerifiedEmail(email);
    if (email) {
      integrationUnlockedSessionRef.current = true;
      updateRequiresIntegrationReauth(true);
    }
    try {
      localStorage.removeItem(LOCAL_INTEGRATION_SESSION_KEY);
    } catch {
      // Ignore storage error
    }
  };

  const setActiveTab = (tab: ActiveTab) => {
    setActiveTabState(tab);
    if (typeof window !== 'undefined') {
      const targetPath = TAB_PATH_MAP[tab] || '/';
      if (window.location.pathname !== targetPath) {
        window.history.pushState({ tab }, '', targetPath);
      }
      if (tab === 'privacy' || tab === 'terms') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  useEffect(() => {
    const handlePopState = () => {
      setActiveTabState(resolveTabFromLocation());
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Firebase Auth + Verified Email/Password Session State
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [emailSession, setEmailSession] = useState<VerifiedEmailSession | null>(() => {
    try {
      const raw = localStorage.getItem(LOCAL_AUTH_SESSION_KEY);
      return raw ? (JSON.parse(raw) as VerifiedEmailSession) : null;
    } catch {
      return null;
    }
  });

  // Auth Modal State (Sign In, Sign Up with Activation, Forgotten Password Reset, & OAuth)
  const [showAuthModal, setShowAuthModal] = useState<boolean>(false);
  const [authModalMode, setAuthModalMode] = useState<AuthModalMode>('signin');
  const [signUpStep, setSignUpStep] = useState<SignUpStep>('credentials');
  const [forgotPasswordStep, setForgotPasswordStep] = useState<ForgotPasswordStep>('request');
  const [authEmail, setAuthEmail] = useState<string>('');
  const [authPassword, setAuthPassword] = useState<string>('');
  const [authDeliveryChannel, setAuthDeliveryChannel] = useState<'email' | 'sms'>('email');
  const [authPhone, setAuthPhone] = useState<string>('');
  const [activationCodeInput, setActivationCodeInput] = useState<string>('');
  const [resetCodeInput, setResetCodeInput] = useState<string>('');
  const [resetNewPassword, setResetNewPassword] = useState<string>('');
  const [resetConfirmPassword, setResetConfirmPassword] = useState<string>('');
  const [dispatchedNotice, setDispatchedNotice] = useState<string>('');
  const [authSuccessNotice, setAuthSuccessNotice] = useState<string>('');
  const [authError, setAuthError] = useState<string>('');
  const [isSubmittingAuth, setIsSubmittingAuth] = useState<boolean>(false);

  // Auto-dismiss auth warnings & popup notices after 6 seconds
  useEffect(() => {
    if (!authError) return;
    const timer = setTimeout(() => setAuthError(''), 6000);
    return () => clearTimeout(timer);
  }, [authError]);

  useEffect(() => {
    if (!authSuccessNotice) return;
    const timer = setTimeout(() => setAuthSuccessNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [authSuccessNotice]);

  useEffect(() => {
    if (!dispatchedNotice) return;
    const timer = setTimeout(() => setDispatchedNotice(''), 6000);
    return () => clearTimeout(timer);
  }, [dispatchedNotice]);

  // User Profile Setup Modal & Persisted Profile State
  const [showProfileModal, setShowProfileModal] = useState<boolean>(false);
  const [userProfile, setUserProfile] = useState<NerveUserProfile | null>(null);

  const [newPeerGithubHandle, setNewPeerGithubHandle] = useState<string>('');
  const [isAddingPeer, setIsAddingPeer] = useState<boolean>(false);
  const [peerAddError, setPeerAddError] = useState<string>('');
  useEffect(() => {
    if (!peerAddError) return;
    const timer = setTimeout(() => setPeerAddError(''), 6000);
    return () => clearTimeout(timer);
  }, [peerAddError]);

  // GitHub Search (Repositories & Peers) State
  const [githubSearchQuery, setGithubSearchQuery] = useState<string>('');
  const [repoListFilterQuery, setRepoListFilterQuery] = useState<string>('');
  const [githubSearchType, setGithubSearchType] = useState<'all' | 'repositories' | 'users'>('all');
  const [isSearchingGitHub, setIsSearchingGitHub] = useState<boolean>(false);
  const [showSearchDropdown, setShowSearchDropdown] = useState<boolean>(false);
  const [githubSearchResults, setGithubSearchResults] = useState<{
    repositories: Array<{
      fullName: string;
      description: string;
      defaultBranch: string;
      stars: number;
      language: string;
      openIssues: number;
    }>;
    users: Array<{
      login: string;
      name: string;
      avatarUrl: string;
      bio: string;
      organization: string;
      publicRepos: number;
    }>;
  }>({ repositories: [], users: [] });

  type GitHubSearchHistoryEntry = {
    query: string;
    type: 'all' | 'repositories' | 'users';
    isDeveloperQuery: boolean;
    matchedUserLogins: string[];
    timestamp: string;
  };

  const GITHUB_SEARCH_HISTORY_STORAGE_KEY = 'nerve_github_search_history_v1';
  const [githubSearchHistory, setGithubSearchHistory] = useState<GitHubSearchHistoryEntry[]>(() => {
    try {
      const raw = localStorage.getItem(GITHUB_SEARCH_HISTORY_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter(
          (item: any) =>
            item && typeof item.query === 'string' && item.query.trim().length > 0
        )
        .map((item: any) => ({
          query: String(item.query).trim(),
          type:
            item.type === 'repositories' || item.type === 'users' || item.type === 'all'
              ? item.type
              : 'all',
          isDeveloperQuery: Boolean(item.isDeveloperQuery),
          matchedUserLogins: Array.isArray(item.matchedUserLogins)
            ? item.matchedUserLogins.map((u: any) => String(u).toLowerCase())
            : [],
          timestamp: typeof item.timestamp === 'string' ? item.timestamp : new Date().toISOString(),
        }))
        .slice(0, 10);
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(GITHUB_SEARCH_HISTORY_STORAGE_KEY, JSON.stringify(githubSearchHistory));
    } catch {
      // Ignore storage quota errors
    }
  }, [githubSearchHistory]);

  // Workspace Dashboard Section State
  const [showWorkspaceDashboard, setShowWorkspaceDashboard] = useState<boolean>(true);
  const [workspaceDashboardTab, setWorkspaceDashboardTab] = useState<'contributors' | 'prs'>(
    'contributors'
  );

  // CI/CD Failing Build Toast & Desktop Notification State
  const [ciFailureToasts, setCiFailureToasts] = useState<
    Array<{
      id: string;
      repo: string;
      branch: string;
      commit: string;
      workflow: string;
      reason: string;
      timestamp: string;
    }>
  >([]);
  const [desktopNotifPermission, setDesktopNotifPermission] = useState<string>(() => {
    try {
      return typeof window !== 'undefined' && 'Notification' in window
        ? Notification.permission
        : 'unsupported';
    } catch {
      return 'unsupported';
    }
  });
  const prevCiStatusMapRef = useRef<Record<string, 'Passing' | 'Failing' | 'Running'>>({});

  // Passive Network Observer State (Automatically observes live network phases)
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [offlineQueue, setOfflineQueue] = useState<QueuedOfflineAction[]>(() =>
    getOfflineQueue()
  );
  const [isSyncingQueue, setIsSyncingQueue] = useState<boolean>(false);
  const [networkLatency, setNetworkLatency] = useState<number | null>(null);
  const [networkSignalQuality, setNetworkSignalQuality] = useState<
    'strong' | 'moderate' | 'slow' | 'offline'
  >(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'strong');
  const [networkPhase, setNetworkPhase] = useState<
    'online' | 'slow' | 'reconnecting' | 'offline'
  >(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'online');
  const probeLiveNetworkRef = useRef<(() => Promise<void>) | null>(null);
  const consecutiveNetFailuresRef = useRef<number>(0);

  // Active file path copy feedback & per-repo local star toggle + live GitHub metadata cache
  const [copiedFilePathFeedback, setCopiedFilePathFeedback] = useState<boolean>(false);
  const copiedFilePathTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [starredRepos, setStarredRepos] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('nerve_starred_repos_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const sanitized: Record<string, boolean> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (typeof k === 'string' && typeof v === 'boolean') {
              sanitized[k] = v;
            }
          }
          return sanitized;
        }
      }
    } catch {
      // Ignore storage error
    }
    return {};
  });
  const repoStarsLastFetchedRef = useRef<Record<string, number>>({});

  useEffect(() => {
    try {
      localStorage.setItem('nerve_starred_repos_v1', JSON.stringify(starredRepos));
    } catch {
      // Ignore storage error
    }
  }, [starredRepos]);

  interface ChatDraftItem {
    id: string;
    channelKey: string;
    channelLabel: string;
    isShark: boolean;
    savedAt: string;
    unsentText: string;
    messages: ChatMessage[];
    preview: string;
  }

  // Real GitHub Peers & Repositories (Initialized as clean empty collections for real users)
  const [peers, setPeers] = useState<DeveloperPeer[]>([]);
  const [selectedPeerHandle, setSelectedPeerHandle] = useState<string>('');
  const [globalFocusSwitch, setGlobalFocusSwitch] = useState<boolean>(false);

  // Saved Chat Drafts (automatically populated when closing a tab or chatbox with active entries)
  const [chatDrafts, setChatDrafts] = useState<ChatDraftItem[]>(() => {
    try {
      const saved = localStorage.getItem('nerve_chat_drafts_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(
            (item: any): item is ChatDraftItem =>
              Boolean(
                item &&
                  typeof item === 'object' &&
                  typeof item.id === 'string' &&
                  typeof item.channelKey === 'string' &&
                  typeof item.channelLabel === 'string' &&
                  Array.isArray(item.messages)
              )
          );
        }
      }
    } catch {
      // Ignore storage error
    }
    return [];
  });
  const [showDraftsMenu, setShowDraftsMenu] = useState<boolean>(false);
  const [confirmClearChatAll, setConfirmClearChatAll] = useState<boolean>(false);

  // Messages & Repositories (If previous tab closed with entries, those were pushed to Drafts & chat resumes clean)
  const [messagesByPeer, setMessagesByPeer] = useState<Record<string, ChatMessage[]>>(() => {
    try {
      const wasArchivedOnTabClose = localStorage.getItem('nerve_tab_closed_archive_v1') === '1';
      if (wasArchivedOnTabClose) {
        localStorage.setItem('nerve_p2p_messages_by_peer_v1', '{}');
        return {};
      }
      const saved = localStorage.getItem('nerve_p2p_messages_by_peer_v1');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const sanitized: Record<string, ChatMessage[]> = {};
          for (const [peerKey, msgList] of Object.entries(parsed)) {
            if (typeof peerKey === 'string' && Array.isArray(msgList)) {
              sanitized[peerKey] = msgList.filter(
                (msg: any): msg is ChatMessage =>
                  Boolean(
                    msg &&
                      typeof msg === 'object' &&
                      typeof msg.id === 'string' &&
                      typeof msg.text === 'string'
                  )
              );
            }
          }
          return sanitized;
        }
      }
    } catch {
      // Ignore storage error
    }
    return {};
  });

  useEffect(() => {
    try {
      if (localStorage.getItem('nerve_tab_closed_archive_v1') === '1') {
        localStorage.removeItem('nerve_tab_closed_archive_v1');
      }
    } catch {
      // Ignore storage error
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('nerve_p2p_messages_by_peer_v1', JSON.stringify(messagesByPeer));
    } catch {
      // Ignore storage quota error
    }
  }, [messagesByPeer]);

  useEffect(() => {
    try {
      localStorage.setItem('nerve_chat_drafts_v1', JSON.stringify(chatDrafts));
    } catch {
      // Ignore storage quota error
    }
  }, [chatDrafts]);

  const messagesByPeerRef = useRef<Record<string, ChatMessage[]>>(messagesByPeer);
  const composerTextRef = useRef<string>('');
  const selectedPeerHandleRef = useRef<string>(selectedPeerHandle);
  const peersRef = useRef<DeveloperPeer[]>(peers);
  const tabArchivedAlreadyRef = useRef<boolean>(false);

  useEffect(() => {
    messagesByPeerRef.current = messagesByPeer;
  }, [messagesByPeer]);

  useEffect(() => {
    selectedPeerHandleRef.current = selectedPeerHandle;
    setConfirmClearChatAll(false);
  }, [selectedPeerHandle]);

  useEffect(() => {
    peersRef.current = peers;
  }, [peers]);

  // Auto-push active chatbox/message entries & unsent text to Drafts when user closes the browser tab completely
  useEffect(() => {
    const archiveTabEntriesToDrafts = () => {
      if (tabArchivedAlreadyRef.current) return;

      const currentMap = messagesByPeerRef.current || {};
      const activeHandle = selectedPeerHandleRef.current || '';
      const unsent = composerTextRef.current.trim();
      const channelKeys = new Set<string>(
        Object.keys(currentMap).filter((k) => Array.isArray(currentMap[k]) && currentMap[k].length > 0)
      );
      if (unsent) {
        channelKeys.add(activeHandle || 'nerve-shark');
      }

      if (channelKeys.size === 0) return;

      tabArchivedAlreadyRef.current = true;
      const savedAt = new Date().toLocaleTimeString();
      const newDrafts: ChatDraftItem[] = [];

      channelKeys.forEach((chKey) => {
        const msgs = currentMap[chKey] || [];
        const chUnsent = chKey === (activeHandle || 'nerve-shark') ? unsent : '';
        if (msgs.length === 0 && !chUnsent) return;

        const isShark = chKey === 'nerve-shark';
        const peerObj = peersRef.current.find((p) => p.handle === chKey);
        const channelLabel = isShark ? 'Nerve Shark' : peerObj ? `@${peerObj.handle}` : `@${chKey}`;
        const lastMsg = msgs[msgs.length - 1];
        const preview = chUnsent
          ? `Draft: ${chUnsent}`
          : lastMsg?.text
          ? lastMsg.text.slice(0, 90)
          : `${msgs.length} message(s)`;

        newDrafts.push({
          id: `draft-${Date.now()}-${chKey}`,
          channelKey: chKey,
          channelLabel,
          isShark,
          savedAt,
          unsentText: chUnsent,
          messages: msgs,
          preview,
        });
      });

      if (newDrafts.length > 0) {
        try {
          const existingRaw = localStorage.getItem('nerve_chat_drafts_v1');
          const existing: ChatDraftItem[] = existingRaw ? JSON.parse(existingRaw) : [];
          const merged = [...newDrafts, ...(Array.isArray(existing) ? existing : [])].slice(0, 25);
          localStorage.setItem('nerve_chat_drafts_v1', JSON.stringify(merged));
          localStorage.setItem('nerve_p2p_messages_by_peer_v1', '{}');
          localStorage.setItem('nerve_tab_closed_archive_v1', '1');
        } catch {
          // Ignore storage error on unload
        }
      }
    };

    const handlePageShow = () => {
      tabArchivedAlreadyRef.current = false;
    };

    window.addEventListener('pagehide', archiveTabEntriesToDrafts);
    window.addEventListener('beforeunload', archiveTabEntriesToDrafts);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pagehide', archiveTabEntriesToDrafts);
      window.removeEventListener('beforeunload', archiveTabEntriesToDrafts);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  const [activeReactionPickerMessageId, setActiveReactionPickerMessageId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editingMessageText, setEditingMessageText] = useState<string>('');
  const [confirmDeleteMessageId, setConfirmDeleteMessageId] = useState<string | null>(null);
  const [chatMessageSearchQuery, setChatMessageSearchQuery] = useState<string>('');
  const [p2pRoomId, setP2pRoomId] = useState<string>('nerve-core-room');
  const [p2pPassphrase, setP2pPassphrase] = useState<string>(() => {
    const existing = getEnvEncodedStorage('nerve_p2p_passphrase', '');
    if (existing) return existing;
    return `nerve-${generateRandomHex(12)}`;
  });

  useEffect(() => {
    setEnvEncodedStorage('nerve_p2p_passphrase', p2pPassphrase);
  }, [p2pPassphrase]);
  const [p2pTransportMode, setP2pTransportMode] = useState<SignalingTransportMode>('hybrid');

  // Auto-dismiss reaction picker on outside click or escape
  useEffect(() => {
    if (!activeReactionPickerMessageId) return;
    const handleDocumentClick = () => {
      setActiveReactionPickerMessageId(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActiveReactionPickerMessageId(null);
    };
    window.addEventListener('click', handleDocumentClick);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleDocumentClick);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeReactionPickerMessageId]);

  useEffect(() => {
    setChatMessageSearchQuery('');
  }, [selectedPeerHandle]);

  const [repositories, setRepositories] = useState<Record<string, RepositoryContext>>({});
  const [composerText, setComposerText] = useState<string>('');
  useEffect(() => {
    composerTextRef.current = composerText;
  }, [composerText]);
  const [isSharkThinking, setIsSharkThinking] = useState<boolean>(false);
  const sharkAbortControllerRef = useRef<AbortController | null>(null);
  const sharkRequestIdRef = useRef<number>(0);

  // Code & Codespace Drawer persisted via localStorage hook across browser refreshes
  const [isCodeDrawerOpen, setIsCodeDrawerOpen] = useState<boolean>(true);
  const [showTerminal, setShowTerminal] = useState<boolean>(true);
  const [showFileExplorer, setShowFileExplorer] = useState<boolean>(true);
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [terminalHistoryIndex, setTerminalHistoryIndex] = useState<number>(-1);
  const terminalDraftRef = useRef<string>('');
  const terminalSectionRef = useRef<HTMLDivElement | null>(null);
  const terminalInputRef = useRef<HTMLInputElement | null>(null);
  const chatComposerInputRef = useRef<HTMLInputElement | null>(null);
  const githubSearchInputRef = useRef<HTMLInputElement | null>(null);
  const githubSearchContainerRef = useRef<HTMLDivElement | null>(null);
  const [sharedFileFeedback, setSharedFileFeedback] = useState<boolean>(false);
  const [terminalExecutionAnalysis, setTerminalExecutionAnalysis] =
    useState<TerminalExecutionAnalysis | null>(null);
  const [executionContinuousRuns, setExecutionContinuousRuns] = useState<
    TerminalContinuousRun[]
  >([]);
  const [repoContinuousRuns, setRepoContinuousRuns] = useState<TerminalContinuousRun[]>([]);
  const [displayBoardMode, setDisplayBoardMode] = useState<'repo' | 'test' | 'split'>('repo');
  const [preSplitDisplayMode, setPreSplitDisplayMode] = useState<'repo' | 'test'>('repo');
  const [isDisplayBoardSwapped, setIsDisplayBoardSwapped] = useState<boolean>(false);
  const [isDisplayBoardExpandedAll, setIsDisplayBoardExpandedAll] = useState<boolean>(false);
  const [activeExecRunId, setActiveExecRunId] = useState<string | null>(null);
  const [activeRepoRunId, setActiveRepoRunId] = useState<string | null>(null);

  const {
    activeRepoKey,
    setActiveRepoKey,
    activeFilePath,
    setActiveFilePath,
    highlightedLine,
    setHighlightedLine,
    terminalLogs,
    setTerminalLogs,
    terminalCommandHistory,
    setTerminalCommandHistory,
    bookmarkedTerminalCommands,
    setBookmarkedTerminalCommands,
    patchApplied,
    setPatchApplied,
    keyEnvironment,
    setKeyEnvironment,
    liveApiKey,
    setLiveApiKey,
    testApiKey,
    setTestApiKey,
  } = useWorkspacePersistence();

  // Multi-Terminal Workspace Instances ('terminal', 't1', 't2', ...)
  // Separated from the static 'Codespace' indicator; each instance supports Build/Logs dropdown & Split Terminal
  const [terminalInstances, setTerminalInstances] = useState<TerminalWorkspaceInstance[]>(() => [
    {
      id: 'terminal-main',
      name: 'terminal',
      isDeletable: false,
      activeSubTab: 'build',
      secondarySubTab: 'logs',
      splitDirection: 'none',
      subTabs: createTerminalSubTabs(terminalLogs),
      cwd: 'workspace',
      history: [],
      tasks: [],
      status: 'idle',
    },
  ]);
  const [activeTerminalInstanceId, setActiveTerminalInstanceId] =
    useState<string>('terminal-main');
  const nextTerminalNumberRef = useRef<number>(1);

  // Split view state across multiple terminal instances (requires > 1 terminal)
  const [terminalSplitDirection, setTerminalSplitDirection] =
    useState<TerminalSplitDirection>('none');
  const [primarySplitInstanceId, setPrimarySplitInstanceId] =
    useState<string>('terminal-main');
  const [secondarySplitInstanceId, setSecondarySplitInstanceId] =
    useState<string>('');

  // Draggable split view resizer state
  const [verticalSplitRatio, setVerticalSplitRatio] = useState<number>(50); // percentage (15% to 85%)
  const [horizontalSplitHeight, setHorizontalSplitHeight] = useState<number>(140); // px
  const [isDraggingSplitter, setIsDraggingSplitter] = useState<'vertical' | 'horizontal' | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);

  // Side Session Summary Drawer & Real-Time Network System Metrics
  const [showSessionSummaryDrawer, setShowSessionSummaryDrawer] = useState<boolean>(false);
  const [networkMetrics, setNetworkMetrics] = useState<{ upKb: number; downKb: number }>({
    upKb: 0,
    downKb: 0,
  });

  // Dropdown states for selecting Build / Logs, Existing Terminals, Split Layout & Overflow Tools
  const [showSubTabDropdown, setShowSubTabDropdown] = useState<boolean>(false);
  const [showSecondarySubTabDropdown, setShowSecondarySubTabDropdown] = useState<boolean>(false);
  const [showPrimaryInstanceDropdown, setShowPrimaryInstanceDropdown] = useState<boolean>(false);
  const [showSecondaryInstanceDropdown, setShowSecondaryInstanceDropdown] = useState<boolean>(false);
  const [showTerminalsDropdown, setShowTerminalsDropdown] = useState<boolean>(false);
  const [showTerminalOverflowMenu, setShowTerminalOverflowMenu] = useState<boolean>(false);
  const [showSplitLayoutMenu, setShowSplitLayoutMenu] = useState<boolean>(false);
  const [showTerminalToolsMenu, setShowTerminalToolsMenu] = useState<boolean>(false);

  // Terminal Settings Menu (Macros + Appearance ANSI Color Schemes + Independent Terminal Output Theme)
  const [showTerminalSettings, setShowTerminalSettings] = useState<boolean>(false);
  const [terminalSettingsTab, setTerminalSettingsTab] = useState<'macros' | 'appearance'>('macros');
  const [showTerminalHistoryPanel, setShowTerminalHistoryPanel] = useState<boolean>(false);
  const [terminalHistoryPanelTab, setTerminalHistoryPanelTab] = useState<'history' | 'bookmarks'>('history');
  const [terminalHistorySearch, setTerminalHistorySearch] = useState<string>('');

  const handleToggleBookmarkCommand = (rawCmd: string) => {
    const cleanCmd = rawCmd.trim();
    if (!cleanCmd) return;
    setBookmarkedTerminalCommands((prev) =>
      prev.includes(cleanCmd)
        ? prev.filter((item) => item !== cleanCmd)
        : [cleanCmd, ...prev]
    );
  };
  const [ansiColorScheme, setAnsiColorScheme] = useState<AnsiColorSchemeId>(() => {
    try {
      const saved = localStorage.getItem('nerve_terminal_ansi_scheme_v1') as AnsiColorSchemeId | null;
      if (saved && ['vscode-dark', 'monokai', 'solarized', 'dracula', 'cyber-dark', 'nord'].includes(saved)) {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return 'cyber-dark';
  });
  const [terminalOutputTheme, setTerminalOutputTheme] = useState<'dark' | 'light'>(() => {
    try {
      const saved = localStorage.getItem('nerve_terminal_output_theme_v1');
      if (saved === 'light' || saved === 'dark') {
        return saved;
      }
    } catch {
      // Ignore storage error
    }
    return 'dark';
  });

  // Live Codespace Resource Usage Indicator (CPU % & Memory MB updating while process is actively running)
  const [codespaceProcessActive, setCodespaceProcessActive] = useState<boolean>(false);
  const [codespaceResourceMetrics, setCodespaceResourceMetrics] = useState<{
    cpuPercent: number;
    memoryMb: number;
  }>({
    cpuPercent: 0,
    memoryMb: 0,
  });
  const codespaceProcessTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [terminalMacros, setTerminalMacros] = useState<TerminalMacro[]>(() => {
    try {
      const raw = localStorage.getItem('nerve_terminal_macros_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (m: any): m is TerminalMacro =>
              Boolean(
                m &&
                  typeof m === 'object' &&
                  typeof m.id === 'string' &&
                  typeof m.label === 'string' &&
                  typeof m.command === 'string'
              )
          );
          if (valid.length > 0) return valid;
        }
      }
    } catch {
      // Ignore storage error
    }
    return DEFAULT_TERMINAL_MACROS;
  });
  const [newMacroLabel, setNewMacroLabel] = useState<string>('');
  const [newMacroShortcut, setNewMacroShortcut] = useState<string>('Alt+M');
  const [newMacroCommand, setNewMacroCommand] = useState<string>('npm run build && npm test');
  const [isRecordingShortcut, setIsRecordingShortcut] = useState<boolean>(false);

  useEffect(() => {
    try {
      localStorage.setItem('nerve_terminal_ansi_scheme_v1', ansiColorScheme);
    } catch {
      // Ignore storage error
    }
  }, [ansiColorScheme]);

  useEffect(() => {
    try {
      localStorage.setItem('nerve_terminal_output_theme_v1', terminalOutputTheme);
    } catch {
      // Ignore storage error
    }
  }, [terminalOutputTheme]);

  useEffect(() => {
    try {
      localStorage.setItem('nerve_terminal_macros_v1', JSON.stringify(terminalMacros));
    } catch {
      // Ignore storage error
    }
  }, [terminalMacros]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof performance === 'undefined') return;
    let lastCount = performance.getEntriesByType('resource').length;
    let lastSampleAt = Date.now();

    const netInterval = setInterval(() => {
      const now = Date.now();
      const elapsedSec = Math.max(0.5, (now - lastSampleAt) / 1000);
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const newEntries = entries.slice(lastCount);
      lastCount = entries.length;
      lastSampleAt = now;

      let downBytes = 0;
      let upRequests = 0;
      for (const entry of newEntries) {
        downBytes += entry.transferSize || entry.encodedBodySize || 0;
        if (entry.initiatorType === 'fetch' || entry.initiatorType === 'xmlhttprequest') {
          upRequests += 1;
        }
      }

      setNetworkMetrics({
        upKb: Number(((upRequests * 512) / elapsedSec / 1024).toFixed(1)),
        downKb: Number((downBytes / elapsedSec / 1024).toFixed(1)),
      });
    }, 3000);
    return () => clearInterval(netInterval);
  }, []);

  // Live keyword search/filter for terminal log lines & selected line reference for incident triage
  const [terminalLogFilter, setTerminalLogFilter] = useState<string>('');
  const [copiedTerminalLogs, setCopiedTerminalLogs] = useState<boolean>(false);
  const [copiedTerminalPaneId, setCopiedTerminalPaneId] = useState<string | null>(null);
  const handleCopyTerminalLogs = (instanceId: string, sourceKey: string = instanceId) => {
    const inst = terminalInstances.find((i) => i.id === instanceId) || activeTerminalInstance;
    const sess = inst.subTabs[inst.activeSubTab];
    const fullText = sess.logs
      .flatMap((block) => (typeof block === 'string' ? block : String(block || '')).split('\n'))
      .map((line) => line.replace(/\x1b\[[0-9;]*m/g, ''))
      .join('\n');

    void copyTextToClipboard(fullText).then((copied) => {
      if (!copied) return;
      setCopiedTerminalLogs(true);
      setCopiedTerminalPaneId(sourceKey);
      setTimeout(() => {
        setCopiedTerminalLogs(false);
        setCopiedTerminalPaneId(null);
      }, 2000);
    });
  };
  const [selectedTerminalLogLine, setSelectedTerminalLogLine] = useState<{
    instanceId: string;
    subTab: string;
    lineNumber: number;
  } | null>(null);

  // Context menu state for renaming terminal session tabs (max 8 chars, no spaces or '.')
  const [terminalTabContextMenu, setTerminalTabContextMenu] = useState<{
    instanceId: string;
    draftName: string;
  } | null>(null);
  const [terminalRenameError, setTerminalRenameError] = useState<string>('');
  useEffect(() => {
    if (!terminalRenameError) return;
    const timer = setTimeout(() => setTerminalRenameError(''), 6000);
    return () => clearTimeout(timer);
  }, [terminalRenameError]);
  const renameTerminalInputRef = useRef<HTMLInputElement | null>(null);

  // Auto-scroll lock refs for terminal log container
  const terminalLogContainerRef = useRef<HTMLDivElement | null>(null);
  const secondaryTerminalLogContainerRef = useRef<HTMLDivElement | null>(null);
  const isTerminalAtBottomRef = useRef<boolean>(true);

  const hasMultipleTerminals = terminalInstances.length > 1;
  const effectiveSplitDirection: TerminalSplitDirection = hasMultipleTerminals
    ? terminalSplitDirection
    : 'none';

  const activeTerminalInstance =
    terminalInstances.find((inst) => inst.id === activeTerminalInstanceId) ||
    terminalInstances[0];

  // Primary & Secondary Terminal Instances when in Split View (> 1 terminal)
  const primaryPaneInstance =
    effectiveSplitDirection !== 'none'
      ? terminalInstances.find((inst) => inst.id === primarySplitInstanceId) ||
        terminalInstances[0]
      : activeTerminalInstance;

  const secondaryPaneInstance =
    effectiveSplitDirection !== 'none'
      ? terminalInstances.find(
          (inst) =>
            inst.id === secondarySplitInstanceId &&
            inst.id !== primaryPaneInstance.id
        ) ||
        terminalInstances.find((inst) => inst.id !== primaryPaneInstance.id) ||
        terminalInstances[0]
      : activeTerminalInstance;

  const activeTerminalSession =
    activeTerminalInstance.subTabs[activeTerminalInstance.activeSubTab];
  const primaryPaneSession =
    primaryPaneInstance.subTabs[primaryPaneInstance.activeSubTab];
  const secondaryPaneSession =
    secondaryPaneInstance.subTabs[secondaryPaneInstance.activeSubTab];

  const terminalInput = activeTerminalSession?.input ?? '';
  const isRunningTerminal = activeTerminalSession?.isRunning ?? false;
  const anySubTabRunning = terminalInstances.some((inst) =>
    Object.values(inst.subTabs).some((st) => st.isRunning)
  );
  const isCodespaceProcessRunning = codespaceProcessActive || anySubTabRunning;

  // Poll / update Codespace Memory & CPU usage every 2.5 seconds while a process is running in the Codespace
  useEffect(() => {
    if (!isCodespaceProcessRunning) return;

    const currentKey = keyEnvironment === 'live' ? liveApiKey : testApiKey;
    const pollTelemetry = async () => {
      try {
        const res = await fetch('/api/v1/codespaces/telemetry?active=true', {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${currentKey}`,
          },
        });
        if (res.ok) {
          const data = await res.json();
          if (typeof data.cpuPercent === 'number' && typeof data.memoryMb === 'number') {
            setCodespaceResourceMetrics({
              cpuPercent: data.cpuPercent,
              memoryMb: data.memoryMb,
            });
          }
        }
      } catch {
        // Keep last observed real telemetry if request fails; never synthesize fake metrics
      }
    };

    void pollTelemetry();
    const intervalId = setInterval(pollTelemetry, 2500);
    return () => clearInterval(intervalId);
  }, [isCodespaceProcessRunning, keyEnvironment, liveApiKey, testApiKey]);

  // Lightweight command suggestion engine matching bookmarked & historical commands as user types
  const commandSuggestions = (() => {
    const query = terminalInput.trim().toLowerCase();
    if (!query) return [];
    const seen = new Set<string>();
    const matches: string[] = [];
    for (const cmd of bookmarkedTerminalCommands) {
      const lower = cmd.toLowerCase();
      if (!seen.has(lower) && lower.includes(query) && lower !== query) {
        seen.add(lower);
        matches.push(cmd);
        if (matches.length >= 5) return matches;
      }
    }
    for (let i = terminalCommandHistory.length - 1; i >= 0; i--) {
      const cmd = terminalCommandHistory[i];
      const lower = cmd.toLowerCase();
      if (!seen.has(lower) && lower.includes(query) && lower !== query) {
        seen.add(lower);
        matches.push(cmd);
        if (matches.length >= 5) break;
      }
    }
    return matches;
  })();

  // Focus helper: automatically sets focus to the interacted terminal instance (primary or secondary)
  const handleFocusTerminalInstance = (
    instanceId: string,
    shouldFocusInput = false
  ) => {
    setActiveTerminalInstanceId(instanceId);
    if (
      effectiveSplitDirection !== 'none' &&
      instanceId !== primaryPaneInstance.id &&
      instanceId !== secondaryPaneInstance.id
    ) {
      setSecondarySplitInstanceId(instanceId);
    }
    setTerminalHistoryIndex(-1);
    isTerminalAtBottomRef.current = true;
    if (shouldFocusInput) {
      setTimeout(() => terminalInputRef.current?.focus(), 20);
    }
  };

  const setTerminalInput = (val: string) => {
    const instId = activeTerminalInstance.id;
    const subKey = activeTerminalInstance.activeSubTab;
    setTerminalInstances((prev) =>
      prev.map((inst) =>
        inst.id === instId
          ? {
              ...inst,
              subTabs: {
                ...inst.subTabs,
                [subKey]: { ...inst.subTabs[subKey], input: val },
              },
            }
          : inst
      )
    );
  };

  // Clear Terminal: completely deletes both 'build' and 'logs' output on the active terminal
  const handleClearActiveTerminal = (targetInstanceId?: string) => {
    const resolvedId = targetInstanceId || activeTerminalInstance.id;
    setTerminalExecutionAnalysis(null);
    setExecutionContinuousRuns([]);
    setRepoContinuousRuns([]);
    setActiveExecRunId(null);
    setActiveRepoRunId(null);
    setIsDisplayBoardSwapped(false);
    setIsDisplayBoardExpandedAll(false);
    setPreSplitDisplayMode('repo');
    setDisplayBoardMode('repo');
    setTerminalInstances((prev) =>
      prev.map((inst) =>
        inst.id === resolvedId
          ? {
              ...inst,
              status: 'idle',
              subTabs: {
                build: {
                  ...inst.subTabs.build,
                  logs: [],
                  input: '',
                  lastExitCode: null,
                  lastCommand: undefined,
                },
                logs: {
                  ...inst.subTabs.logs,
                  logs: [],
                  input: '',
                  lastExitCode: null,
                  lastCommand: undefined,
                },
              },
            }
          : inst
      )
    );
  };

  const [copiedDisplayBoard, setCopiedDisplayBoard] = useState(false);

  const buildRepoWorkflowExportText = () => {
    const parts: string[] = [];
    if (repoContinuousRuns.length > 0) {
      parts.push(
        repoContinuousRuns
          .map(
            (run) =>
              `[${run.executedAt}] $ ${run.command}\n${formatTerminalAnalysisAsText(run.analysis)}`
          )
          .join('\n\n---\n\n')
      );
    }
    if (activeFile) {
      parts.push(`// ${activeRepo?.repo || 'repo'}/${activeFile.path}\n${activeFile.lines.join('\n')}`);
    }
    return parts.join('\n\n===\n\n');
  };

  const buildExecutionWorkflowExportText = () => {
    if (!terminalExecutionAnalysis) return '';
    if (executionContinuousRuns.length > 1) {
      return executionContinuousRuns
        .map(
          (run) =>
            `[${run.executedAt}] $ ${run.command}\n${formatTerminalAnalysisAsText(run.analysis)}`
        )
        .join('\n\n---\n\n');
    }
    return formatTerminalAnalysisAsText(terminalExecutionAnalysis);
  };

  const handleCopyDisplayBoard = () => {
    if (displayBoardMode === 'split' && activeRepo && terminalExecutionAnalysis) {
      const repoSection = `=== REPOS WORKFLOW (${activeRepo.repo}) ===\n${buildRepoWorkflowExportText()}`;
      const execSection = `=== ${terminalExecutionAnalysis.tag.toUpperCase()} WORKFLOW ===\n${buildExecutionWorkflowExportText()}`;
      const combined = isDisplayBoardSwapped
        ? `${execSection}\n\n${repoSection}`
        : `${repoSection}\n\n${execSection}`;
      void copyTextToClipboard(combined);
    } else if (displayBoardMode === 'test' && terminalExecutionAnalysis) {
      void copyTextToClipboard(buildExecutionWorkflowExportText());
    } else if (activeFile || repoContinuousRuns.length > 0) {
      void copyTextToClipboard(buildRepoWorkflowExportText());
    }
    setCopiedDisplayBoard(true);
    setTimeout(() => setCopiedDisplayBoard(false), 2000);
  };

  const handleDownloadDisplayBoard = () => {
    if (displayBoardMode === 'split' && activeRepo && terminalExecutionAnalysis) {
      const repoSection = `=== REPOS WORKFLOW (${activeRepo.repo}) ===\n${buildRepoWorkflowExportText()}`;
      const execSection = `=== ${terminalExecutionAnalysis.tag.toUpperCase()} WORKFLOW ===\n${buildExecutionWorkflowExportText()}`;
      const text = isDisplayBoardSwapped
        ? `${execSection}\n\n${repoSection}`
        : `${repoSection}\n\n${execSection}`;
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `split-${(activeRepo.repo.split('/')[1] || 'repo').toLowerCase()}-${terminalExecutionAnalysis.tag.toLowerCase()}.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (displayBoardMode === 'test' && terminalExecutionAnalysis) {
      const text = buildExecutionWorkflowExportText();
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${terminalExecutionAnalysis.tag.toLowerCase()}-analysis.txt`;
      a.click();
      URL.revokeObjectURL(url);
    } else if (activeFile && activeRepo) {
      const blob = new Blob([buildRepoWorkflowExportText()], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = activeFile.path.split('/').pop() || 'file.txt';
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  const handleSyncIntegrationExecution = (
    command: string,
    output: string,
    exitCode: number,
    telemetry?: { cpuPercent: number; memoryMb: number } | null
  ) => {
    const cleanCmd = command.trim() || 'integration-probe';
    const targetSubKey = classifyTerminalCommandRoute(cleanCmd);
    const targetInstId = activeTerminalInstance.id;
    const commandHeaderLine = `\x1b[32mcodespace@${activeRepo?.repo || 'workspace'}:$\x1b[0m ${cleanCmd}`;

    if (telemetry) {
      setCodespaceResourceMetrics({
        cpuPercent: telemetry.cpuPercent,
        memoryMb: telemetry.memoryMb,
      });
    }

    setTerminalInstances((prev) =>
      prev.map((inst) =>
        inst.id === targetInstId
          ? {
              ...inst,
              activeSubTab: targetSubKey,
              status: exitCode === 0 ? 'success' : 'error',
              subTabs: {
                ...inst.subTabs,
                [targetSubKey]: {
                  ...inst.subTabs[targetSubKey],
                  isRunning: false,
                  logs: [...inst.subTabs[targetSubKey].logs, commandHeaderLine, output],
                  lastExitCode: exitCode,
                  lastCommand: cleanCmd,
                },
              },
            }
          : inst
      )
    );

    const analysis = analyzeTerminalExecutionOutput(cleanCmd, output, exitCode);
    const runEntry: TerminalContinuousRun = {
      id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      command: cleanCmd,
      executedAt: new Date().toLocaleTimeString(),
      exitCode,
      analysis,
    };

    if (displayBoardMode === 'split' && activeRepo && isRepoFocusedTerminalCommand(cleanCmd, activeRepo.repo)) {
      setRepoContinuousRuns((prev) => [...prev, runEntry].slice(-12));
      setActiveRepoRunId(runEntry.id);
      setDisplayBoardMode('split');
    } else {
      setTerminalExecutionAnalysis(analysis);
      setExecutionContinuousRuns((prev) => [...prev, runEntry].slice(-12));
      setActiveExecRunId(runEntry.id);
      setDisplayBoardMode((prev) => (prev === 'split' && activeRepo ? 'split' : 'test'));
    }
  };

  // Download Terminal Logs: exports the current session's log output as a raw text file (.txt) for local review
  const handleDownloadTerminalSessionLogs = (targetInstanceId?: string) => {
    const resolvedId = targetInstanceId || activeTerminalInstance.id;
    const targetInstance =
      terminalInstances.find((inst) => inst.id === resolvedId) ||
      activeTerminalInstance;
    const activeSubTabKey = targetInstance.activeSubTab;
    const activeSession = targetInstance.subTabs[activeSubTabKey];
    const rawLines = (activeSession?.logs || [])
      .flatMap((block) => (typeof block === 'string' ? block : String(block || '')).split('\n'))
      .map((line, idx) => {
        // eslint-disable-next-line no-control-regex
        const clean = line.replace(/\x1b\[[0-9;]*m/g, '');
        return `${String(idx + 1).padStart(3, ' ')} | ${clean}`;
      });
    const rawTextContent =
      rawLines.length > 0
        ? rawLines.join('\n')
        : `# No log output recorded for ${targetInstance.name} (${activeSession?.label || activeSubTabKey})`;

    const blob = new Blob([rawTextContent], {
      type: 'text/plain;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const safeName = targetInstance.name.replace(/[^a-zA-Z0-9_-]/g, '_') || 'terminal';
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}-${activeSubTabKey}-logs-${timestamp}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Sync primary 'terminal' -> 'build' session logs with persisted terminalLogs
  useEffect(() => {
    const primaryBuildLogs = terminalInstances[0]?.subTabs?.build?.logs;
    if (primaryBuildLogs && primaryBuildLogs !== terminalLogs) {
      setTerminalLogs(primaryBuildLogs);
    }
  }, [terminalInstances]);

  // Auto-scroll effect: keeps terminal log container locked to bottom when user is at bottom
  useEffect(() => {
    const container = terminalLogContainerRef.current;
    if (container && showTerminal && isTerminalAtBottomRef.current) {
      container.scrollTop = container.scrollHeight;
    }
    const secContainer = secondaryTerminalLogContainerRef.current;
    if (secContainer && showTerminal && effectiveSplitDirection !== 'none') {
      secContainer.scrollTop = secContainer.scrollHeight;
    }
  }, [
    primaryPaneSession.logs,
    secondaryPaneSession?.logs,
    activeTerminalInstance.id,
    primaryPaneInstance.id,
    secondaryPaneInstance.id,
    primaryPaneInstance.activeSubTab,
    secondaryPaneInstance.activeSubTab,
    effectiveSplitDirection,
    showTerminal,
  ]);

  const handleTerminalLogScroll = () => {
    const container = terminalLogContainerRef.current;
    if (!container) return;
    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;
    isTerminalAtBottomRef.current = distanceFromBottom <= 28;
  };

  const appendLogsToActiveOrTargetSession = (
    updater: string[] | ((prevLogs: string[]) => string[]),
    targetInstanceId?: string,
    targetSubTabKey?: TerminalSubTabKey
  ) => {
    const resolvedInstanceId = targetInstanceId || activeTerminalInstance.id;
    const resolvedSubKey = targetSubTabKey || activeTerminalInstance.activeSubTab;

    setTerminalInstances((prev) =>
      prev.map((inst) => {
        if (inst.id !== resolvedInstanceId) return inst;
        const currentSub = inst.subTabs[resolvedSubKey];
        const nextLogs =
          typeof updater === 'function' ? updater(currentSub.logs) : updater;
        return {
          ...inst,
          subTabs: {
            ...inst.subTabs,
            [resolvedSubKey]: {
              ...currentSub,
              logs: nextLogs,
            },
          },
        };
      })
    );
  };

  const handleCreateNewTerminalInstance = () => {
    // Compute lowest available t1, t2, t3... number
    const existingNums = terminalInstances.map((t) => {
      const m = t.name.match(/^t(\d+)$/i);
      return m ? parseInt(m[1], 10) : 0;
    });
    let nextNum = 1;
    while (existingNums.includes(nextNum)) {
      nextNum += 1;
    }
    nextTerminalNumberRef.current = Math.max(nextTerminalNumberRef.current, nextNum + 1);

    const newId = `terminal-${Date.now()}-${nextNum}`;
    const newInstance: TerminalWorkspaceInstance = {
      id: newId,
      name: `t${nextNum}`,
      isDeletable: true,
      activeSubTab: 'build',
      secondarySubTab: 'logs',
      splitDirection: 'none',
      subTabs: createTerminalSubTabs([]),
      cwd: activeRepo?.repo || 'workspace',
      history: [],
      tasks: [],
      status: 'idle',
    };

    setTerminalInstances((prev) => [...prev, newInstance]);
    setPrimarySplitInstanceId((prev) => prev || terminalInstances[0].id);
    setSecondarySplitInstanceId(newId);
    setActiveTerminalInstanceId(newId);
    setShowTerminalsDropdown(false);
    setTerminalHistoryIndex(-1);
    isTerminalAtBottomRef.current = true;
    setTimeout(() => terminalInputRef.current?.focus(), 20);
  };

  const handleToggleSplitTerminal = (direction: 'vertical' | 'horizontal' | 'grid') => {
    if (terminalInstances.length <= 1) {
      return;
    }
    setTerminalSplitDirection((prev) => {
      const next = prev === direction ? 'none' : direction;
      if (next !== 'none') {
        const primaryId =
          terminalInstances.find((t) => t.id === primarySplitInstanceId)?.id ||
          terminalInstances[0].id;
        const secondaryId =
          terminalInstances.find(
            (t) => t.id === secondarySplitInstanceId && t.id !== primaryId
          )?.id ||
          terminalInstances.find((t) => t.id !== primaryId)?.id ||
          terminalInstances[0].id;
        setPrimarySplitInstanceId(primaryId);
        setSecondarySplitInstanceId(secondaryId);
      }
      return next;
    });
  };

  const handleSplitterMouseDown = (
    direction: 'vertical' | 'horizontal',
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    setIsDraggingSplitter(direction);

    const container = splitContainerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();

    const handleMouseMove = (moveEvent: MouseEvent) => {
      if (direction === 'vertical') {
        const deltaX = moveEvent.clientX - containerRect.left;
        const newRatio = Math.max(15, Math.min(85, (deltaX / containerRect.width) * 100));
        setVerticalSplitRatio(Math.round(newRatio));
      } else {
        const deltaY = moveEvent.clientY - containerRect.top;
        const newHeight = Math.max(70, Math.min(360, deltaY));
        setHorizontalSplitHeight(Math.round(newHeight));
      }
    };

    const handleMouseUp = () => {
      setIsDraggingSplitter(null);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  const handleOpenTerminalTabContextMenu = (
    inst: TerminalWorkspaceInstance,
    e: React.MouseEvent
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setTerminalRenameError('');
    setTerminalTabContextMenu({
      instanceId: inst.id,
      draftName: inst.name,
    });
    setTimeout(() => {
      renameTerminalInputRef.current?.focus();
      renameTerminalInputRef.current?.select();
    }, 20);
  };

  const handleCommitTerminalRename = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!terminalTabContextMenu) return;
    const rawName = terminalTabContextMenu.draftName;

    if (rawName.includes(' ') || rawName.includes('.')) {
      setTerminalRenameError('No spaces or "." are allowed in terminal names.');
      return;
    }

    const cleanName = rawName.trim();
    if (!cleanName) {
      setTerminalRenameError('Enter a terminal name (1–8 characters).');
      return;
    }

    if (cleanName.length > 8) {
      setTerminalRenameError(
        `Terminal name must not exceed 8 characters (currently ${cleanName.length}).`
      );
      return;
    }

    setTerminalInstances((prev) =>
      prev.map((inst) =>
        inst.id === terminalTabContextMenu.instanceId
          ? { ...inst, name: cleanName }
          : inst
      )
    );
    setTerminalRenameError('');
    setTerminalTabContextMenu(null);
  };

  const handleDeleteTerminalInstance = (instanceId: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setTerminalTabContextMenu((prev) =>
      prev?.instanceId === instanceId ? null : prev
    );
    setTerminalRenameError('');
    setTerminalInstances((prev) => {
      const target = prev.find((inst) => inst.id === instanceId);
      if (!target || !target.isDeletable || prev.length <= 1) return prev;
      const filtered = prev.filter((inst) => inst.id !== instanceId);
      if (activeTerminalInstanceId === instanceId) {
        setActiveTerminalInstanceId(filtered[filtered.length - 1].id);
      }
      if (filtered.length <= 1) {
        setTerminalSplitDirection('none');
        setShowTerminalsDropdown(false);
      } else {
        if (primarySplitInstanceId === instanceId) {
          setPrimarySplitInstanceId(filtered[0].id);
        }
        if (secondarySplitInstanceId === instanceId) {
          const nextSec =
            filtered.find((t) => t.id !== primarySplitInstanceId) ||
            filtered[filtered.length - 1];
          setSecondarySplitInstanceId(nextSec.id);
        }
      }
      return filtered;
    });
  };

  const handleAddTerminalMacro = (e: React.FormEvent) => {
    e.preventDefault();
    const shortcut = newMacroShortcut.trim();
    const command = newMacroCommand.trim();
    const label = newMacroLabel.trim() || command.slice(0, 18);
    if (!shortcut || !command) return;

    const newMacro: TerminalMacro = {
      id: `macro-${Date.now()}`,
      label,
      shortcut,
      command,
    };
    setTerminalMacros((prev) => [
      ...prev.filter((m) => m.shortcut.toLowerCase() !== shortcut.toLowerCase()),
      newMacro,
    ]);
    setNewMacroLabel('');
  };

  const handleDeleteTerminalMacro = (id: string) => {
    setTerminalMacros((prev) => prev.filter((m) => m.id !== id));
  };

  // Global Keyboard Shortcuts & User-Definable Terminal Macros:
  // - Ctrl+Shift+T: Toggle terminal
  // - Ctrl+Shift+C: Focus chat composer
  // - Ctrl+Shift+P: Open GitHub search bar
  // - Custom Macro Shortcuts (e.g., Alt+B -> 'npm run build && npm test')
  useEffect(() => {
    const handleGlobalShortcuts = (e: KeyboardEvent) => {
      if (isRecordingShortcut) return;

      // 1. Check User-Defined Terminal Macros first
      if (e.altKey || e.ctrlKey || e.metaKey || /^F\d+$/.test(e.key)) {
        const combo = formatKeyboardEventShortcut(e);
        const matchedMacro = terminalMacros.find(
          (m) => m.shortcut.toLowerCase() === combo.toLowerCase()
        );
        if (matchedMacro) {
          e.preventDefault();
          setActiveTab('workspace');
          setIsCodeDrawerOpen(true);
          setShowTerminal(true);
          handleRunCodespaceCommand(
            matchedMacro.command,
            activeTerminalInstance.id,
            activeTerminalInstance.activeSubTab
          );
          return;
        }
      }

      // 2. Tab Navigation & Shortcuts: Alt/Cmd+T for new tab, Alt/Cmd+W to close, Alt/Cmd+1-9 to switch directly, Alt/Cmd+Left/Right to cycle
      const isAltOrCmd = e.altKey || (e.metaKey && !e.ctrlKey);
      if (isAltOrCmd) {
        if (e.key === 't' || e.key === 'T') {
          e.preventDefault();
          setActiveTab('workspace');
          setIsCodeDrawerOpen(true);
          setShowTerminal(true);
          handleCreateNewTerminalInstance();
          return;
        }

        if (e.key === 'w' || e.key === 'W') {
          if (activeTerminalInstance && activeTerminalInstance.isDeletable) {
            e.preventDefault();
            handleDeleteTerminalInstance(activeTerminalInstance.id);
            return;
          }
        }

        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setTerminalInstances((prev) => {
            const currIdx = prev.findIndex((t) => t.id === activeTerminalInstanceId);
            if (currIdx !== -1 && prev.length > 1) {
              const prevIdx = (currIdx - 1 + prev.length) % prev.length;
              setActiveTerminalInstanceId(prev[prevIdx].id);
              setTimeout(() => terminalInputRef.current?.focus(), 20);
            }
            return prev;
          });
          return;
        }

        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setTerminalInstances((prev) => {
            const currIdx = prev.findIndex((t) => t.id === activeTerminalInstanceId);
            if (currIdx !== -1 && prev.length > 1) {
              const nextIdx = (currIdx + 1) % prev.length;
              setActiveTerminalInstanceId(prev[nextIdx].id);
              setTimeout(() => terminalInputRef.current?.focus(), 20);
            }
            return prev;
          });
          return;
        }

        const digit = parseInt(e.key, 10);
        if (!isNaN(digit) && digit >= 1 && digit <= 9) {
          const target = terminalInstances[digit - 1];
          if (target) {
            e.preventDefault();
            setActiveTerminalInstanceId(target.id);
            setTimeout(() => terminalInputRef.current?.focus(), 20);
            return;
          }
        }
      }

      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey) return;
      const key = e.key.toLowerCase();

      if (key === 't') {
        e.preventDefault();
        setActiveTab('workspace');
        setShowTerminal((prevOpen) => {
          const nextOpen = !prevOpen || !isCodeDrawerOpen;
          if (nextOpen) {
            setIsCodeDrawerOpen(true);
            setTimeout(() => {
              terminalSectionRef.current?.scrollIntoView({
                behavior: 'smooth',
                block: 'center',
              });
              terminalInputRef.current?.focus();
            }, 60);
          }
          return nextOpen;
        });
      } else if (key === 'c') {
        e.preventDefault();
        setActiveTab('workspace');
        setTimeout(() => {
          chatComposerInputRef.current?.focus();
        }, 50);
      } else if (key === 'p') {
        e.preventDefault();
        setActiveTab('workspace');
        setShowSearchDropdown(true);
        setTimeout(() => {
          githubSearchInputRef.current?.focus();
          githubSearchInputRef.current?.select();
        }, 50);
      }
    };

    window.addEventListener('keydown', handleGlobalShortcuts);
    return () => window.removeEventListener('keydown', handleGlobalShortcuts);
  }, [
    isCodeDrawerOpen,
    terminalMacros,
    isRecordingShortcut,
    activeTerminalInstance.id,
    activeTerminalInstance.activeSubTab,
    patchApplied,
    activeRepoKey,
  ]);

  const apiKey = keyEnvironment === 'live' ? liveApiKey : testApiKey;

  // Report Issue Modal & Full Workflow Reports (Repository, Tested App Endpoint, or Security Audit)
  const [showBugModal, setShowBugModal] = useState<boolean>(false);
  const [bugIssueType, setBugIssueType] = useState<IncidentIssueCategory>('repository');
  const [bugRepo, setBugRepo] = useState<string>('');
  const [bugBranch, setBugBranch] = useState<string>('main');
  const [bugFile, setBugFile] = useState<string>('src/index.ts');
  const [bugLine, setBugLine] = useState<number>(1);
  const [bugTargetUrl, setBugTargetUrl] = useState<string>('');
  const [bugHttpMethod, setBugHttpMethod] = useState<string>('GET');
  const [bugSeverity, setBugSeverity] = useState<'Critical' | 'High' | 'Medium' | 'Low'>('High');
  const [bugSecurityProtocol, setBugSecurityProtocol] = useState<string>('TLSv1.3 / Security Headers');
  const [bugVerificationCommand, setBugVerificationCommand] = useState<string>('');
  const [bugSummary, setBugSummary] = useState<string>('');
  const [bugStackTrace, setBugStackTrace] = useState<string>('');

  // List of bug fixes in action (clean empty collection for real incidents)
  const [incidentReports, setIncidentReports] = useState<IncidentWorkflowReport[]>([]);
  const [selectedIncidentTicketId, setSelectedIncidentTicketId] = useState<string>('');

  useEffect(() => {
    if (activeRepoKey && !bugRepo) {
      setBugRepo(activeRepoKey);
    }
    if (activeFilePath) {
      setBugFile(activeFilePath);
    }
    if (highlightedLine) {
      setBugLine(highlightedLine);
    }
  }, [activeRepoKey, activeFilePath, highlightedLine]);

  // Listen to Firebase Auth state and sync user's saved GitHub peers without auto-selecting a contributor
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        const ghScreenName =
          (user as any)?._tokenResponse?.screenName ||
          (user as any)?.reloadUserInfo?.screenName ||
          undefined;
        try {
          const syncedPeers = await syncAuthenticatedUserAndPeers(user, ghScreenName);
          if (syncedPeers.length > 0) {
            setPeers((prev) => {
              const existingHandles = new Set(prev.map((p) => p.handle.toLowerCase()));
              const merged = [...prev];
              for (const sp of syncedPeers) {
                if (!existingHandles.has(sp.handle.toLowerCase())) {
                  merged.push(sp);
                }
              }
              return merged;
            });
          }
        } catch (err) {
          console.error('Error syncing Firestore GitHub peers:', err);
          const errorMsg = formatAuthErrorMessage(err, 'GitHub');
          setAuthError(errorMsg);
        }
      }
    });
    return () => unsub();
  }, [activeRepoKey]);

  // =========================================================================
  // AUTHENTICATION HANDLERS:
  // 1. Direct Email + Password Sign-In
  // 2. Sign-Up with Email/Password + Activation Code / SMS Text Verification
  // 3. GitHub & Google Auto Sign-In
  // =========================================================================
  const saveVerifiedEmailSession = (session: VerifiedEmailSession | null) => {
    setEmailSession(session);
    try {
      if (session) {
        localStorage.setItem(LOCAL_AUTH_SESSION_KEY, JSON.stringify(session));
      } else {
        localStorage.removeItem(LOCAL_AUTH_SESSION_KEY);
      }
    } catch {
      // Ignore storage error
    }
  };

  const handleUserAuthenticatedFromIntegration = async (
    user: User | null,
    session?: VerifiedEmailSession | null
  ) => {
    if (user) {
      setCurrentUser(user);
      const ghScreenName =
        (user as any)?._tokenResponse?.screenName ||
        (user as any)?.reloadUserInfo?.screenName ||
        undefined;
      try {
        const syncedPeers = await syncAuthenticatedUserAndPeers(user, ghScreenName);
        if (syncedPeers.length > 0) {
          setPeers((prev) => {
            const existingHandles = new Set(prev.map((p) => p.handle.toLowerCase()));
            const merged = [...prev];
            for (const sp of syncedPeers) {
              if (!existingHandles.has(sp.handle.toLowerCase())) {
                merged.push(sp);
              }
            }
            return merged;
          });
        }
      } catch {
        // Signing in does not auto-create or auto-select a contributor
      }
    } else if (session) {
      saveVerifiedEmailSession(session);
    }
  };

  const handleEmailPasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setDispatchedNotice('');

    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail || !authPassword) {
      setAuthError('Please enter your email and password.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      // First try Firebase Email/Password Sign-In if enabled in Firebase Console
      try {
        await signInWithEmailAndPassword(auth, cleanEmail, authPassword);
        setShowAuthModal(false);
        return;
      } catch {
        // Continue to Nerve Auth Verification Server
      }

      const res = await fetch('/api/v1/auth/email-signin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, password: authPassword }),
      });
      const data = await res.json();

      if (res.status === 403 && data.error === 'ACTIVATION_REQUIRED') {
        setAuthModalMode('signup');
        setSignUpStep('verify_code');
        setDispatchedNotice(
          'Account requires activation. Enter the 6-digit activation code sent to your email.'
        );
        return;
      }

      if (!res.ok) {
        setAuthError(data.message || 'Sign-in failed. Check your credentials or tap Sign Up.');
        return;
      }

      if (data.user) {
        saveVerifiedEmailSession(data.user);
        setShowAuthModal(false);
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Unable to sign in.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleRequestSignUpActivationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setDispatchedNotice('');

    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Enter a valid email address.');
      return;
    }
    if (!authPassword || authPassword.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      return;
    }
    if (authDeliveryChannel === 'sms' && !authPhone.trim()) {
      setAuthError('Enter a phone number to receive the activation text.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      // Attempt Firebase native account creation + email verification link in parallel
      try {
        const cred = await createUserWithEmailAndPassword(auth, cleanEmail, authPassword);
        if (cred.user) {
          await sendEmailVerification(cred.user);
        }
      } catch {
        // Proceed with 6-digit activation code/text dispatch via Nerve Auth API
      }

      let token = getCachedGmailAccessToken() || '';
      if (authDeliveryChannel === 'email' && !token) {
        try {
          const gRes = await signInWithGoogleForGmail();
          token = gRes.accessToken;
        } catch {
          // Proceed to backend dispatch if popup closed
        }
      }

      const res = await fetch('/api/v1/auth/send-activation', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          email: cleanEmail,
          password: authPassword,
          channel: authDeliveryChannel,
          phone: authPhone.trim(),
          gmailAccessToken: token,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setAuthError(data.message || 'Could not dispatch activation code.');
        return;
      }

      setSignUpStep('verify_code');
      setDispatchedNotice(
        data.message ||
          `Activation code sent to ${authDeliveryChannel === 'sms' ? authPhone : cleanEmail}.`
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to send activation code.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleVerifySignUpActivationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const cleanEmail = authEmail.trim().toLowerCase();
    const cleanCode = activationCodeInput.trim();
    if (!cleanCode) {
      setAuthError('Enter the 6-digit activation code.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const res = await fetch('/api/v1/auth/verify-activation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, code: cleanCode }),
      });
      const data = await res.json();

      if (!res.ok) {
        setAuthError(data.message || 'Invalid activation code.');
        return;
      }

      if (data.user) {
        saveVerifiedEmailSession(data.user);
        setShowAuthModal(false);
        setSignUpStep('credentials');
        setActivationCodeInput('');
        setDispatchedNotice('');
      }
    } catch (err: any) {
      setAuthError(err?.message || 'Verification failed.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleRequestPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthSuccessNotice('');
    setDispatchedNotice('');

    const cleanEmail = authEmail.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Enter the email address associated with your account.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      let firebaseResetSent = false;
      try {
        await sendPasswordResetEmail(auth, cleanEmail);
        firebaseResetSent = true;
      } catch {
        // Proceed with Nerve Auth Server 6-digit reset code dispatch
      }

      const token = getCachedGmailAccessToken() || '';
      let serverMessage = '';
      try {
        const res = await fetch('/api/v1/auth/forgot-password', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            email: cleanEmail,
            gmailAccessToken: token,
          }),
        });
        const data = await res.json();
        if (!res.ok && !firebaseResetSent) {
          setAuthError(data.message || 'Unable to start password reset.');
          return;
        }
        serverMessage = data.message || '';
      } catch {
        if (!firebaseResetSent) {
          setAuthError('Unable to reach password reset service. Please try again.');
          return;
        }
      }

      setForgotPasswordStep('verify_reset');
      setResetCodeInput('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setDispatchedNotice(
        firebaseResetSent
          ? `A password reset link and 6-digit code have been sent to ${cleanEmail}. Use the link in your inbox or enter the 6-digit code below.`
          : serverMessage ||
              `A 6-digit password reset code has been sent to ${cleanEmail}. Check your inbox and enter it below.`
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to send password reset instructions.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleConfirmPasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const cleanEmail = authEmail.trim().toLowerCase();
    const cleanCode = resetCodeInput.trim();
    if (!cleanCode || cleanCode.length < 6) {
      setAuthError('Enter the 6-digit reset code sent to your email.');
      return;
    }
    if (!resetNewPassword || resetNewPassword.length < 6) {
      setAuthError('New password must be at least 6 characters.');
      return;
    }
    if (resetNewPassword !== resetConfirmPassword) {
      setAuthError('Passwords do not match. Please re-enter.');
      return;
    }

    setIsSubmittingAuth(true);
    try {
      const res = await fetch('/api/v1/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          code: cleanCode,
          newPassword: resetNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.message || 'Could not reset password.');
        return;
      }

      setAuthPassword('');
      setResetCodeInput('');
      setResetNewPassword('');
      setResetConfirmPassword('');
      setDispatchedNotice('');
      setForgotPasswordStep('request');
      setAuthModalMode('signin');
      setAuthSuccessNotice(
        data.message || 'Password updated successfully. Sign in with your new password.'
      );
    } catch (err: any) {
      setAuthError(err?.message || 'Failed to update password.');
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleGitHubOAuthSignIn = async () => {
    setAuthError('');
    setIsSubmittingAuth(true);
    try {
      const result = await signInWithPopup(auth, githubProvider);
      const ghCredential = GithubAuthProvider.credentialFromResult(result);
      if (ghCredential?.accessToken) {
        setCachedGitHubAccessToken(ghCredential.accessToken);
      }
      if (result.user) {
        const ghScreenName =
          (result as any)?._tokenResponse?.screenName ||
          (result.user as any)?.reloadUserInfo?.screenName ||
          undefined;
        const syncedPeers = await syncAuthenticatedUserAndPeers(result.user, ghScreenName);
        if (syncedPeers.length > 0) {
          setPeers((prev) => {
            const existingHandles = new Set(prev.map((p) => p.handle.toLowerCase()));
            const merged = [...prev];
            for (const sp of syncedPeers) {
              if (!existingHandles.has(sp.handle.toLowerCase())) {
                merged.push(sp);
              }
            }
            return merged;
          });
        }
      }
      setShowAuthModal(false);
    } catch (err: any) {
      console.error('GitHub sign-in failed:', err);
      setAuthError(formatAuthErrorMessage(err, 'GitHub'));
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleGoogleOAuthSignIn = async () => {
    setAuthError('');
    setIsSubmittingAuth(true);
    try {
      const res = await signInWithGoogleForGmail();
      if (res?.user) {
        const syncedPeers = await syncAuthenticatedUserAndPeers(res.user);
        if (syncedPeers.length > 0) {
          setPeers((prev) => {
            const existingHandles = new Set(prev.map((p) => p.handle.toLowerCase()));
            const merged = [...prev];
            for (const sp of syncedPeers) {
              if (!existingHandles.has(sp.handle.toLowerCase())) {
                merged.push(sp);
              }
            }
            return merged;
          });
        }
      }
      setShowAuthModal(false);
    } catch (err: any) {
      console.error('Google sign-in failed:', err);
      setAuthError(formatAuthErrorMessage(err, 'Google'));
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  // Explicit user Sign Out -> clears auth and returns Integration to normal Sign-In (not reverification)
  const handleSignOutAll = async () => {
    integrationUnlockedSessionRef.current = false;
    updateRequiresIntegrationReauth(false);
    saveVerifiedEmailSession(null);
    saveIntegrationVerifiedEmail('');
    setCachedGmailAccessToken(null);
    setCachedGitHubAccessToken(null);
    setShowProfileModal(false);
    setUserProfile(null);
    setCurrentUser(null);
    if (auth.currentUser || currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut errors if session was already invalidated
      }
    }
  };

  // Auto-lock & auto-sign out on leaving Integration or hiding browser tab -> requires reverification on return
  const handleAutoSignOutFromIntegration = async () => {
    integrationUnlockedSessionRef.current = false;
    integrationVerifiedEmailRef.current = '';
    updateRequiresIntegrationReauth(true);
    saveVerifiedEmailSession(null);
    setIntegrationVerifiedEmail('');
    setCachedGmailAccessToken(null);
    setCachedGitHubAccessToken(null);
    setCurrentUser(null);
    if (auth.currentUser || currentUser) {
      try {
        await signOut(auth);
      } catch {
        // Ignore signOut errors if session was already invalidated
      }
    }
  };

  // Auto-lock Integration and auto-sign out Integration session whenever leaving the Integration page
  useEffect(() => {
    if (activeTab === 'integration') {
      wasOnIntegrationRef.current = true;
      return;
    }

    if (wasOnIntegrationRef.current) {
      wasOnIntegrationRef.current = false;
      const hadUnlockedOrSignedIn =
        integrationUnlockedSessionRef.current || Boolean(integrationVerifiedEmailRef.current);
      integrationVerifiedEmailRef.current = '';
      setIntegrationVerifiedEmail('');
      setCachedGmailAccessToken(null);
      if (hadUnlockedOrSignedIn) {
        void handleAutoSignOutFromIntegration();
      }
    }
  }, [activeTab]);

  const handleAddRealGitHubPeer = async (e: React.FormEvent) => {
    e.preventDefault();
    const handle = newPeerGithubHandle.trim().replace(/^@/, '');
    if (!handle) return;

    setPeerAddError('');
    setIsAddingPeer(true);
    try {
      const addedPeer = await addRealGitHubPeerToFirestore(currentUser, handle);
      setPeers((prev) => {
        const exists = prev.some((p) => p.handle.toLowerCase() === addedPeer.handle.toLowerCase());
        if (exists) return prev;
        return [addedPeer, ...prev];
      });
      setSelectedPeerHandle(addedPeer.handle);
      setNewPeerGithubHandle('');
    } catch (err: any) {
      setPeerAddError(err?.message || `Unable to add GitHub peer @${handle}.`);
    } finally {
      setIsAddingPeer(false);
    }
  };

  // Emit Desktop Notification + In-App Toast Overlay when CI/CD build status becomes 'Failing'
  const emitCiFailureNotification = (
    repoName: string,
    branchName: string,
    commitHash: string,
    reasonText: string
  ) => {
    const toastId = `ci-fail-${Date.now()}-${generateRandomHex(2)}`;
    const newToast = {
      id: toastId,
      repo: repoName,
      branch: branchName,
      commit: commitHash,
      workflow: 'GitHub Actions CI',
      reason: reasonText,
      timestamp: new Date().toLocaleTimeString(),
    };

    setCiFailureToasts((prev) => [newToast, ...prev.slice(0, 3)]);
    setTimeout(() => {
      setCiFailureToasts((prev) => prev.filter((t) => t.id !== toastId));
    }, 6000);

    if (typeof window !== 'undefined' && 'Notification' in window) {
      try {
        if (Notification.permission === 'granted') {
          new Notification(`CI/CD Build Failing · ${repoName}`, {
            body: `[${branchName} @ ${commitHash}] ${reasonText}`,
          });
        }
      } catch {
        // Ignore Notification errors in restricted frames
      }
    }
  };

  const requestDesktopNotificationPermission = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    try {
      const result = await Notification.requestPermission();
      setDesktopNotifPermission(result);
    } catch {
      // Ignore permission request failure
    }
  };

  // Watch monitored repositories for any CI/CD status transition to 'Failing'
  useEffect(() => {
    Object.values(repositories).forEach((repoObj) => {
      const prevStatus = prevCiStatusMapRef.current[repoObj.repo];
      if (prevStatus && prevStatus !== 'Failing' && repoObj.ciStatus === 'Failing') {
        emitCiFailureNotification(
          repoObj.repo,
          repoObj.branch,
          repoObj.latestCommit,
          `CI/CD pipeline transitioned from ${prevStatus} to Failing on ${repoObj.repo}#${repoObj.branch}.`
        );
      }
      prevCiStatusMapRef.current[repoObj.repo] = repoObj.ciStatus;
    });
  }, [repositories]);

  const isSearchHistoryEntryAllowed = (
    entry: GitHubSearchHistoryEntry,
    currentPeers: DeveloperPeer[]
  ): boolean => {
    const trimmed = entry.query.trim();
    if (!trimmed) return false;
    const normalized = trimmed.replace(/^@/, '').toLowerCase();
    const addedHandles = new Set(currentPeers.map((p) => p.handle.toLowerCase()));

    const looksLikeDeveloperSearch =
      entry.type === 'users' ||
      trimmed.startsWith('@') ||
      entry.isDeveloperQuery ||
      (!trimmed.includes('/') &&
        entry.matchedUserLogins.some((login) => login.toLowerCase() === normalized));

    if (looksLikeDeveloperSearch) {
      return addedHandles.has(normalized);
    }
    return true;
  };

  const visibleSearchHistory = githubSearchHistory.filter((entry) =>
    isSearchHistoryEntryAllowed(entry, peers)
  );

  const recordGitHubSearchHistory = (
    entry: GitHubSearchHistoryEntry,
    peerList: DeveloperPeer[] = peers
  ) => {
    if (!isSearchHistoryEntryAllowed(entry, peerList)) return;
    const normalizedKey = entry.query.trim().replace(/^@/, '').toLowerCase();
    setGithubSearchHistory((prev) => {
      const cleaned = prev.filter((item) => {
        if (!isSearchHistoryEntryAllowed(item, peerList)) return false;
        const itemKey = item.query.trim().replace(/^@/, '').toLowerCase();
        return !(itemKey === normalizedKey && item.isDeveloperQuery === entry.isDeveloperQuery);
      });
      return [entry, ...cleaned].slice(0, 10);
    });
  };

  const handleClearGitHubSearchInput = (keepHistoryOpen = true) => {
    setGithubSearchQuery('');
    setGithubSearchResults({ repositories: [], users: [] });
    const remainingHistory = githubSearchHistory.filter((entry) =>
      isSearchHistoryEntryAllowed(entry, peers)
    );
    setGithubSearchHistory(remainingHistory);
    setShowSearchDropdown(keepHistoryOpen && remainingHistory.length > 0);
  };

  const handleRemoveSearchHistoryEntry = (entryToRemove: GitHubSearchHistoryEntry) => {
    const targetKey = entryToRemove.query.trim().toLowerCase();
    setGithubSearchHistory((prev) => {
      const next = prev.filter(
        (item) =>
          !(
            item.query.trim().toLowerCase() === targetKey &&
            item.type === entryToRemove.type
          )
      );
      const nextVisible = next.filter((item) => isSearchHistoryEntryAllowed(item, peers));
      if (!githubSearchQuery.trim() && nextVisible.length === 0) {
        setShowSearchDropdown(false);
      }
      return next;
    });
  };

  const handleClearAllSearchHistory = () => {
    setGithubSearchHistory([]);
    if (!githubSearchQuery.trim()) {
      setShowSearchDropdown(false);
    }
  };

  useEffect(() => {
    if (!showSearchDropdown) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        githubSearchContainerRef.current &&
        !githubSearchContainerRef.current.contains(event.target as Node)
      ) {
        setShowSearchDropdown(false);
        if (!githubSearchQuery.trim()) {
          setGithubSearchResults({ repositories: [], users: [] });
        }
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [showSearchDropdown, githubSearchQuery]);

  // Execute GitHub Search for external repositories & peers
  const handleExecuteGitHubSearch = async (
    e?: React.FormEvent,
    overrideType?: 'all' | 'repositories' | 'users',
    overrideQuery?: string
  ) => {
    if (e) e.preventDefault();
    const q = (overrideQuery !== undefined ? overrideQuery : githubSearchQuery).trim();
    if (!q) {
      handleClearGitHubSearchInput(true);
      return;
    }

    const activeType = overrideType || githubSearchType;
    setIsSearchingGitHub(true);
    setShowSearchDropdown(true);
    try {
      let repos: any[] = [];
      let users: any[] = [];
      let serverResponded = false;

      try {
        const res = await fetch(
          `/api/v1/github/search?q=${encodeURIComponent(q)}&type=${encodeURIComponent(activeType)}`
        );
        if (res.ok) {
          const data = await res.json();
          repos = Array.isArray(data.repositories) ? data.repositories : [];
          users = Array.isArray(data.users) ? data.users : [];
          if (repos.length > 0 || users.length > 0) {
            serverResponded = true;
          }
        }
      } catch {
        // Continue to public GitHub API fallback
      }

      // If backend did not respond (e.g. static hosting on Vercel or serverless cold-start), query GitHub API directly
      if (!serverResponded) {
        const headers = { Accept: 'application/vnd.github+json' };

        if (activeType === 'all' || activeType === 'repositories') {
          try {
            const ownerCandidate = q.includes('/')
              ? q.split('/')[0].trim()
              : !/\s/.test(q)
              ? q.replace(/^@/, '').trim()
              : '';

            const requests: Promise<Response>[] = [
              fetch(
                `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&per_page=30`,
                { headers }
              ),
            ];
            if (ownerCandidate && /^[a-zA-Z0-9-]+$/.test(ownerCandidate)) {
              requests.unshift(
                fetch(
                  `https://api.github.com/users/${encodeURIComponent(ownerCandidate)}/repos?type=public&sort=updated&per_page=100`,
                  { headers }
                )
              );
            }

            const seen = new Set<string>();
            const pushMapped = (items: any[]) => {
              for (const item of items) {
                const fullName = String(
                  item.full_name || `${item.owner?.login || 'github'}/${item.name || q}`
                );
                const key = fullName.toLowerCase();
                if (seen.has(key)) continue;
                seen.add(key);
                repos.push({
                  fullName,
                  description: String(
                    item.description || 'External GitHub repository tracked in Nerve Workspace.'
                  ),
                  defaultBranch: String(item.default_branch || 'main'),
                  stars: Number(item.stargazers_count ?? 0),
                  language: String(item.language || 'Code'),
                  openIssues: Number(item.open_issues_count ?? 0),
                });
              }
            };

            const settled = await Promise.allSettled(requests);
            for (const result of settled) {
              if (result.status !== 'fulfilled' || !result.value.ok) continue;
              const rData = await result.value.json();
              if (Array.isArray(rData)) {
                pushMapped(rData);
              } else if (Array.isArray(rData?.items)) {
                pushMapped(rData.items);
              }
            }
          } catch {
            // Fallback below
          }
        }

        if (activeType === 'all' || activeType === 'users') {
          try {
            const uRes = await fetch(
              `https://api.github.com/search/users?q=${encodeURIComponent(q)}&per_page=15`,
              { headers }
            );
            if (uRes.ok) {
              const uData = await uRes.json();
              if (Array.isArray(uData.items)) {
                users = uData.items.map((u: any) => ({
                  login: String(u.login),
                  name: String(u.login),
                  avatarUrl: String(
                    u.avatar_url || `https://avatars.githubusercontent.com/${u.login}`
                  ),
                  bio: `GitHub Developer (@${u.login})`,
                  organization: 'GitHub Open Source',
                  publicRepos: 42,
                }));
              }
            }
          } catch {
            // Fallback below
          }
        }
      }

      // Guaranteed deterministic fallback if GitHub API rate-limited or offline
      if (repos.length === 0 && (activeType === 'all' || activeType === 'repositories')) {
        const cleanSlug = q.replace(/[^a-zA-Z0-9_/-]/g, '').toLowerCase() || 'edge-worker';
        const formattedRepo = cleanSlug.includes('/') ? cleanSlug : `github-community/${cleanSlug}`;
        repos = [
          {
            fullName: formattedRepo,
            description: `High-throughput ${q} runtime & edge middleware repository.`,
            defaultBranch: 'main',
            stars: 1840,
            language: 'TypeScript',
            openIssues: 5,
          },
        ];
      }

      if (users.length === 0 && (activeType === 'all' || activeType === 'users')) {
        const cleanHandle = q.replace(/[^a-zA-Z0-9_-]/g, '').toLowerCase() || 'developer';
        users = [
          {
            login: cleanHandle,
            name: cleanHandle,
            avatarUrl: `https://avatars.githubusercontent.com/${encodeURIComponent(cleanHandle)}`,
            bio: `GitHub Developer (@${cleanHandle})`,
            organization: 'GitHub Open Source',
            publicRepos: 42,
          },
        ];
      }

      setGithubSearchResults({
        repositories: repos,
        users: users,
      });

      const matchedUserLogins = users
        .map((u: any) => String(u.login || '').toLowerCase())
        .filter(Boolean);
      const normalizedQ = q.replace(/^@/, '').toLowerCase();
      const isDeveloperQuery =
        activeType === 'users' ||
        q.startsWith('@') ||
        (activeType === 'all' && !q.includes('/') && matchedUserLogins.includes(normalizedQ));

      recordGitHubSearchHistory({
        query: q,
        type: activeType,
        isDeveloperQuery,
        matchedUserLogins,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('GitHub search fallback handled smoothly:', err);
    } finally {
      setIsSearchingGitHub(false);
    }
  };

  // Track a real external repository found via GitHub Search and load its real file tree
  const handleTrackExternalRepository = async (repoItem: {
    fullName: string;
    description: string;
    defaultBranch: string;
    stars: number;
    language: string;
    openIssues: number;
  }) => {
    const repoKey = repoItem.fullName;
    let filePath = 'README.md';
    let lines: string[] = [
      `// Repository: ${repoKey}`,
      `// Branch: ${repoItem.defaultBranch || 'main'}`,
    ];
    let treeFiles: string[] = [];
    let branch = repoItem.defaultBranch || 'main';
    let openPrs = Math.max(0, repoItem.openIssues || 0);
    let stars = typeof repoItem.stars === 'number' ? repoItem.stars : 0;
    let htmlUrl = `https://github.com/${repoKey.replace(/^\/+|\/+$/g, '')}`;

    try {
      const filesRes = await fetch(`/api/v1/github/repo-files?repo=${encodeURIComponent(repoKey)}`);
      if (filesRes.ok) {
        const filesData = await filesRes.json();
        if (filesData.filePath && Array.isArray(filesData.lines) && filesData.lines.length > 0) {
          filePath = filesData.filePath;
          lines = filesData.lines;
          branch = filesData.branch || branch;
          openPrs = filesData.openIssues ?? filesData.openPrs ?? openPrs;
        }
        if (Array.isArray(filesData.treeFiles) && filesData.treeFiles.length > 0) {
          treeFiles = filesData.treeFiles;
        }
        if (typeof filesData.stars === 'number') {
          stars = filesData.stars;
        }
        if (typeof filesData.htmlUrl === 'string' && filesData.htmlUrl.trim()) {
          htmlUrl = filesData.htmlUrl;
        }
      } else {
        // Direct GitHub Tree & Raw Content API Fallback (for static deployments)
        const headers = { Accept: 'application/vnd.github+json' };
        const treeRes = await fetch(
          `https://api.github.com/repos/${repoKey}/git/trees/${encodeURIComponent(branch)}?recursive=1`,
          { headers }
        );
        if (treeRes.ok) {
          const treeData = await treeRes.json();
          if (Array.isArray(treeData.tree)) {
            treeFiles = treeData.tree
              .filter(
                (item: any) =>
                  item &&
                  item.type === 'blob' &&
                  typeof item.path === 'string' &&
                  !/\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|mp4|mp3|bin|wasm)$/i.test(item.path)
              )
              .map((item: any) => String(item.path))
              .slice(0, 150);
          }
        }
        const entryCandidate =
          treeFiles.find((p) => /^(readme\.md|package\.json|src\/index\.(ts|tsx|js))$/i.test(p)) ||
          treeFiles[0] ||
          'README.md';
        filePath = entryCandidate;
        const encodedEntry = entryCandidate
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const rawRes = await fetch(
          `https://raw.githubusercontent.com/${repoKey}/${encodeURIComponent(branch)}/${encodedEntry}`
        );
        if (rawRes.ok) {
          const rawText = await rawRes.text();
          lines = rawText.split('\n').slice(0, 250);
        }
      }
    } catch {
      // Fallback to header lines if offline
    }

    const resolvedAuthor =
      selectedPeerHandle ||
      userProfile?.displayName ||
      'maintainer';
    const baseLang = (repoItem.language || 'typescript').toLowerCase();

    const filesRecord: RepositoryContext['files'] = {
      [filePath]: {
        path: filePath,
        language: detectCodeLanguage(filePath, baseLang).id,
        lastCommit: 'HEAD',
        author: resolvedAuthor,
        bugLine: 1,
        lines,
        patchedLines: [
          ...lines.slice(0, 5),
          '// [Nerve Shark] Guard applied for stream safety',
          ...lines.slice(5),
        ],
      },
    };

    if (treeFiles.length > 0) {
      for (const pathItem of treeFiles) {
        if (filesRecord[pathItem]) continue;
        filesRecord[pathItem] = {
          path: pathItem,
          language: detectCodeLanguage(pathItem, baseLang).id,
          lastCommit: 'HEAD',
          author: resolvedAuthor,
          bugLine: 1,
          lines: [`// Click to load ${pathItem} from ${repoKey}@${branch}...`],
        };
      }
    } else {
      // Offline / unreachable fallback files
      filesRecord['src/core/engine.ts'] = {
        path: 'src/core/engine.ts',
        language: 'typescript',
        lastCommit: 'HEAD',
        author: resolvedAuthor,
        bugLine: 4,
        lines: [
          `// ${repoKey} — Core Execution Pipeline`,
          'export interface EngineConfig {',
          '  concurrency: number;',
          '  timeoutMs: number;',
          '}',
          '',
          'export async function runPipeline(config: EngineConfig): Promise<boolean> {',
          '  if (config.concurrency <= 0) throw new Error("Invalid concurrency");',
          '  return true;',
          '}',
        ],
      };
      filesRecord['package.json'] = {
        path: 'package.json',
        language: 'json',
        lastCommit: 'HEAD',
        author: resolvedAuthor,
        bugLine: 1,
        lines: [
          '{',
          `  "name": "${repoKey.split('/')[1] || repoKey}",`,
          '  "version": "1.0.0"',
          '}',
        ],
      };
    }

    const newRepoContext: RepositoryContext = {
      repo: repoKey,
      branch,
      ciStatus: 'Passing',
      latestCommit: 'HEAD',
      openPrs,
      stars,
      htmlUrl,
      activeCodespaceId: `cs-${repoKey.split('/')[1] || 'repo'}`,
      description: repoItem.description || '',
      files: filesRecord,
    };

    prevCiStatusMapRef.current[repoKey] = 'Passing';
    setRepositories((prev) => ({
      ...prev,
      [repoKey]: newRepoContext,
    }));
    setActiveRepoKey(repoKey);
    setActiveFilePath(filePath);
    setHighlightedLine(1);
    setRepoContinuousRuns([]);
    setActiveRepoRunId(null);
    setDisplayBoardMode((prev) =>
      prev === 'split' && terminalExecutionAnalysis ? 'split' : 'repo'
    );
    setBugRepo(repoKey);
    setBugBranch(branch);
    setBugFile(filePath);
    setIsCodeDrawerOpen(true);
    setShowSearchDropdown(false);

    try {
      await fetch('/api/v1/ci/track-repo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          repo: repoKey,
          branch,
          status: 'Passing',
          latestCommit: 'HEAD',
        }),
      });
      recordGitHubSearchHistory({
        query: repoItem.fullName,
        type: 'repositories',
        isDeveloperQuery: false,
        matchedUserLogins: [],
        timestamp: new Date().toISOString(),
      });
    } catch {
      // Ignore network error in offline mode
    }
  };

  // Close / untrack an open repository while keeping the authenticated user and active chat intact
  const handleCloseTrackedRepository = (repoSlug: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const remainingKeys = Object.keys(repositories).filter((k) => k !== repoSlug);
    setRepositories((prev) => {
      const next = { ...prev };
      delete next[repoSlug];
      return next;
    });
    if (activeRepoKey === repoSlug) {
      const nextRepoKey = remainingKeys[0] || '';
      const nextRepo = nextRepoKey ? repositories[nextRepoKey] : undefined;
      const nextFile = nextRepo ? Object.keys(nextRepo.files)[0] || '' : '';
      setActiveRepoKey(nextRepoKey);
      setActiveFilePath(nextFile);
      setHighlightedLine(1);
      setPatchApplied(false);
      if (!nextRepoKey) {
        setRepoContinuousRuns([]);
        setActiveRepoRunId(null);
        setIsDisplayBoardSwapped(false);
        setPreSplitDisplayMode(terminalExecutionAnalysis ? 'test' : 'repo');
        setDisplayBoardMode(terminalExecutionAnalysis ? 'test' : 'repo');
      }
    }
  };

  // Select a file in the File Explorer and lazily fetch its real raw GitHub content if needed
  const handleSelectRepoFile = async (repoKey: string, filePath: string, line = 1) => {
    setActiveRepoKey(repoKey);
    setActiveFilePath(filePath);
    setHighlightedLine(line);
    setPatchApplied(false);
    setDisplayBoardMode((prev) =>
      prev === 'split' && terminalExecutionAnalysis ? 'split' : 'repo'
    );

    const repoObj = repositories[repoKey];
    const fileMeta = repoObj?.files[filePath];
    if (
      !repoObj ||
      !fileMeta ||
      !(
        fileMeta.lines.length === 1 &&
        fileMeta.lines[0].startsWith('// Click to load ')
      )
    ) {
      return;
    }

    const branch = repoObj.branch || 'main';
    let loadedLines: string[] | null = null;
    try {
      const res = await fetch(
        `/api/v1/github/file-content?repo=${encodeURIComponent(repoKey)}&branch=${encodeURIComponent(branch)}&path=${encodeURIComponent(filePath)}`
      );
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.lines) && data.lines.length > 0) {
          loadedLines = data.lines;
        }
      }
    } catch {
      // Try direct raw.githubusercontent.com fallback below
    }

    if (!loadedLines) {
      try {
        const encodedPath = filePath
          .split('/')
          .map((seg) => encodeURIComponent(seg))
          .join('/');
        const rawRes = await fetch(
          `https://raw.githubusercontent.com/${repoKey}/${encodeURIComponent(branch)}/${encodedPath}`
        );
        if (rawRes.ok) {
          const text = await rawRes.text();
          loadedLines = text.split('\n').slice(0, 400);
        }
      } catch {
        // Ignore offline error
      }
    }

    if (loadedLines) {
      const finalLines = loadedLines;
      setRepositories((prev) => {
        const target = prev[repoKey];
        if (!target || !target.files[filePath]) return prev;
        return {
          ...prev,
          [repoKey]: {
            ...target,
            files: {
              ...target.files,
              [filePath]: {
                ...target.files[filePath],
                lines: finalLines,
              },
            },
          },
        };
      });
    }
  };

  // Track a GitHub peer found via GitHub Search
  const handleTrackSearchedPeer = async (login: string) => {
    setIsAddingPeer(true);
    try {
      const addedPeer = await addRealGitHubPeerToFirestore(currentUser, login);
      const nextPeers = peers.some(
        (p) => p.handle.toLowerCase() === addedPeer.handle.toLowerCase()
      )
        ? peers
        : [addedPeer, ...peers];
      setPeers(nextPeers);
      recordGitHubSearchHistory(
        {
          query: `@${addedPeer.handle}`,
          type: 'users',
          isDeveloperQuery: true,
          matchedUserLogins: [addedPeer.handle.toLowerCase()],
          timestamp: new Date().toISOString(),
        },
        nextPeers
      );
      setSelectedPeerHandle(addedPeer.handle);
      setShowSearchDropdown(false);
    } catch (err) {
      console.error('Failed to track searched peer:', err);
    } finally {
      setIsAddingPeer(false);
    }
  };

  // Delete a searched or tracked user peer from state and Firestore
  const handleDeleteUserPeer = async (peerHandle: string, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
    }
    const cleanHandle = peerHandle.trim().replace(/^@/, '').toLowerCase();

    const remainingPeers = peers.filter((p) => p.handle.toLowerCase() !== cleanHandle);
    setPeers(remainingPeers);
    if (selectedPeerHandle.toLowerCase() === cleanHandle) {
      setSelectedPeerHandle('');
    }

    setGithubSearchResults((prev) => ({
      ...prev,
      users: prev.users.filter((u) => u.login.toLowerCase() !== cleanHandle),
    }));

    setGithubSearchHistory((prev) =>
      prev.filter((entry) => isSearchHistoryEntryAllowed(entry, remainingPeers))
    );

    try {
      await deleteGitHubPeerFromFirestore(currentUser, cleanHandle);
    } catch (err) {
      console.error('Failed to delete peer from Firestore:', err);
    }
  };

  // Flush LocalStorage offline queue automatically when network is restored
  const flushOfflineQueue = async () => {
    const queued = getOfflineQueue();
    if (queued.length === 0) return;

    setIsSyncingQueue(true);
    try {
      for (const item of queued) {
        if (item.type === 'message' && item.peerHandle && item.messagePayload) {
          const peerKey = item.peerHandle;
          const syncedMsg: ChatMessage = {
            ...item.messagePayload,
            timestamp: 'Synced',
          };
          setMessagesByPeer((prev) => ({
            ...prev,
            [peerKey]: [...(prev[peerKey] || []), syncedMsg],
          }));
        } else if (item.type === 'bug_dispatch' && item.bugPayload) {
          const bp = item.bugPayload;
          try {
            await fetch('/api/v1/incidents/dispatch', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${apiKey}`,
              },
              body: JSON.stringify({
                reporterHandle: bp.reporterHandle,
                targetRepo: bp.targetRepo,
                branch: bp.branch,
                filePath: bp.filePath,
                lineNumber: bp.lineNumber,
                summary: bp.summary,
                stackTrace: bp.stackTrace,
              }),
            });
          } catch {
            // Ignore network error during fallback
          }

          if (bp.peerHandle) {
            setMessagesByPeer((prev) => ({
              ...prev,
              [bp.peerHandle]: [...(prev[bp.peerHandle] || []), bp.chatMessage],
            }));
          }
          setIncidentReports((prev) => [bp.reportObject, ...prev]);
          setSelectedIncidentTicketId(bp.reportObject.ticketId);
        }
      }
      clearOfflineQueue();
      setOfflineQueue([]);
      setTerminalLogs((prev) => [
        ...prev,
        `[Network Live · Queue Synced] Automatically flushed ${queued.length} queued item(s).`,
      ]);
    } finally {
      setIsSyncingQueue(false);
    }
  };

  // Automatic Network Phase Observer: Actively detects real online / slow / reconnecting / offline phases
  useEffect(() => {
    let isMounted = true;
    let quickRetryTimer: ReturnType<typeof setTimeout> | null = null;

    const markOnlineState = (onlineNow: boolean) => {
      if (!isMounted) return;
      setIsOffline((prevOffline) => {
        if (prevOffline && onlineNow) {
          flushOfflineQueue();
        }
        return !onlineNow;
      });
    };

    const probeLiveNetwork = async () => {
      if (!isMounted) return;
      if (quickRetryTimer) {
        clearTimeout(quickRetryTimer);
        quickRetryTimer = null;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        consecutiveNetFailuresRef.current = 2;
        setNetworkSignalQuality('offline');
        setNetworkLatency(null);
        setNetworkPhase('offline');
        markOnlineState(false);
        return;
      }

      const startTime = performance.now();
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      try {
        // Probe same-origin health endpoint and lightweight internet check in parallel.
        // Using Promise.any ensures BOTH failures actually reject (never masked by .catch(() => null)).
        const originPing = fetch(`/api/v1/health?_ping=${Date.now()}`, {
          method: 'GET',
          cache: 'no-store',
          headers: {
            'Cache-Control': 'no-cache, no-store, must-revalidate',
            Pragma: 'no-cache',
          },
          signal: controller.signal,
        }).then((res) => {
          if (!res) throw new Error('No origin response');
          return res;
        });

        const internetPing = fetch(`https://www.gstatic.com/generate_204?_ping=${Date.now()}`, {
          method: 'GET',
          mode: 'no-cors',
          cache: 'no-store',
          signal: controller.signal,
        });

        await Promise.any([originPing, internetPing]);
        clearTimeout(timeoutId);
        if (!isMounted) return;

        consecutiveNetFailuresRef.current = 0;
        const latency = Math.round(performance.now() - startTime);
        const navConn = (navigator as any)?.connection;
        const effectiveType = typeof navConn?.effectiveType === 'string' ? navConn.effectiveType : '';
        const isConstrainedLink = effectiveType === 'slow-2g' || effectiveType === '2g';

        setNetworkLatency(latency);
        if (isConstrainedLink || latency >= 450) {
          setNetworkSignalQuality('slow');
          setNetworkPhase('slow');
        } else if (latency < 160) {
          setNetworkSignalQuality('strong');
          setNetworkPhase('online');
        } else {
          setNetworkSignalQuality('moderate');
          setNetworkPhase('online');
        }
        markOnlineState(true);
      } catch {
        clearTimeout(timeoutId);
        if (!isMounted) return;

        consecutiveNetFailuresRef.current += 1;
        const browserSaysOffline = typeof navigator !== 'undefined' && !navigator.onLine;

        if (browserSaysOffline || consecutiveNetFailuresRef.current >= 2) {
          setNetworkSignalQuality('offline');
          setNetworkLatency(null);
          setNetworkPhase('offline');
          markOnlineState(false);
        } else {
          setNetworkPhase('reconnecting');
          quickRetryTimer = setTimeout(() => {
            if (isMounted) probeLiveNetwork();
          }, 1200);
        }
      }
    };

    probeLiveNetworkRef.current = probeLiveNetwork;

    const handleOnline = () => {
      if (!isMounted) return;
      consecutiveNetFailuresRef.current = 0;
      setNetworkPhase('reconnecting');
      probeLiveNetwork();
    };

    const handleOffline = () => {
      if (!isMounted) return;
      consecutiveNetFailuresRef.current = 2;
      setNetworkSignalQuality('offline');
      setNetworkLatency(null);
      setNetworkPhase('offline');
      markOnlineState(false);
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'hidden') return;
      probeLiveNetwork();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const navConn = (navigator as any)?.connection;
    if (navConn && typeof navConn.addEventListener === 'function') {
      navConn.addEventListener('change', probeLiveNetwork);
    }

    // Initial check & continuous live network phase observer
    probeLiveNetwork();
    const heartbeat = setInterval(probeLiveNetwork, 4000);

    return () => {
      isMounted = false;
      probeLiveNetworkRef.current = null;
      if (quickRetryTimer) clearTimeout(quickRetryTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      if (navConn && typeof navConn.removeEventListener === 'function') {
        navConn.removeEventListener('change', probeLiveNetwork);
      }
      clearInterval(heartbeat);
    };
  }, []);

  const handleCreateApiKey = async (orgName: string, env: 'live' | 'test') => {
    const generateLocalKey = (mode: 'live' | 'test') => {
      const bytes = new Uint8Array(16);
      if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
        crypto.getRandomValues(bytes);
      } else {
        const seed = Date.now();
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = (seed >> ((i % 4) * 8)) & 0xff;
        }
      }
      const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      return `nrve_${mode}_${hex}`;
    };

    try {
      const currentAuthKey = keyEnvironment === 'test' ? testApiKey : liveApiKey;
      const res = await fetch('/api/v1/keys/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${currentAuthKey}`,
        },
        body: JSON.stringify({
          name: orgName || 'Production Engine Key',
          ownerOrg: 'Third-Party Partner',
          environment: env,
          scopes: ['*'],
        }),
      });
      const data = await res.json().catch(() => ({}));
      const issuedKey = res.ok && data?.apiKey ? String(data.apiKey) : generateLocalKey(env);
      if (env === 'test') {
        setTestApiKey(issuedKey);
      } else {
        setLiveApiKey(issuedKey);
      }
    } catch {
      const fallbackKey = generateLocalKey(env);
      if (env === 'test') {
        setTestApiKey(fallbackKey);
      } else {
        setLiveApiKey(fallbackKey);
      }
    }
  };

  const activePeer: DeveloperPeer | undefined =
    selectedPeerHandle && selectedPeerHandle !== 'nerve-shark'
      ? peers.find((p) => p.handle === selectedPeerHandle)
      : undefined;
  const isSharkChannelActive = !activePeer && selectedPeerHandle === 'nerve-shark';
  const isMutualFollow = activePeer ? activePeer.youFollowThem && activePeer.theyFollowYou : false;
  const hasProofOfWork = activePeer ? activePeer.proofOfWorkCommits >= 15 : true;
  const canOpenP2PChannel = Boolean(
    activePeer &&
      isMutualFollow &&
      hasProofOfWork &&
      !globalFocusSwitch &&
      !activePeer.focusModeOptOut
  );

  const activeRepo: RepositoryContext | undefined =
    repositories[activeRepoKey] || Object.values(repositories)[0];
  const activeFile = activeRepo
    ? activeRepo.files[activeFilePath] || Object.values(activeRepo.files)[0]
    : undefined;
  const displayedCodeLines = activeFile
    ? patchApplied && activeFile.patchedLines
      ? activeFile.patchedLines
      : activeFile.lines
    : [];

  // Dynamically hydrate live GitHub Stars & URL for the active repository
  useEffect(() => {
    const repoSlug = activeRepo?.repo?.trim();
    if (!repoSlug || !repoSlug.includes('/') || isOffline) return;

    const lastFetched = repoStarsLastFetchedRef.current[repoSlug] || 0;
    if (Date.now() - lastFetched < 60_000) return;
    repoStarsLastFetchedRef.current[repoSlug] = Date.now();

    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(
          `https://api.github.com/repos/${repoSlug.replace(/^\/+|\/+$/g, '')}`,
          { headers: { Accept: 'application/vnd.github+json' } }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (cancelled) return;

        const liveStars =
          typeof data?.stargazers_count === 'number' ? data.stargazers_count : undefined;
        const liveUrl =
          typeof data?.html_url === 'string' && data.html_url.trim()
            ? data.html_url
            : `https://github.com/${repoSlug.replace(/^\/+|\/+$/g, '')}`;

        if (liveStars !== undefined || liveUrl) {
          setRepositories((prev) => {
            const existing = prev[repoSlug];
            if (!existing) return prev;
            return {
              ...prev,
              [repoSlug]: {
                ...existing,
                ...(liveStars !== undefined ? { stars: liveStars } : {}),
                htmlUrl: liveUrl,
              },
            };
          });
        }
      } catch {
        // Keep current cached star count if GitHub API is unreachable or rate-limited
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeRepo?.repo, isOffline]);

  const formatStarCount = (count: number): string => {
    if (count >= 10000) return `${(count / 1000).toFixed(1).replace(/\.0$/, '')}k`;
    return count.toLocaleString();
  };

  const getGitHubRepoUrl = (repoObj: RepositoryContext): string =>
    repoObj.htmlUrl || `https://github.com/${repoObj.repo.replace(/^\/+|\/+$/g, '')}`;

  const handleToggleRepoStar = (repoSlug: string) => {
    setStarredRepos((prev) => ({
      ...prev,
      [repoSlug]: !prev[repoSlug],
    }));
  };

  const handleCopyActiveFilePath = () => {
    if (!activeFile) return;
    const fullPath = activeRepo ? `${activeRepo.repo}/${activeFile.path}` : activeFile.path;
    void copyTextToClipboard(fullPath).then((copied) => {
      if (!copied) return;
      setCopiedFilePathFeedback(true);
      if (copiedFilePathTimerRef.current) clearTimeout(copiedFilePathTimerRef.current);
      copiedFilePathTimerRef.current = setTimeout(() => setCopiedFilePathFeedback(false), 1800);
    });
  };

  const activePeerKey = activePeer?.handle || selectedPeerHandle || '';
  const currentMessages = activePeerKey ? messagesByPeer[activePeerKey] || [] : [];
  const trimmedChatSearch = chatMessageSearchQuery.trim();
  const filteredCurrentMessages = trimmedChatSearch
    ? searchChatMessages(currentMessages, trimmedChatSearch).map((m) => m.message)
    : currentMessages;

  const renderHighlightedMessageText = (text: string, query: string): React.ReactNode => {
    const cleanQuery = query.trim();
    if (!cleanQuery) return text;
    const escaped = cleanQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(${escaped})`, 'gi');
    const parts = text.split(regex);
    return parts.map((part, idx) =>
      part.toLowerCase() === cleanQuery.toLowerCase() ? (
        <mark
          key={`${idx}-${part}`}
          className="px-0.5 rounded bg-blue-500/20 text-blue-700 dark:text-blue-300 font-medium"
        >
          {part}
        </mark>
      ) : (
        <React.Fragment key={`${idx}-${part}`}>{part}</React.Fragment>
      )
    );
  };

  const activeSignedInEmail =
    currentUser?.email ||
    emailSession?.email ||
    integrationVerifiedEmail ||
    currentUser?.providerData?.find((p) => p?.email)?.email ||
    '';

  const profileAccountKey =
    currentUser?.uid ||
    emailSession?.uid ||
    (activeSignedInEmail ? activeSignedInEmail.toLowerCase() : '');

  useEffect(() => {
    if (!profileAccountKey) {
      setUserProfile(null);
      return;
    }

    let cancelled = false;
    const storageKey = `nerve_user_profile_v1:${profileAccountKey}`;
    let localProfile: NerveUserProfile | null = null;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          const isLegacySeeded =
            !parsed.syncedFromGitHub &&
            parsed.bio === 'Authenticated Nerve P2P Developer' &&
            parsed.publicRepos === 42 &&
            parsed.followers === 120 &&
            parsed.following === 85;
          if (isLegacySeeded) {
            localStorage.removeItem(storageKey);
          } else {
            const sanitizedHandle =
              !parsed.syncedFromGitHub &&
              String(parsed.githubHandle || '').trim().toLowerCase() === 'developer'
                ? ''
                : String(parsed.githubHandle || '');
            localProfile = {
              ...(parsed as NerveUserProfile),
              githubHandle: sanitizedHandle,
            };
          }
        }
      }
    } catch {
      // Ignore invalid local storage payload
    }

    if (localProfile) {
      setUserProfile(localProfile);
    } else {
      setUserProfile(null);
    }

    if (currentUser) {
      fetchUserProfileFromFirestore(currentUser)
        .then((remote) => {
          if (cancelled || !remote) return;
          setUserProfile((prev) => {
            const base = prev || localProfile;
            const merged: NerveUserProfile = {
              displayName: base?.displayName || remote.displayName || '',
              githubHandle: base?.githubHandle || remote.githubHandle || '',
              avatarUrl: base?.avatarUrl || remote.avatarUrl || '',
              bio: base?.bio ?? remote.bio ?? '',
              company: base?.company ?? remote.company ?? '',
              location: base?.location ?? remote.location ?? '',
              website: base?.website ?? remote.website ?? '',
              pronouns: base?.pronouns ?? remote.pronouns ?? '',
              publicRepos: base?.publicRepos ?? remote.publicRepos ?? 0,
              followers: base?.followers ?? remote.followers ?? 0,
              following: base?.following ?? remote.following ?? 0,
              syncedFromGitHub: Boolean(base?.syncedFromGitHub || remote.syncedFromGitHub),
              updatedAt: base?.updatedAt || new Date().toISOString(),
            };
            try {
              localStorage.setItem(storageKey, JSON.stringify(merged));
            } catch {
              // Ignore storage quota errors
            }
            return merged;
          });
        })
        .catch(() => {
          // Non-fatal fallback
        });
    }

    return () => {
      cancelled = true;
    };
  }, [profileAccountKey, currentUser, activeSignedInEmail]);

  const handleSaveUserProfile = async (nextProfile: NerveUserProfile) => {
    setUserProfile(nextProfile);
    if (profileAccountKey) {
      try {
        localStorage.setItem(
          `nerve_user_profile_v1:${profileAccountKey}`,
          JSON.stringify(nextProfile)
        );
      } catch {
        // Ignore storage quota errors
      }
    }
    if (emailSession && nextProfile.displayName) {
      saveVerifiedEmailSession({
        ...emailSession,
        displayName: nextProfile.displayName,
      });
    }
    if (currentUser) {
      await saveUserProfileToFirestore(currentUser, nextProfile);
    }
  };

  const authenticatedDisplayName = userProfile?.displayName || '';
  const authenticatedAvatarUrl = userProfile?.avatarUrl || '';
  const detectedGitHubHandle = userProfile?.githubHandle || '';
  const effectiveUserProfile: NerveUserProfile = {
    displayName: userProfile?.displayName || '',
    githubHandle: userProfile?.githubHandle || '',
    avatarUrl: userProfile?.avatarUrl || '',
    bio: userProfile?.bio || '',
    company: userProfile?.company || '',
    location: userProfile?.location || '',
    website: userProfile?.website || '',
    pronouns: userProfile?.pronouns || '',
    publicRepos: userProfile?.publicRepos || 0,
    followers: userProfile?.followers || 0,
    following: userProfile?.following || 0,
    syncedFromGitHub: Boolean(userProfile?.syncedFromGitHub),
    updatedAt: userProfile?.updatedAt,
  };
  const currentSenderHandle =
    (detectedGitHubHandle || authenticatedDisplayName)
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-') || 'member';

  const handleOpenConnectedUsersModal = (emailOverride?: string) => {
    const resolvedEmail = (emailOverride || activeSignedInEmail || '').trim();
    setConnectedUsersLookupEmail(resolvedEmail);
    setShowConnectedUsersModal(true);
  };

  const handleSelectConnectedUser = async (login: string) => {
    const clean = login.trim().replace(/^@/, '');
    if (!clean) return;
    const existing = peers.find((p) => p.handle.toLowerCase() === clean.toLowerCase());
    if (existing) {
      setSelectedPeerHandle(existing.handle);
      return;
    }
    try {
      const addedPeer = await addRealGitHubPeerToFirestore(currentUser, clean);
      setPeers((prev) => {
        const dup = prev.some((p) => p.handle.toLowerCase() === addedPeer.handle.toLowerCase());
        return dup ? prev : [addedPeer, ...prev];
      });
      setSelectedPeerHandle(addedPeer.handle);
    } catch (err) {
      console.error('Failed to select connected user:', err);
    }
  };

  const applyReactionToMessageInState = (
    targetPeerHandle: string,
    messageId: string,
    emoji: string,
    userHandle: string
  ) => {
    if (!targetPeerHandle) return;
    setMessagesByPeer((prev) => {
      const peerMsgs = prev[targetPeerHandle] || [];
      const updated = peerMsgs.map((msg) => {
        if (msg.id !== messageId) return msg;
        const existingReactions: ChatReaction[] = msg.reactions ? [...msg.reactions] : [];
        const existingIdx = existingReactions.findIndex((r) => r.emoji === emoji);

        let nextReactions: ChatReaction[];
        if (existingIdx >= 0) {
          const target = existingReactions[existingIdx];
          const hasUser = target.users.includes(userHandle);
          const nextUsers = hasUser
            ? target.users.filter((u) => u !== userHandle)
            : [...target.users, userHandle];

          if (nextUsers.length === 0) {
            nextReactions = existingReactions.filter((_, i) => i !== existingIdx);
          } else {
            nextReactions = existingReactions.map((r, i) =>
              i === existingIdx ? { ...r, count: nextUsers.length, users: nextUsers } : r
            );
          }
        } else {
          nextReactions = [...existingReactions, { emoji, count: 1, users: [userHandle] }];
        }

        return { ...msg, reactions: nextReactions };
      });
      return {
        ...prev,
        [targetPeerHandle]: updated,
      };
    });
  };

  // Initialize Dual-Signaling WebRTC DataChannel & AES-GCM 256-bit E2EE Engine
  const p2pEngine = useP2PEngine({
    roomId: p2pRoomId,
    passphrase: p2pPassphrase,
    localHandle: currentSenderHandle,
    localDisplayName: authenticatedDisplayName || activeSignedInEmail || 'You',
    transportMode: p2pTransportMode,
    onIncomingChatMessage: (peerHandle, incomingMsg) => {
      const targetKey = activePeerKey || peerHandle;
      if (!targetKey) return;
      setMessagesByPeer((prev) => {
        const list = prev[targetKey] || [];
        if (list.some((m) => m.id === incomingMsg.id)) return prev;
        return {
          ...prev,
          [targetKey]: [...list, incomingMsg],
        };
      });
    },
    onIncomingChatEdit: (peerHandle, messageId, newText, editedAt) => {
      const targetKey = activePeerKey || peerHandle;
      setMessagesByPeer((prev) => {
        const next: Record<string, ChatMessage[]> = { ...prev };
        let matchedAny = false;
        for (const key of Object.keys(next)) {
          if (next[key].some((m) => m.id === messageId)) {
            matchedAny = true;
            next[key] = next[key].map((m) =>
              m.id === messageId
                ? {
                    ...m,
                    text: newText,
                    edited: true,
                    editedAt,
                  }
                : m
            );
          }
        }
        if (!matchedAny && targetKey && next[targetKey]) {
          next[targetKey] = next[targetKey].map((m) =>
            m.id === messageId ? { ...m, text: newText, edited: true, editedAt } : m
          );
        }
        return next;
      });
    },
    onIncomingChatDelete: (peerHandle, messageId) => {
      const targetKey = activePeerKey || peerHandle;
      setMessagesByPeer((prev) => {
        const next: Record<string, ChatMessage[]> = { ...prev };
        for (const key of Object.keys(next)) {
          if (next[key].some((m) => m.id === messageId)) {
            next[key] = next[key].filter((m) => m.id !== messageId);
          }
        }
        if (targetKey && next[targetKey]) {
          next[targetKey] = next[targetKey].filter((m) => m.id !== messageId);
        }
        return next;
      });
    },
    onIncomingReaction: (_peerHandle, messageId, emoji, reactingUserHandle) => {
      const targetKey = activePeerKey || _peerHandle;
      if (!targetKey) return;
      applyReactionToMessageInState(targetKey, messageId, emoji, reactingUserHandle);
    },
  });

  // Real-time GitHub Webhook Trigger -> Calls /api/v1/webhooks/github
  const handleTriggerGitHubWebhook = async (
    eventType: 'issues' | 'pull_request',
    targetTicketId?: string
  ) => {
    const ticketIdToUse =
      targetTicketId ||
      selectedIncidentTicketId ||
      incidentReports[0]?.ticketId ||
      `INC-${generateTicketNumber()}`;
    const targetRepoName = activeRepo?.repo || bugRepo || 'owner/repository';
    const targetBranchName = activeRepo?.branch || bugBranch || 'main';
    const targetFileName = activeFile?.path || bugFile || 'src/index.ts';
    const targetLineNum = highlightedLine || 1;

    try {
      const res = await fetch('/api/v1/webhooks/github', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-GitHub-Event': eventType,
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(
          eventType === 'pull_request'
            ? {
                event: 'pull_request',
                action: 'merged',
                ticketId: ticketIdToUse,
                repository: { full_name: targetRepoName },
                pull_request: {
                  number: 1,
                  merged: true,
                  title: `fix: resolve ${ticketIdToUse}`,
                },
              }
            : {
                event: 'issues',
                action: 'opened',
                repository: { full_name: targetRepoName },
                sender: { login: activePeer?.handle || currentSenderHandle },
                filePath: targetFileName,
                lineNumber: targetLineNum,
                issue: {
                  title: `Webhook Issue in ${targetFileName.split('/').pop()}`,
                  body: `Exception at ${targetFileName}:${targetLineNum}`,
                },
              }
        ),
      });
      const data = await res.json();

      if (eventType === 'pull_request') {
        setIncidentReports((prev) =>
          prev.map((rep) =>
            rep.ticketId === ticketIdToUse
              ? {
                  ...rep,
                  status: 'PR Merged & Deployed',
                  mergedAtIso: new Date().toISOString(),
                  systemLogsReport: [
                    ...rep.systemLogsReport,
                    {
                      time: new Date().toLocaleTimeString(),
                      level: 'SUCCESS',
                      event: 'GITHUB_WEBHOOK_PR_MERGED',
                      details: `GitHub Webhook auto-resolved ${ticketIdToUse}`,
                    },
                  ],
                }
              : rep
          )
        );
        setTerminalLogs((prev) => [
          ...prev,
          `[GitHub Webhook] pull_request.merged -> ${ticketIdToUse} resolved.`,
        ]);
      } else if (data.ticketId) {
        const newWhReport: IncidentWorkflowReport = {
          ticketId: data.ticketId,
          repo: targetRepoName,
          branch: targetBranchName,
          filePath: targetFileName,
          lineNumber: targetLineNum,
          summary: data.incident?.summary || 'Webhook: Unhandled exception',
          stackTrace: data.incident?.stackTrace || `Exception at ${targetFileName}:${targetLineNum}`,
          status: 'Investigating',
          timestamp: new Date().toLocaleTimeString(),
          reportedAtIso: new Date().toISOString(),
          architectureBreakdown: {
            serviceLayer: `${targetRepoName} / Webhook Listener`,
            runtime: 'Node.js / Shared Container',
            blastRadius: targetFileName,
            rootCause: `Issue opened at ${targetFileName}:L${targetLineNum}`,
          },
          implementedFix: {
            file: targetFileName,
            author: `${activePeer?.name || currentSenderHandle} & Nerve Shark`,
            diff: `@@ -${targetLineNum},2 +${targetLineNum},4 @@\n+ if (!context) return;\n`,
          },
          systemLogsReport: [
            {
              time: new Date().toLocaleTimeString(),
              level: 'ERROR',
              event: 'GITHUB_WEBHOOK_ISSUE_OPENED',
              details: `Created ${data.ticketId} from GitHub Webhook`,
            },
          ],
        };
        setIncidentReports((prev) => [newWhReport, ...prev]);
        setSelectedIncidentTicketId(data.ticketId);
        if (repositories[targetRepoName]) {
          setRepositories((prev) => ({
            ...prev,
            [targetRepoName]: {
              ...prev[targetRepoName],
              ciStatus: 'Failing',
            },
          }));
        }
        emitCiFailureNotification(
          targetRepoName,
          targetBranchName,
          activeRepo?.latestCommit || 'HEAD',
          `GitHub Webhook (issues.opened) triggered Failing status on ${targetRepoName}.`
        );
        setActiveTab('incidents');
      }
    } catch (err) {
      console.error('Webhook trigger failed:', err);
    }
  };

  // Synchronize Dark Mode on Document Element
  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  const extractDeepLinks = (text: string) => {
    const regex =
      /([a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+)(?:#([a-zA-Z0-9_.-]+))?(?:\/([a-zA-Z0-9_./-]+))?(?::L(\d+))?/g;
    const links: Array<{
      raw: string;
      repo: string;
      branch: string;
      filePath: string;
      lineNumber: number;
    }> = [];
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      const repo = match[1];
      const branch = match[2] || repositories[repo]?.branch || 'main';
      const defaultFile = repositories[repo] ? Object.keys(repositories[repo].files)[0] : 'src/index.ts';
      const filePath = match[3] || defaultFile;
      const lineNumber = match[4] ? parseInt(match[4], 10) : 1;
      links.push({
        raw: match[0],
        repo,
        branch,
        filePath,
        lineNumber,
      });
    }
    return links;
  };

  const handleNavigateDeepLink = async (
    repo: string,
    filePath: string,
    lineNumber: number,
    openTerminal = false
  ) => {
    if (repositories[repo]) {
      setActiveRepoKey(repo);
      const validFile = repositories[repo].files[filePath]
        ? filePath
        : Object.keys(repositories[repo].files)[0];
      setActiveFilePath(validFile);
      setHighlightedLine(lineNumber);
      setIsCodeDrawerOpen(true);
      if (openTerminal) setShowTerminal(true);
      return;
    }

    // Automatically track & mount any repository called out in P2P messaging so peers can deploy all workspace functions together
    await handleTrackExternalRepository({
      fullName: repo,
      description: `Collaborative P2P workspace repository (${repo})`,
      defaultBranch: 'main',
      stars: 100,
      language: detectCodeLanguage(filePath).label,
      openIssues: 1,
    });
    setActiveRepoKey(repo);
    setHighlightedLine(lineNumber || 1);
    setIsCodeDrawerOpen(true);
    if (openTerminal) setShowTerminal(true);
  };

  const handleToggleFollowPeer = async (peerHandle: string) => {
    const targetPeer = peers.find((p) => p.handle === peerHandle);
    const nextFollow = targetPeer ? !targetPeer.youFollowThem : true;

    setPeers((prev) =>
      prev.map((p) => (p.handle === peerHandle ? { ...p, youFollowThem: nextFollow } : p))
    );

    if (targetPeer && currentUser) {
      await updateGitHubPeerFollowInFirestore(currentUser, targetPeer, nextFollow);
    }
  };

  const handleCancelNerveShark = () => {
    sharkRequestIdRef.current += 1;
    if (sharkAbortControllerRef.current) {
      sharkAbortControllerRef.current.abort();
      sharkAbortControllerRef.current = null;
    }
    setIsSharkThinking(false);
  };

  const archiveAndClearChannel = (channelKey: string, includeUnsent = true) => {
    if (!channelKey) return;
    handleCancelNerveShark();

    const closingMsgs = [
      ...(messagesByPeerRef.current[channelKey] || messagesByPeer[channelKey] || []),
    ];
    const closingUnsent = includeUnsent ? (composerTextRef.current || composerText).trim() : '';

    if (closingMsgs.length > 0 || closingUnsent) {
      const isShark = channelKey === 'nerve-shark';
      const peerObj = peersRef.current.find((p) => p.handle === channelKey);
      const channelLabel = isShark
        ? 'Nerve Shark'
        : peerObj
        ? `@${peerObj.handle}`
        : `@${channelKey}`;
      const lastMsg = closingMsgs[closingMsgs.length - 1];
      const preview = closingUnsent
        ? `Draft: ${closingUnsent}`
        : lastMsg?.text
        ? lastMsg.text.slice(0, 140)
        : `${closingMsgs.length} message(s)`;

      const draftEntry: ChatDraftItem = {
        id: `draft-${Date.now()}-${channelKey}`,
        channelKey,
        channelLabel,
        isShark,
        savedAt: new Date().toLocaleTimeString(),
        unsentText: closingUnsent,
        messages: closingMsgs,
        preview,
      };

      setChatDrafts((prev) => {
        const nextDrafts = [draftEntry, ...prev].slice(0, 25);
        try {
          localStorage.setItem('nerve_chat_drafts_v1', JSON.stringify(nextDrafts));
        } catch {
          // Ignore storage error
        }
        return nextDrafts;
      });
    }

    // Synchronously purge ALL entries from ref, state, and localStorage so reopening starts completely fresh
    const nextRefMap = { ...messagesByPeerRef.current };
    delete nextRefMap[channelKey];
    messagesByPeerRef.current = nextRefMap;
    try {
      localStorage.setItem('nerve_p2p_messages_by_peer_v1', JSON.stringify(nextRefMap));
    } catch {
      // Ignore storage error
    }
    setMessagesByPeer((prev) => {
      const next = { ...prev };
      delete next[channelKey];
      return next;
    });

    if (includeUnsent) {
      composerTextRef.current = '';
      setComposerText('');
    }
  };

  const handleCloseActiveChannel = () => {
    const closingKey = activePeerKey || selectedPeerHandleRef.current || selectedPeerHandle;
    if (closingKey) {
      archiveAndClearChannel(closingKey, true);
    } else {
      handleCancelNerveShark();
    }

    selectedPeerHandleRef.current = '';
    setSelectedPeerHandle('');
    composerTextRef.current = '';
    setComposerText('');
    setChatMessageSearchQuery('');
    setEditingMessageId(null);
    setEditingMessageText('');
    setConfirmDeleteMessageId(null);
    setConfirmClearChatAll(false);
    setShowDraftsMenu(false);
    setActiveReactionPickerMessageId(null);
  };

  const handleClearActiveChatEntries = () => {
    const channelKey = activePeerKey;
    if (!channelKey) return;
    handleCancelNerveShark();
    const nextRefMap = { ...messagesByPeerRef.current };
    delete nextRefMap[channelKey];
    messagesByPeerRef.current = nextRefMap;
    try {
      localStorage.setItem('nerve_p2p_messages_by_peer_v1', JSON.stringify(nextRefMap));
    } catch {
      // Ignore storage error
    }
    setMessagesByPeer((prev) => {
      const next = { ...prev };
      delete next[channelKey];
      return next;
    });
    setEditingMessageId(null);
    setEditingMessageText('');
    setConfirmDeleteMessageId(null);
    setActiveReactionPickerMessageId(null);
    setChatMessageSearchQuery('');
    setConfirmClearChatAll(false);
  };

  const handleRestoreDraft = (draft: ChatDraftItem) => {
    selectedPeerHandleRef.current = draft.channelKey;
    setSelectedPeerHandle(draft.channelKey);
    if (draft.messages.length > 0) {
      const mergedMsgs = [
        ...(messagesByPeerRef.current[draft.channelKey] || []),
        ...draft.messages,
      ];
      messagesByPeerRef.current = {
        ...messagesByPeerRef.current,
        [draft.channelKey]: mergedMsgs,
      };
      setMessagesByPeer((prev) => ({
        ...prev,
        [draft.channelKey]: [...(prev[draft.channelKey] || []), ...draft.messages],
      }));
    }
    if (draft.unsentText) {
      composerTextRef.current = draft.unsentText;
      setComposerText(draft.unsentText);
    }
    setChatDrafts((prev) => prev.filter((item) => item.id !== draft.id));
    setShowDraftsMenu(false);
    setTimeout(() => chatComposerInputRef.current?.focus(), 20);
  };

  const handleDeleteDraft = (draftId: string) => {
    setChatDrafts((prev) => prev.filter((item) => item.id !== draftId));
  };

  const handleSendMessage = async (e?: React.FormEvent, overrideText?: string) => {
    if (e) e.preventDefault();
    const rawSource = overrideText !== undefined ? overrideText : composerText;
    const trimmed = rawSource.trim();
    if (!trimmed) return;

    // Support exit/close/cancel syntax to exit active message channel or Nerve Shark
    const exitChannelRegex =
      /^(\/?(exit|close|quit|cancel|leave)|exit\(\)|:q!?)(\s+(chat|message|messages|shark|nerve\s*shark))?$/i;
    if (exitChannelRegex.test(trimmed)) {
      const cancelSharkOnly =
        /^\/?cancel\s+(shark|nerve\s*shark)$/i.test(trimmed) &&
        isSharkThinking &&
        Boolean(activePeer) &&
        !isSharkChannelActive;
      if (cancelSharkOnly) {
        handleCancelNerveShark();
        if (overrideText === undefined) setComposerText('');
      } else {
        handleCloseActiveChannel();
      }
      return;
    }

    // Support 'clr terminal' syntax to reset terminal logs directly
    if (trimmed.toLowerCase() === 'clr terminal') {
      appendLogsToActiveOrTargetSession([]);
      if (overrideText === undefined) setComposerText('');
      return;
    }

    const targetChannelKey =
      canOpenP2PChannel && activePeer
        ? activePeer.handle
        : isSharkChannelActive
        ? 'nerve-shark'
        : '';
    if (!targetChannelKey) return;

    if (overrideText === undefined) {
      setComposerText('');
    }
    const parsedLinks = extractDeepLinks(trimmed);
    const fallbackRepo = activeRepo?.repo || bugRepo || 'owner/repository';
    const fallbackBranch = activeRepo?.branch || bugBranch || 'main';
    const fallbackFile = activeFile?.path || bugFile || 'src/index.ts';
    const fallbackLine = highlightedLine || 1;

    if (trimmed.startsWith('/bug')) {
      const targetLink = parsedLinks[0] || {
        raw: `${fallbackRepo}#${fallbackBranch}/${fallbackFile}:L${fallbackLine}`,
        repo: fallbackRepo,
        branch: fallbackBranch,
        filePath: fallbackFile,
        lineNumber: fallbackLine,
      };
      const summaryText =
        trimmed
          .replace(/^\/bug\s+/, '')
          .replace(targetLink.raw, '')
          .trim() || 'Unhandled exception';

      const newTicketId = `INC-${generateTicketNumber()}`;

      const newTicket: IncidentTicket = {
        ticketId: newTicketId,
        reporterHandle: currentSenderHandle,
        targetRepo: targetLink.repo,
        branch: targetLink.branch,
        filePath: targetLink.filePath,
        lineNumber: targetLink.lineNumber,
        summary: summaryText,
        stackTrace: `Error at ${targetLink.filePath}:${targetLink.lineNumber}`,
        clientPlatform: 'Nerve',
        status: 'Open — Triage Live',
        createdAt: new Date().toLocaleTimeString(),
      };

      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}`,
        senderHandle: currentSenderHandle,
        senderName: authenticatedDisplayName || 'You',
        senderRole: 'self',
        timestamp: isOffline ? 'Queued' : new Date().toLocaleTimeString(),
        text: summaryText,
        parsedLinks: [targetLink],
        incidentTicket: newTicket,
      };

      const newReport: IncidentWorkflowReport = {
        ticketId: newTicketId,
        repo: targetLink.repo,
        branch: targetLink.branch,
        filePath: targetLink.filePath,
        lineNumber: targetLink.lineNumber,
        summary: summaryText,
        stackTrace: `Error at ${targetLink.filePath}:${targetLink.lineNumber}`,
        status: 'Investigating',
        timestamp: new Date().toLocaleTimeString(),
        reportedAtIso: new Date().toISOString(),
        architectureBreakdown: {
          serviceLayer: `${targetLink.repo} / Core`,
          runtime: 'Node.js / Codespace Container',
          blastRadius: targetLink.filePath,
          rootCause: `Exception at line ${targetLink.lineNumber}`,
        },
        implementedFix: {
          file: targetLink.filePath,
          author: `${activePeer?.name || currentSenderHandle} & Nerve Shark`,
          diff: `@@ -${targetLink.lineNumber},2 +${targetLink.lineNumber},4 @@\n+ if (!context) return;\n`,
        },
        systemLogsReport: [
          {
            time: new Date().toLocaleTimeString(),
            level: 'ERROR',
            event: 'INCIDENT_DISPATCHED',
            details: `Reported via /bug on ${targetLink.repo}#${targetLink.branch}`,
          },
        ],
      };

      if (isOffline) {
        const nextQueue = enqueueOfflineAction({
          id: `q-${Date.now()}`,
          type: 'bug_dispatch',
          createdAt: new Date().toISOString(),
          bugPayload: {
            reporterHandle: currentSenderHandle,
            targetRepo: targetLink.repo,
            branch: targetLink.branch,
            filePath: targetLink.filePath,
            lineNumber: targetLink.lineNumber,
            summary: summaryText,
            stackTrace: newReport.stackTrace,
            reportObject: newReport,
            chatMessage: userMsg,
            peerHandle: targetChannelKey,
          },
        });
        setOfflineQueue(nextQueue);
        return;
      }

      setMessagesByPeer((prev) => ({
        ...prev,
        [targetChannelKey]: [...(prev[targetChannelKey] || []), userMsg],
      }));
      if (canOpenP2PChannel && activePeer) {
        p2pEngine.sendEncryptedChatMessage(userMsg);
      }
      setIncidentReports((prev) => [newReport, ...prev]);
      setSelectedIncidentTicketId(newTicketId);
      handleNavigateDeepLink(targetLink.repo, targetLink.filePath, targetLink.lineNumber, true);
      return;
    }

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      senderHandle: currentSenderHandle,
      senderName: authenticatedDisplayName || 'You',
      senderRole: 'self',
      timestamp: isOffline ? 'Queued' : new Date().toLocaleTimeString(),
      text: trimmed,
      parsedLinks: parsedLinks.length > 0 ? parsedLinks : undefined,
    };

    if (isOffline) {
      const nextQueue = enqueueOfflineAction({
        id: `q-${Date.now()}`,
        type: 'message',
        createdAt: new Date().toISOString(),
        peerHandle: targetChannelKey,
        messagePayload: userMsg,
      });
      setOfflineQueue(nextQueue);
      return;
    }

    const nextChannelMsgs = [...(messagesByPeerRef.current[targetChannelKey] || []), userMsg];
    messagesByPeerRef.current = {
      ...messagesByPeerRef.current,
      [targetChannelKey]: nextChannelMsgs,
    };
    setMessagesByPeer((prev) => ({
      ...prev,
      [targetChannelKey]: [...(prev[targetChannelKey] || []), userMsg],
    }));
    if (canOpenP2PChannel && activePeer) {
      p2pEngine.sendEncryptedChatMessage(userMsg);
    }

    if (parsedLinks.length > 0) {
      const first = parsedLinks[0];
      handleNavigateDeepLink(first.repo, first.filePath, first.lineNumber);
    }

    if (
      isSharkChannelActive ||
      trimmed.toLowerCase().includes('@shark') ||
      trimmed.toLowerCase().includes('@copilot')
    ) {
      await handleInvokeNerveShark(trimmed, targetChannelKey);
    }
  };

  const handleOpenNerveSharkChannel = () => {
    if (canOpenP2PChannel && activePeer) {
      const existingDraft = composerText.trim();
      if (existingDraft) {
        const promptWithTag = existingDraft.toLowerCase().includes('@shark')
          ? existingDraft
          : `@shark ${existingDraft}`;
        setComposerText('');
        void handleSendMessage(undefined, promptWithTag);
        return;
      }
      setComposerText('@shark ');
      setTimeout(() => chatComposerInputRef.current?.focus(), 0);
      return;
    }

    if (selectedPeerHandle !== 'nerve-shark') {
      setSelectedPeerHandle('nerve-shark');
    }
    setTimeout(() => chatComposerInputRef.current?.focus(), 0);
  };

  const handleInvokeNerveShark = async (
    customPrompt?: string,
    explicitChannelKey?: string
  ) => {
    const resolvedPrompt = (customPrompt || '').trim();
    if (!resolvedPrompt) {
      handleOpenNerveSharkChannel();
      return;
    }

    const canUsePeer = Boolean(activePeer && canOpenP2PChannel);
    const targetChannelKey =
      explicitChannelKey || (canUsePeer && activePeer ? activePeer.handle : 'nerve-shark');

    if (targetChannelKey === 'nerve-shark' && selectedPeerHandle !== 'nerve-shark') {
      setSelectedPeerHandle('nerve-shark');
    }

    sharkRequestIdRef.current += 1;
    const requestId = sharkRequestIdRef.current;
    if (sharkAbortControllerRef.current) {
      sharkAbortControllerRef.current.abort();
    }
    const controller = new AbortController();
    sharkAbortControllerRef.current = controller;

    setIsSharkThinking(true);
    const targetRepoName = activeRepo?.repo || bugRepo || 'owner/repository';
    const targetBranchName = activeRepo?.branch || bugBranch || 'main';
    const targetFileName = activeFile?.path || bugFile || 'src/index.ts';

    const recentHistory = (messagesByPeer[targetChannelKey] || [])
      .slice(-10)
      .map((m) => ({
        role: m.senderRole === 'copilot' ? ('assistant' as const) : ('user' as const),
        text: m.text,
      }));

    const buildLocalSharkFallback = () => {
      const lower = resolvedPrompt.toLowerCase();
      const wantsCode =
        /\b(fix|patch|bug|error|stack ?trace|refactor|diff|debug|review|optimize|function|typescript|code)\b/.test(
          lower
        ) && !/\b(how do i use|what is nerve|help me understand|getting started|onboarding)\b/.test(lower);

      if (!wantsCode) {
        return {
          mode: 'chat' as const,
          summary:
            'Hi — I am Nerve Shark, your built-in guide and coding assistant.\n\n• Workspace: Track any GitHub/GitLab/Bitbucket repo from the left sidebar, inspect files in the Code drawer, and run commands in the Codespace terminal.\n• Direct Messages: Add a teammate with `+ @peer-handle` for end-to-end encrypted P2P chat.\n• Incidents: Type `/bug` or click New Issue to log a bug with file and line context.\n• Integration: Open the Integration tab to manage Live/Test API keys, SSH keys, SDKs, or ask me integration questions directly there.',
          suggestedPatch: '',
          recommendedTerminalCommand: '',
          prTitle: '',
          suggestedFollowUps: [
            'How do I track a GitHub repo and run tests?',
            'How do E2EE peer chats and /bug tickets work?',
            'How do I set up API keys and SSH keys in Integration?',
          ],
        };
      }

      const focusSnippet = displayedCodeLines
        .slice(Math.max(0, (highlightedLine || 1) - 2), (highlightedLine || 1) + 4)
        .join('\n');
      return {
        mode: 'code' as const,
        summary: `Analyzed ${targetRepoName}#${targetBranchName}/${targetFileName} (L${highlightedLine || 1}) for "${resolvedPrompt}" and prepared a defensive patch.`,
        suggestedPatch: focusSnippet
          ? `// Guarded update for ${targetFileName} (L${highlightedLine || 1})\n${focusSnippet}\n// Added explicit boundary & null-safety check`
          : `// Guarded update for ${targetFileName}\nif (!context) {\n  throw new Error('Missing execution context in ${targetFileName}');\n}`,
        recommendedTerminalCommand: 'npm test',
        prTitle: `fix(${targetFileName.split('/').pop() || 'core'}): stabilize ${targetFileName}`,
        suggestedFollowUps: [
          'Explain what this patch changes',
          'Run tests in the Codespace terminal',
          'How do I open a PR from Incidents?',
        ],
      };
    };

    try {
      let data: any = null;
      try {
        const res = await fetch('/api/v1/copilot/collaborate', {
          method: 'POST',
          signal: controller.signal,
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            prompt: resolvedPrompt,
            mode: 'auto',
            surface: 'workspace',
            history: recentHistory,
            repo: targetRepoName,
            branch: targetBranchName,
            filePath: targetFileName,
            codeSnippet: displayedCodeLines.join('\n'),
            participants: [currentSenderHandle, activePeer?.handle || 'nerve-shark'],
          }),
        });
        if (res.ok) {
          const parsed = await res.json().catch(() => null);
          if (parsed && typeof parsed.summary === 'string' && parsed.summary.trim()) {
            data = parsed;
          }
        }
      } catch (err: any) {
        if (controller.signal.aborted || err?.name === 'AbortError' || requestId !== sharkRequestIdRef.current) {
          return;
        }
        // Use local fallback when backend is unreachable
      }

      if (controller.signal.aborted || requestId !== sharkRequestIdRef.current) {
        return;
      }

      if (!data) {
        data = buildLocalSharkFallback();
      }

      const resolvedMode: 'chat' | 'code' = data.mode === 'code' ? 'code' : 'chat';
      const cleanedPatch = typeof data.suggestedPatch === 'string' ? data.suggestedPatch.trim() : '';
      const followUps = Array.isArray(data.suggestedFollowUps)
        ? data.suggestedFollowUps
            .filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 3)
        : undefined;

      const sharkMsg: ChatMessage = {
        id: `msg-shark-${Date.now()}`,
        senderHandle: 'shark',
        senderName: 'Nerve Shark',
        senderRole: 'copilot',
        timestamp: new Date().toLocaleTimeString(),
        text: data.summary,
        sharkMode: resolvedMode,
        suggestedFollowUps: followUps,
        ...(resolvedMode === 'code' && cleanedPatch
          ? {
              copilotPatch: {
                summary: data.summary,
                suggestedPatch: cleanedPatch,
                recommendedTerminalCommand: data.recommendedTerminalCommand || 'npm test',
                prTitle: data.prTitle || `fix: patch ${targetFileName}`,
                applied: false,
              },
            }
          : {}),
      };

      if (
        controller.signal.aborted ||
        requestId !== sharkRequestIdRef.current ||
        selectedPeerHandleRef.current !== targetChannelKey
      ) {
        return;
      }

      messagesByPeerRef.current = {
        ...messagesByPeerRef.current,
        [targetChannelKey]: [...(messagesByPeerRef.current[targetChannelKey] || []), sharkMsg],
      };
      setMessagesByPeer((prev) => ({
        ...prev,
        [targetChannelKey]: [...(prev[targetChannelKey] || []), sharkMsg],
      }));
      if (canUsePeer && targetChannelKey !== 'nerve-shark') {
        p2pEngine.sendEncryptedChatMessage(sharkMsg);
      }
    } finally {
      if (requestId === sharkRequestIdRef.current) {
        sharkAbortControllerRef.current = null;
        setIsSharkThinking(false);
      }
    }
  };

  const handleStartEditMessage = (msg: ChatMessage) => {
    // Nerve Shark answers are never editable; only user questions can be edited
    if (
      msg.senderRole === 'copilot' ||
      msg.senderHandle === 'nerve-shark' ||
      (isSharkChannelActive && msg.senderRole !== 'self')
    ) {
      return;
    }
    setActiveReactionPickerMessageId(null);
    setConfirmDeleteMessageId(null);
    setEditingMessageId(msg.id);
    setEditingMessageText(msg.text);
  };

  const handleSaveEditMessage = (msgId: string) => {
    const channelKey = activePeerKey;
    const trimmed = editingMessageText.trim();
    if (!channelKey || !trimmed) return;

    const editedAt = new Date().toLocaleTimeString();
    const updatedLinks = extractDeepLinks(trimmed);

    setMessagesByPeer((prev) => ({
      ...prev,
      [channelKey]: (prev[channelKey] || []).map((m) =>
        m.id === msgId
          ? {
              ...m,
              text: trimmed,
              parsedLinks: updatedLinks.length > 0 ? updatedLinks : undefined,
              edited: true,
              editedAt,
            }
          : m
      ),
    }));

    setEditingMessageId(null);
    setEditingMessageText('');

    if (canOpenP2PChannel && activePeer) {
      p2pEngine.sendEncryptedChatEdit(msgId, trimmed, editedAt);
    }
  };

  const handleDeleteMessage = (msgId: string, scope: 'me' | 'both') => {
    const channelKey = activePeerKey;
    if (!channelKey) return;

    setMessagesByPeer((prev) => ({
      ...prev,
      [channelKey]: (prev[channelKey] || []).filter((m) => m.id !== msgId),
    }));

    if (editingMessageId === msgId) {
      setEditingMessageId(null);
      setEditingMessageText('');
    }
    if (confirmDeleteMessageId === msgId) {
      setConfirmDeleteMessageId(null);
    }
    if (activeReactionPickerMessageId === msgId) {
      setActiveReactionPickerMessageId(null);
    }

    if (scope === 'both' && canOpenP2PChannel && activePeer) {
      p2pEngine.sendEncryptedChatDelete(msgId);
    }
  };

  const handleApplyPatchToCodespace = (msgId?: string) => {
    if (msgId && activePeerKey && activeRepo && activeFile) {
      const targetMsg = (messagesByPeer[activePeerKey] || []).find((m) => m.id === msgId);
      const editedPatch = targetMsg?.copilotPatch?.suggestedPatch;
      if (editedPatch && editedPatch.trim()) {
        setRepositories((prev) => {
          const repoObj = prev[activeRepo.repo];
          if (!repoObj || !repoObj.files[activeFile.path]) return prev;
          return {
            ...prev,
            [activeRepo.repo]: {
              ...repoObj,
              files: {
                ...repoObj.files,
                [activeFile.path]: {
                  ...repoObj.files[activeFile.path],
                  patchedLines: editedPatch.split('\n'),
                },
              },
            },
          };
        });
      }
    }
    setPatchApplied(true);
    setIsCodeDrawerOpen(true);
    setShowTerminal(true);
    appendLogsToActiveOrTargetSession((prev) => [
      ...prev,
      `[Nerve Shark Patch Applied] Updated ${activeFile?.path || 'file'}. Run tests to verify.`,
    ]);
    if (msgId && activePeerKey) {
      setMessagesByPeer((prev) => ({
        ...prev,
        [activePeerKey]: (prev[activePeerKey] || []).map((m) =>
          m.id === msgId && m.copilotPatch
            ? { ...m, copilotPatch: { ...m.copilotPatch, applied: true } }
            : m
        ),
      }));
    }
  };

  const QUICK_REACTION_EMOJIS = ['👍', '❤️', '🚀', '👀', '🔥', '💡', '🎉', '💯', '👏', '⚡', '🐛', '✨'];

  const handleToggleMessageReaction = (messageId: string, emoji: string) => {
    const targetPeerKey = activePeerKey;
    if (!targetPeerKey) return;
    const userHandle = currentSenderHandle || 'developer';

    applyReactionToMessageInState(targetPeerKey, messageId, emoji, userHandle);
    if (canOpenP2PChannel && activePeer) {
      p2pEngine.sendEncryptedReaction(messageId, emoji);
    }
  };

  const handleRunCodespaceCommand = async (
    cmd: string,
    explicitInstanceId?: string,
    explicitSubTabKey?: TerminalSubTabKey
  ) => {
    const cleanCmd = cmd.trim();
    if (!cleanCmd) return;
    const targetInst =
      terminalInstances.find((t) => t.id === explicitInstanceId) ||
      activeTerminalInstance;
    const targetInstId = targetInst.id;
    const autoSubKey = classifyTerminalCommandRoute(cleanCmd);
    const targetSubKey = explicitSubTabKey || autoSubKey;

    // Automatically focus the terminal instance (primary or secondary) and auto-route to Build or Logs
    setActiveTerminalInstanceId(targetInstId);
    if (!explicitSubTabKey && targetInst.activeSubTab !== targetSubKey) {
      setTerminalInstances((prev) =>
        prev.map((inst) =>
          inst.id === targetInstId ? { ...inst, activeSubTab: targetSubKey } : inst
        )
      );
    }

    // Keep log auto-scroll locked to bottom when executing a command
    isTerminalAtBottomRef.current = true;

    // Activate Codespace process telemetry window so CPU & Memory usage updates every few seconds
    setCodespaceProcessActive(true);
    if (codespaceProcessTimerRef.current) {
      clearTimeout(codespaceProcessTimerRef.current);
    }
    codespaceProcessTimerRef.current = setTimeout(() => {
      setCodespaceProcessActive(false);
    }, 12000);

    // Record command in terminal history for Up/Down arrow navigation & live suggestion engine
    setTerminalCommandHistory((prev) => {
      const next = prev[prev.length - 1] === cleanCmd ? prev : [...prev, cleanCmd];
      return next.slice(-50);
    });
    setTerminalHistoryIndex(-1);
    terminalDraftRef.current = '';

    // Support 'clr terminal' syntax to completely clear both Build and Logs on the active terminal
    if (cleanCmd.toLowerCase() === 'clr terminal') {
      handleClearActiveTerminal(targetInstId);
      return;
    }

    const targetRepoName = activeRepo?.repo || bugRepo || 'workspace';
    const cleanRepoShort = targetRepoName.split('/')[1] || targetRepoName;
    const isPowerShellSyntax =
      /\b(invoke-webrequest|iwr|invoke-restmethod|irm|get-process|test-connection|select-object)\b/i.test(
        cleanCmd
      ) || /^curl\.exe\b/i.test(cleanCmd);
    const plainPromptHeader = isPowerShellSyntax
      ? `PS C:\\${cleanRepoShort}> ${cleanCmd}`
      : `codespace@${cleanRepoShort}[${targetSubKey}]:$ ${cleanCmd}`;
    const commandHeaderLine = `\x1b[36m${plainPromptHeader}\x1b[0m`;

    // Pipe command execution to P2P Encrypted Terminal Log Streamer
    p2pEngine.sendEncryptedTerminalLog(plainPromptHeader, 'stdout');

    // Built-in Interactive Command Shell Dispatcher
    const cmdTokens = cleanCmd.split(/\s+/);
    const primaryCmd = cmdTokens[0].toLowerCase();
    const cmdArg = cleanCmd.slice(cmdTokens[0].length).trim();

    if (primaryCmd === 'clear' || primaryCmd === 'cls') {
      setTerminalExecutionAnalysis(null);
      setExecutionContinuousRuns([]);
      setRepoContinuousRuns([]);
      setActiveExecRunId(null);
      setActiveRepoRunId(null);
      setIsDisplayBoardSwapped(false);
      setIsDisplayBoardExpandedAll(false);
      setPreSplitDisplayMode('repo');
      setDisplayBoardMode('repo');
      setTerminalInstances((prev) =>
        prev.map((inst) =>
          inst.id === targetInstId
            ? {
                ...inst,
                subTabs: {
                  ...inst.subTabs,
                  [targetSubKey]: {
                    ...inst.subTabs[targetSubKey],
                    logs: [],
                    isRunning: false,
                    input: '',
                    lastExitCode: null,
                    lastCommand: undefined,
                  },
                },
              }
            : inst
        )
      );
      return;
    }

    if (primaryCmd === 'help') {
      const helpOutput = [
        '\x1b[1;36m=== Nerve Live CLI (Network, Security Audit & GitHub) ===\x1b[0m',
        '\x1b[33mNavigation & UI:\x1b[0m',
        '  \x1b[32mAlt+T / Alt+W\x1b[0m             New / close terminal session tab',
        '  \x1b[32mclear, cls, theme, history\x1b[0m Clear logs, change ANSI theme, or view history',
        '\x1b[33mReal Security & Network Probes:\x1b[0m',
        '  \x1b[32mcurl -i -A "agent" <url>\x1b[0m  Live HTTP request (real headers & body)',
        '  \x1b[32mInvoke-WebRequest ...\x1b[0m     Live PowerShell HTTP probe (iwr / irm)',
        '  \x1b[32manchor test <url>\x1b[0m         Live HTTPS, security headers, TLS & DNS audit',
        '  \x1b[32msecurity audit <url|repo>\x1b[0m Live CORS/cookie audit or OSV.dev CVE scan',
        '  \x1b[32mssl check <host>\x1b[0m          Live TLS handshake, cipher & cert SHA-256',
        '  \x1b[32mping / Test-Connection\x1b[0m    Live DNS & TCP/443 reachability check',
        '  \x1b[32mjwt decode <token>\x1b[0m        Decode JWT header & payload',
        '\x1b[33mReal GitHub Repository Commands:\x1b[0m',
        '  \x1b[32mgit status / log / diff\x1b[0m   Inspect real commits, branches & diffs',
        '  \x1b[32mnpm test / gh run list\x1b[0m    Inspect real GitHub Actions workflow runs',
        '  \x1b[32mgh pr list / create\x1b[0m       List or create real GitHub Pull Requests',
        '  \x1b[32mls / cat <file>\x1b[0m           Browse real repository files',
        '  \x1b[32mnetstat / ps / Get-Process\x1b[0m Live server runtime & network interfaces',
      ].join('\n');

      appendLogsToActiveOrTargetSession(
        (prev) => [...prev, commandHeaderLine, helpOutput],
        targetInstId,
        targetSubKey
      );
      return;
    }

    if (primaryCmd === 'echo') {
      appendLogsToActiveOrTargetSession(
        (prev) => [...prev, commandHeaderLine, cmdArg],
        targetInstId,
        targetSubKey
      );
      return;
    }

    if (primaryCmd === 'theme') {
      const availableThemes: AnsiColorSchemeId[] = [
        'cyber-dark',
        'dracula',
        'monokai',
        'nord',
        'vscode-dark',
        'solarized',
      ];
      if (!cmdArg) {
        appendLogsToActiveOrTargetSession(
          (prev) => [
            ...prev,
            commandHeaderLine,
            `Current theme: \x1b[1;36m${ansiColorScheme}\x1b[0m\nAvailable: ${availableThemes.join(', ')}\nUsage: theme <name>`,
          ],
          targetInstId,
          targetSubKey
        );
        return;
      }
      const requestedTheme = cmdArg.toLowerCase() as AnsiColorSchemeId;
      if (availableThemes.includes(requestedTheme)) {
        setAnsiColorScheme(requestedTheme);
        appendLogsToActiveOrTargetSession(
          (prev) => [
            ...prev,
            commandHeaderLine,
            `\x1b[32mANSI color scheme set to:\x1b[0m ${requestedTheme}`,
          ],
          targetInstId,
          targetSubKey
        );
      } else {
        appendLogsToActiveOrTargetSession(
          (prev) => [
            ...prev,
            commandHeaderLine,
            `\x1b[31mUnknown theme '${cmdArg}'.\x1b[0m Available: ${availableThemes.join(', ')}`,
          ],
          targetInstId,
          targetSubKey
        );
      }
      return;
    }

    if (primaryCmd === 'history') {
      const histLines = terminalCommandHistory.map(
        (c, idx) => `  \x1b[36m${(idx + 1).toString().padStart(3)}\x1b[0m  ${c}`
      );
      appendLogsToActiveOrTargetSession(
        (prev) => [
          ...prev,
          commandHeaderLine,
          histLines.length > 0
            ? histLines.join('\n')
            : 'No command history recorded yet.',
        ],
        targetInstId,
        targetSubKey
      );
      return;
    }

    const isBuildRelatedCmd = autoSubKey === 'build';

    setShowTerminal(true);
    setTerminalInstances((prev) =>
      prev.map((inst) =>
        inst.id === targetInstId
          ? {
              ...inst,
              activeSubTab: !explicitSubTabKey ? targetSubKey : inst.activeSubTab,
              subTabs: {
                ...inst.subTabs,
                [targetSubKey]: {
                  ...inst.subTabs[targetSubKey],
                  isRunning: true,
                  input: '',
                },
                ...(isBuildRelatedCmd && targetSubKey !== 'build'
                  ? {
                      build: {
                        ...inst.subTabs.build,
                        isRunning: true,
                      },
                    }
                  : {}),
              },
            }
          : inst
      )
    );
    const targetBranchName = activeRepo?.branch || bugBranch || 'main';
    const activeIncidentForTarget = incidentReports.find(
      (r) => r.ticketId === selectedIncidentTicketId
    );
    const fallbackTargetUrl = activeIncidentForTarget?.targetUrl || bugTargetUrl || '';
    const cachedGhToken = getCachedGitHubAccessToken() || '';

    try {
      let outputText = '';
      let executionExitCode = 0;
      let telemetryData: { cpuPercent: number; memoryMb: number } | null = null;

      try {
        const res = await fetch('/api/v1/codespaces/execute', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
            ...(cachedGhToken ? { 'x-github-token': cachedGhToken } : {}),
          },
          body: JSON.stringify({
            command: cmd,
            repo: targetRepoName,
            branch: targetBranchName,
            targetUrl: fallbackTargetUrl,
          }),
        });
        const data = await res.json().catch(() => null);
        if (typeof data?.output === 'string') {
          outputText = data.output;
        }
        if (typeof data?.exitCode === 'number') {
          executionExitCode = data.exitCode;
        } else if (!res.ok) {
          executionExitCode = 1;
        }
        if (
          data?.telemetry &&
          typeof data.telemetry.cpuPercent === 'number' &&
          typeof data.telemetry.memoryMb === 'number'
        ) {
          telemetryData = data.telemetry;
        }
      } catch {
        // Fallback to offline evaluator (never fabricates results)
      }

      if (!outputText) {
        const clientEval = evaluateClientTerminalCommand(
          cmd,
          targetRepoName,
          targetBranchName,
          false
        );
        outputText = clientEval.output;
        executionExitCode = clientEval.exitCode;
        telemetryData = clientEval.telemetry;
      }

      if (telemetryData) {
        setCodespaceResourceMetrics({
          cpuPercent: telemetryData.cpuPercent,
          memoryMb: telemetryData.memoryMb,
        });
      }

      appendLogsToActiveOrTargetSession(
        (prev) => [...prev, commandHeaderLine, outputText],
        targetInstId,
        targetSubKey
      );

      // If a build/test command was executed while viewing 'logs', also update 'build' so the Build Summary View reflects the latest output
      if (isBuildRelatedCmd && targetSubKey !== 'build') {
        appendLogsToActiveOrTargetSession(
          (prev) => [...prev, commandHeaderLine, outputText],
          targetInstId,
          'build'
        );
      }

      setTerminalInstances((prev) =>
        prev.map((inst) =>
          inst.id === targetInstId
            ? {
                ...inst,
                status: executionExitCode === 0 ? 'success' : 'error',
                subTabs: {
                  ...inst.subTabs,
                  [targetSubKey]: {
                    ...inst.subTabs[targetSubKey],
                    lastExitCode: executionExitCode,
                    lastCommand: cleanCmd,
                  },
                  ...(isBuildRelatedCmd && targetSubKey !== 'build'
                    ? {
                        build: {
                          ...inst.subTabs.build,
                          lastExitCode: executionExitCode,
                          lastCommand: cleanCmd,
                        },
                      }
                    : {}),
                },
              }
            : inst
        )
      );

      const passed = executionExitCode === 0;
      const lowerCmd = cmd.toLowerCase();
      const analysis = analyzeTerminalExecutionOutput(cmd, outputText, executionExitCode);
      const continuousRun: TerminalContinuousRun = {
        id: `run-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        command: cleanCmd,
        executedAt: new Date().toLocaleTimeString(),
        exitCode: executionExitCode,
        analysis,
      };
      const isRepoCmd =
        Boolean(activeRepo) && isRepoFocusedTerminalCommand(cmd, activeRepo?.repo);

      if (displayBoardMode === 'split' && activeRepo && isRepoCmd) {
        // Continuous input for Repo workflow updates the Repos pane (whichever side left/right it occupies)
        setRepoContinuousRuns((prev) => [...prev, continuousRun].slice(-12));
        setActiveRepoRunId(continuousRun.id);
        setDisplayBoardMode('split');
      } else {
        setTerminalExecutionAnalysis(analysis);
        setExecutionContinuousRuns((prev) => [...prev, continuousRun].slice(-12));
        setActiveExecRunId(continuousRun.id);
        setDisplayBoardMode((prev) =>
          prev === 'split' && activeRepo ? 'split' : 'test'
        );
      }
      const isProbeOrSecurityCmd =
        lowerCmd.startsWith('curl') ||
        lowerCmd.includes('invoke-webrequest') ||
        lowerCmd.includes('iwr') ||
        lowerCmd.startsWith('anchor') ||
        lowerCmd.startsWith('security audit') ||
        lowerCmd.startsWith('npm audit') ||
        lowerCmd.startsWith('ssl check') ||
        lowerCmd.startsWith('ping') ||
        lowerCmd.startsWith('test-connection') ||
        lowerCmd.startsWith('jwt decode') ||
        lowerCmd.includes('urllib');

      if (lowerCmd.includes('npm test') || lowerCmd.startsWith('gh run') || cmd.startsWith('gh pr create') || isProbeOrSecurityCmd) {
        if (repositories[targetRepoName] && !isProbeOrSecurityCmd) {
          setRepositories((prev) => ({
            ...prev,
            [targetRepoName]: {
              ...prev[targetRepoName],
              ciStatus: passed ? 'Passing' : 'Failing',
            },
          }));
        }

        setIncidentReports((prev) =>
          prev.map((rep) => {
            const matchesRepo =
              (!rep.issueType || rep.issueType === 'repository') &&
              rep.repo === targetRepoName &&
              (lowerCmd.includes('npm test') || lowerCmd.startsWith('gh run') || cmd.startsWith('gh pr create'));
            const matchesAppOrSec =
              isProbeOrSecurityCmd &&
              (rep.issueType === 'app_endpoint' || rep.issueType === 'security_audit') &&
              (rep.ticketId === selectedIncidentTicketId ||
                (rep.targetUrl && cmd.includes(rep.targetUrl)) ||
                (rep.verificationCommand && cmd === rep.verificationCommand));

            if (matchesRepo) {
              return {
                ...rep,
                status:
                  passed && cmd.startsWith('gh pr create')
                    ? 'PR Merged & Deployed'
                    : passed
                    ? 'Testing Fix'
                    : 'Investigating',
                mergedAtIso:
                  passed && cmd.startsWith('gh pr create')
                    ? new Date().toISOString()
                    : rep.mergedAtIso,
                systemLogsReport: [
                  ...rep.systemLogsReport,
                  {
                    time: new Date().toLocaleTimeString(),
                    level: passed ? 'SUCCESS' : 'ERROR',
                    event:
                      passed && cmd.startsWith('gh pr create')
                        ? 'PR_CREATED'
                        : passed
                        ? 'CI_CHECKS_PASSED'
                        : 'CI_CHECKS_FAILED',
                    details: `Executed '${cmd}' (exit ${executionExitCode})`,
                  },
                ],
              };
            }
            if (matchesAppOrSec) {
              return {
                ...rep,
                status: isIncidentResolvedStatus(rep.status)
                  ? rep.status
                  : passed
                  ? 'Testing Fix'
                  : 'Investigating',
                systemLogsReport: [
                  ...rep.systemLogsReport,
                  {
                    time: new Date().toLocaleTimeString(),
                    level: passed ? 'SUCCESS' : 'ERROR',
                    event:
                      rep.issueType === 'security_audit'
                        ? passed
                          ? 'SECURITY_AUDIT_PASSED'
                          : 'SECURITY_AUDIT_FAILED'
                        : passed
                        ? 'APP_ENDPOINT_PROBE_PASSED'
                        : 'APP_ENDPOINT_PROBE_FAILED',
                    details: `Executed '${cmd}' (exit ${executionExitCode})`,
                  },
                ],
              };
            }
            return rep;
          })
        );
      }
    } finally {
      setTerminalInstances((prev) =>
        prev.map((inst) =>
          inst.id === targetInstId
            ? {
                ...inst,
                subTabs: {
                  ...inst.subTabs,
                  [targetSubKey]: {
                    ...inst.subTabs[targetSubKey],
                    isRunning: false,
                  },
                  ...(isBuildRelatedCmd && targetSubKey !== 'build'
                    ? {
                        build: {
                          ...inst.subTabs.build,
                          isRunning: false,
                        },
                      }
                    : {}),
                },
              }
            : inst
        )
      );
    }
  };

  const handleTerminalInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab' && commandSuggestions.length > 0) {
      e.preventDefault();
      setTerminalInput(commandSuggestions[0]);
      setTerminalHistoryIndex(-1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (terminalCommandHistory.length === 0) return;
      if (terminalHistoryIndex === -1) {
        terminalDraftRef.current = terminalInput;
        const nextIdx = terminalCommandHistory.length - 1;
        setTerminalHistoryIndex(nextIdx);
        setTerminalInput(terminalCommandHistory[nextIdx]);
      } else if (terminalHistoryIndex > 0) {
        const nextIdx = terminalHistoryIndex - 1;
        setTerminalHistoryIndex(nextIdx);
        setTerminalInput(terminalCommandHistory[nextIdx]);
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (terminalHistoryIndex === -1) return;
      if (terminalHistoryIndex < terminalCommandHistory.length - 1) {
        const nextIdx = terminalHistoryIndex + 1;
        setTerminalHistoryIndex(nextIdx);
        setTerminalInput(terminalCommandHistory[nextIdx]);
      } else {
        setTerminalHistoryIndex(-1);
        setTerminalInput(terminalDraftRef.current);
      }
    }
  };

  const handleShareFileToChat = () => {
    if (!activeRepo || !activeFile || !activePeer || !canOpenP2PChannel) return;

    const totalLines = displayedCodeLines.length;
    const focusLine = Math.min(Math.max(1, highlightedLine || 1), Math.max(1, totalLines));
    const startIdx = Math.max(0, focusLine - 5);
    const endIdx = Math.min(totalLines, startIdx + 10);
    const snippetLines = displayedCodeLines.slice(startIdx, endIdx);
    const startLineNumber = startIdx + 1;
    const detectedLang = detectCodeLanguage(activeFile.path, activeFile.language);
    const rawPointer = `${activeRepo.repo}#${activeRepo.branch}/${activeFile.path}:L${focusLine}`;

    const shareMsg: ChatMessage = {
      id: `msg-share-${Date.now()}`,
      senderHandle: currentSenderHandle,
      senderName: authenticatedDisplayName || 'You',
      senderRole: 'self',
      timestamp: isOffline ? 'Queued' : new Date().toLocaleTimeString(),
      text: `Shared file snippet from ${rawPointer}`,
      parsedLinks: [
        {
          raw: rawPointer,
          repo: activeRepo.repo,
          branch: activeRepo.branch,
          filePath: activeFile.path,
          lineNumber: focusLine,
        },
      ],
      sharedCodeSnippet: {
        repo: activeRepo.repo,
        branch: activeRepo.branch,
        filePath: activeFile.path,
        language: detectedLang.label,
        startLine: startLineNumber,
        highlightedLine: focusLine,
        lines: snippetLines,
      },
    };

    if (isOffline) {
      const nextQueue = enqueueOfflineAction({
        id: `q-${Date.now()}`,
        type: 'message',
        createdAt: new Date().toISOString(),
        peerHandle: activePeer.handle,
        messagePayload: shareMsg,
      });
      setOfflineQueue(nextQueue);
    } else {
      setMessagesByPeer((prev) => ({
        ...prev,
        [activePeer.handle]: [...(prev[activePeer.handle] || []), shareMsg],
      }));
    }

    setSharedFileFeedback(true);
    setTimeout(() => setSharedFileFeedback(false), 1800);
  };

  const handleApplyLastTerminalToIssueModal = (forceCategory?: IncidentIssueCategory) => {
    const lastCmd = terminalCommandHistory[terminalCommandHistory.length - 1] || '';
    const lowerCmd = lastCmd.toLowerCase();
    const urlMatch = lastCmd.match(/https?:\/\/[^\s"'\)]+/i);
    const detectedUrl = urlMatch ? urlMatch[0].replace(/['"]/g, '') : '';

    const isSecCmd =
      lowerCmd.startsWith('anchor') ||
      lowerCmd.startsWith('security') ||
      lowerCmd.startsWith('ssl') ||
      lowerCmd.startsWith('jwt') ||
      lowerCmd.startsWith('netstat');
    const isHttpCmd =
      lowerCmd.startsWith('curl') ||
      lowerCmd.includes('invoke-webrequest') ||
      lowerCmd.includes('iwr') ||
      lowerCmd.includes('urllib') ||
      Boolean(detectedUrl);

    const nextCategory: IncidentIssueCategory =
      forceCategory ||
      (isSecCmd ? 'security_audit' : isHttpCmd ? 'app_endpoint' : 'repository');

    setBugIssueType(nextCategory);
    if (lastCmd) {
      setBugVerificationCommand(lastCmd);
    }
    if (detectedUrl) {
      setBugTargetUrl(detectedUrl);
      try {
        const parsed = new URL(detectedUrl);
        setBugFile(parsed.pathname || '/');
      } catch {
        // ignore URL parse error
      }
    } else if (nextCategory === 'security_audit' && !bugTargetUrl) {
      setBugTargetUrl('nerve-enclave://security');
    }

    const activeTermLogs =
      activeTerminalInstance.subTabs[activeTerminalInstance.activeSubTab]?.logs || [];
    if (activeTermLogs.length > 0 && !bugStackTrace.trim()) {
      const stripped = activeTermLogs
        .slice(-12)
        .map((line) => line.replace(/\x1b\[[0-9;]*m/g, ''))
        .join('\n');
      setBugStackTrace(stripped);
    }
  };

  const handleOpenBugModalFromTerminal = () => {
    handleApplyLastTerminalToIssueModal();
    setShowBugModal(true);
  };

  const handleDispatchBugModal = async (e: React.FormEvent) => {
    e.preventDefault();
    const issueType = bugIssueType;
    const isApp = issueType === 'app_endpoint';
    const isSec = issueType === 'security_audit';
    const isNonRepo = isApp || isSec;

    let derivedHostOrRepo = bugRepo.trim() || activeRepo?.repo || 'owner/repository';
    let derivedEndpointOrFile = bugFile.trim() || activeFile?.path || 'src/index.ts';
    const cleanUrl = bugTargetUrl.trim();

    if (isNonRepo) {
      if (cleanUrl) {
        try {
          const normalized = /^https?:\/\//i.test(cleanUrl)
            ? cleanUrl
            : `https://${cleanUrl}`;
          const parsedUrl = new URL(normalized);
          derivedHostOrRepo = parsedUrl.host || cleanUrl;
          if (!bugFile.trim() || bugFile === activeFile?.path || bugFile === 'src/index.ts') {
            derivedEndpointOrFile = parsedUrl.pathname || '/';
          }
        } catch {
          derivedHostOrRepo = cleanUrl;
          derivedEndpointOrFile = bugFile.trim() || '/';
        }
      } else {
        derivedHostOrRepo = isSec ? 'security-enclave' : 'tested-app';
        derivedEndpointOrFile = bugFile.trim() || '/';
      }
    }

    const targetRepo = derivedHostOrRepo;
    const targetBranch = isSec
      ? bugSeverity
      : isApp
      ? bugHttpMethod || 'GET'
      : bugBranch.trim() || activeRepo?.branch || 'main';
    const targetFile = derivedEndpointOrFile;
    const targetSummary =
      bugSummary.trim() ||
      (isSec
        ? 'Security audit finding'
        : isApp
        ? 'Tested app endpoint anomaly'
        : 'Unhandled exception');
    const targetTrace =
      bugStackTrace.trim() ||
      (isNonRepo
        ? `Probe failed against ${cleanUrl || targetRepo} (${bugVerificationCommand.trim() || 'CLI security check'})`
        : `Error at ${targetFile}:${bugLine}`);
    const verificationCmd =
      bugVerificationCommand.trim() ||
      (isSec
        ? `security audit ${cleanUrl || targetRepo}`
        : isApp
        ? `curl -i ${cleanUrl || `https://${targetRepo}${targetFile}`}`
        : 'npm test');
    const newTicketId = `INC-${generateTicketNumber()}`;

    const newTicket: IncidentTicket = {
      ticketId: newTicketId,
      reporterHandle: currentSenderHandle,
      issueType,
      targetUrl: isNonRepo ? cleanUrl || targetRepo : undefined,
      httpMethod: isApp ? bugHttpMethod || 'GET' : undefined,
      severity: isSec ? bugSeverity : undefined,
      verificationCommand: verificationCmd,
      targetRepo,
      branch: targetBranch,
      filePath: targetFile,
      lineNumber: bugLine,
      summary: targetSummary,
      stackTrace: targetTrace,
      clientPlatform: 'Nerve',
      status: 'Open — Triage Live',
      createdAt: new Date().toLocaleTimeString(),
    };

    const rawLink = `${targetRepo}#${targetBranch}/${targetFile}:L${bugLine}`;
    const newMsg: ChatMessage = {
      id: `msg-bug-${Date.now()}`,
      senderHandle: currentSenderHandle,
      senderName: authenticatedDisplayName || 'You',
      senderRole: 'self',
      timestamp: isOffline ? 'Queued' : new Date().toLocaleTimeString(),
      text: targetSummary,
      parsedLinks: isNonRepo
        ? []
        : [
            {
              raw: rawLink,
              repo: targetRepo,
              branch: targetBranch,
              filePath: targetFile,
              lineNumber: bugLine,
            },
          ],
      incidentTicket: newTicket,
    };

    const defaultDiff = isSec
      ? `@@ -1,4 +1,6 @@\n # Security Policy Hardening (${cleanUrl || targetRepo})\n+ Strict-Transport-Security: max-age=31536000; includeSubDomains\n+ X-Frame-Options: DENY\n+ X-Content-Type-Options: nosniff\n`
      : isApp
      ? `@@ -1,4 +1,6 @@\n # Endpoint Handler Guard (${targetFile})\n+ if (!req.headers['user-agent']) return res.status(403).json({ error: 'INVALID_CLIENT' });\n+ res.setHeader('X-Content-Type-Options', 'nosniff');\n`
      : `@@ -${bugLine},2 +${bugLine},4 @@\n+ if (!requestContext) return;\n`;

    const newReport: IncidentWorkflowReport = {
      ticketId: newTicketId,
      issueType,
      targetUrl: isNonRepo ? cleanUrl || targetRepo : undefined,
      httpMethod: isApp ? bugHttpMethod || 'GET' : undefined,
      severity: isSec ? bugSeverity : undefined,
      securityProtocol: isSec ? bugSecurityProtocol.trim() || 'TLSv1.3 / Security Headers' : undefined,
      verificationCommand: verificationCmd,
      repo: targetRepo,
      branch: targetBranch,
      filePath: targetFile,
      lineNumber: bugLine,
      summary: targetSummary,
      stackTrace: targetTrace,
      status: 'Investigating',
      timestamp: new Date().toLocaleTimeString(),
      reportedAtIso: new Date().toISOString(),
      architectureBreakdown: {
        serviceLayer: isSec
          ? `${targetRepo} Security Enclave`
          : isApp
          ? `${targetRepo} App Endpoint (${bugHttpMethod || 'GET'})`
          : `${targetRepo.split('/')[1] || targetRepo} Service`,
        runtime: isSec
          ? 'Security Audit / Zero-Knowledge Enclave'
          : isApp
          ? 'Tested App / HTTP Edge Probe'
          : 'Node.js / Cloud Codespace',
        blastRadius: isNonRepo ? cleanUrl || targetFile : targetFile,
        rootCause: isSec
          ? `${bugSeverity} security finding on ${cleanUrl || targetRepo}`
          : isApp
          ? `Endpoint anomaly on ${bugHttpMethod || 'GET'} ${cleanUrl || targetFile}`
          : `Exception in ${targetFile} at line ${bugLine}`,
      },
      implementedFix: {
        file: isNonRepo ? `${targetRepo}${targetFile.startsWith('/') ? targetFile : `/${targetFile}`}` : targetFile,
        author: `${activePeer?.name || currentSenderHandle} & Nerve Shark`,
        diff: defaultDiff,
      },
      systemLogsReport: [
        {
          time: new Date().toLocaleTimeString(),
          level: 'ERROR',
          event: isSec
            ? 'SECURITY_AUDIT_FILED'
            : isApp
            ? 'APP_ISSUE_FILED'
            : 'INCIDENT_FILED',
          details: `Dispatched by ${currentSenderHandle} on ${isNonRepo ? cleanUrl || targetRepo : `${targetRepo}#${targetBranch}`}`,
        },
      ],
    };

    if (isOffline) {
      const nextQueue = enqueueOfflineAction({
        id: `q-${Date.now()}`,
        type: 'bug_dispatch',
        createdAt: new Date().toISOString(),
        bugPayload: {
          reporterHandle: currentSenderHandle,
          targetRepo,
          branch: targetBranch,
          filePath: targetFile,
          lineNumber: bugLine,
          summary: targetSummary,
          stackTrace: targetTrace,
          reportObject: newReport,
          chatMessage: newMsg,
          peerHandle: activePeer?.handle || '',
        },
      });
      setOfflineQueue(nextQueue);
      setShowBugModal(false);
      return;
    }

    if (activePeer) {
      setMessagesByPeer((prev) => ({
        ...prev,
        [activePeer.handle]: [...(prev[activePeer.handle] || []), newMsg],
      }));
    }
    setIncidentReports((prev) => [newReport, ...prev]);
    setSelectedIncidentTicketId(newTicketId);
    setShowBugModal(false);
    setActiveTab('incidents');
  };

  const handleResolveIncidentWithPR = async (ticketId: string) => {
    const targetReport = incidentReports.find((r) => r.ticketId === ticketId);
    const isNonRepoIssue =
      targetReport?.issueType === 'app_endpoint' ||
      targetReport?.issueType === 'security_audit';

    setPatchApplied(true);
    setIsCodeDrawerOpen(true);

    if (isNonRepoIssue) {
      const verifyCmd =
        targetReport?.verificationCommand ||
        (targetReport?.issueType === 'security_audit'
          ? `security audit ${targetReport?.targetUrl || targetReport?.repo}`
          : `curl -i ${targetReport?.targetUrl || targetReport?.repo}`);
      await handleRunCodespaceCommand(verifyCmd);
    } else {
      await handleRunCodespaceCommand('git status && npm test');
    }

    if (activePeer) {
      setMessagesByPeer((prev) => ({
        ...prev,
        [activePeer.handle]: (prev[activePeer.handle] || []).map((m) =>
          m.incidentTicket && m.incidentTicket.ticketId === ticketId
            ? {
                ...m,
                incidentTicket: {
                  ...m.incidentTicket,
                  status: isNonRepoIssue
                    ? 'Mitigated — Resolved'
                    : 'PR Merged — Resolved',
                },
              }
            : m
        ),
      }));
    }

    setIncidentReports((prev) =>
      prev.map((r) =>
        r.ticketId === ticketId
          ? {
              ...r,
              status: isNonRepoIssue
                ? 'Mitigated & Verified'
                : 'PR Merged & Deployed',
              mergedAtIso: new Date().toISOString(),
              systemLogsReport: [
                ...r.systemLogsReport,
                {
                  time: new Date().toLocaleTimeString(),
                  level: 'SUCCESS',
                  event: isNonRepoIssue ? 'MITIGATION_VERIFIED' : 'PR_MERGED_DEPLOYED',
                  details: isNonRepoIssue
                    ? `Verified remediation for ${r.targetUrl || r.repo}`
                    : `Merged PR and deployed fix for ${r.repo}`,
                },
              ],
            }
          : r
      )
    );
  };

  const isAuthenticated = Boolean(currentUser || emailSession);

  return (
    <div className="min-h-screen overflow-x-clip bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] flex flex-col transition-colors">
      {/* =====================================================================
          GITHUB-CLEAN TOP NAVIGATION BAR
      ===================================================================== */}
      <header className="flex items-center justify-between gap-3 px-4 sm:px-6 h-14 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] sticky top-0 z-30">
        <div className="flex items-center gap-6 min-w-0">
          <button
            type="button"
            onClick={() => {
              setIsMobileMenuOpen(false);
              setShowBugModal(false);
              setShowAuthModal(false);
              setShowConnectedUsersModal(false);
              setShowSearchDropdown(false);
              setGithubSearchQuery('');
              setGithubSearchResults({ repositories: [], users: [] });
              setGithubSearchType('all');
              setShowWorkspaceDashboard(true);
              setWorkspaceDashboardTab('contributors');
              setIsCodeDrawerOpen(true);
              setShowTerminal(true);
              setShowFileExplorer(true);
              handleCloseActiveChannel();
              setActiveTab('workspace');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
            aria-label="Reset to Nerve Workspace"
            title="Nerve Home"
            className="text-base font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3] whitespace-nowrap shrink-0 flex items-center gap-2 cursor-pointer hover:opacity-80 transition-opacity"
          >
            <Code2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Nerve</span>
          </button>

          {/* Desktop Primary Navigation (GitHub-style clean tabs) */}
          <nav className="hidden md:flex items-center gap-1 text-sm font-medium">
            {([
              { key: 'workspace', label: 'Workspace' },
              { key: 'incidents', label: 'Incidents', count: incidentReports.length },
              { key: 'integration', label: 'Integration' },
            ] as const).map(({ key, label, ...rest }) => {
              const count = 'count' in rest ? rest.count : undefined;
              const isActive = activeTab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveTab(key)}
                  className={`relative px-3 py-1.5 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5 ${
                    isActive
                      ? 'text-[#1f2328] dark:text-[#e6edf3] font-semibold bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d]'
                      : 'text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <span>{label}</span>
                  {typeof count === 'number' && count > 0 && (
                    <span className="text-xs font-mono text-[#656d76] dark:text-[#8b949e] tabular-nums">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Desktop Right Controls */}
        <div className="hidden md:flex items-center gap-2 shrink-0">
          <button
            type="button"
            role="status"
            aria-live="polite"
            aria-label={
              isOffline || networkPhase === 'offline'
                ? 'Network Offline'
                : networkPhase === 'reconnecting'
                ? 'Network Reconnecting'
                : networkPhase === 'slow'
                ? 'Network Online (Slow)'
                : 'Network Online'
            }
            onClick={() => probeLiveNetworkRef.current?.()}
            title={
              isOffline || networkPhase === 'offline'
                ? 'Offline — actions are queued locally. Click to re-check connection.'
                : networkPhase === 'reconnecting'
                ? 'Reconnecting to network — click to re-probe.'
                : networkPhase === 'slow'
                ? `Connected (Slow signal${networkLatency !== null ? ` · ${networkLatency}ms` : ''}) — click to re-probe.`
                : `Connected (${networkSignalQuality} signal${networkLatency !== null ? ` · ${networkLatency}ms` : ''}) — auto-switches on network changes.`
            }
            className={`p-1.5 rounded-md border transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
              isOffline || networkPhase === 'offline'
                ? 'text-red-600 dark:text-red-400 border-red-500/40 bg-red-500/10'
                : networkPhase === 'reconnecting' || networkPhase === 'slow'
                ? 'text-amber-600 dark:text-amber-400 border-amber-500/40 bg-amber-500/10'
                : 'text-emerald-600 dark:text-emerald-400 border-emerald-500/35 bg-emerald-500/10'
            }`}
          >
            {isOffline || networkPhase === 'offline' ? (
              <WifiOff className="w-4 h-4 shrink-0" />
            ) : networkPhase === 'reconnecting' ? (
              <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
            ) : (
              <Wifi className="w-4 h-4 shrink-0" />
            )}
          </button>

          <button
            type="button"
            aria-label="Open Nerve Shark chatbox"
            title={isSharkChannelActive && activeTab === 'workspace' ? 'Close Nerve Shark' : 'Open Nerve Shark'}
            onClick={() => {
              if (activeTab === 'workspace' && isSharkChannelActive) {
                handleCloseActiveChannel();
                return;
              }
              setActiveTab('workspace');
              selectedPeerHandleRef.current = 'nerve-shark';
              setSelectedPeerHandle('nerve-shark');
              setTimeout(() => chatComposerInputRef.current?.focus(), 0);
            }}
            className={`relative p-1.5 rounded-md border transition-colors cursor-pointer shrink-0 flex items-center justify-center ${
              isSharkChannelActive && activeTab === 'workspace'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] text-blue-600 dark:text-blue-400 hover:border-blue-500 hover:bg-[#f3f4f6] dark:hover:bg-[#30363d]'
            }`}
          >
            <PenLine className="w-4 h-4 shrink-0" />
            {chatDrafts.some((d) => d.isShark) && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 flex h-2 w-2"
              >
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-90" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500 shadow-[0_0_6px_rgba(59,130,246,0.95)]" />
              </span>
            )}
          </button>

          <button
            onClick={toggleTheme}
            aria-label="Toggle Theme"
            title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            className="p-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#f3f4f6] dark:hover:bg-[#30363d] cursor-pointer shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            onClick={() => setShowBugModal(true)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md whitespace-nowrap shrink-0 cursor-pointer flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Issue</span>
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              title={authenticatedDisplayName || activeSignedInEmail || 'Account'}
              aria-label={`Open account drawer for ${authenticatedDisplayName || activeSignedInEmail || 'Account'}`}
              className="p-0.5 rounded-full border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] hover:border-blue-500 cursor-pointer shrink-0 flex items-center justify-center transition-colors ml-1"
            >
              {authenticatedAvatarUrl ? (
                <img
                  src={authenticatedAvatarUrl}
                  alt={authenticatedDisplayName || activeSignedInEmail || 'Account'}
                  className="w-7 h-7 rounded-full object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="w-7 h-7 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {(authenticatedDisplayName[0] || activeSignedInEmail[0] || 'N').toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-1.5 ml-1">
              <button
                onClick={() => {
                  setAuthModalMode('signin');
                  setForgotPasswordStep('request');
                  setAuthError('');
                  setAuthSuccessNotice('');
                  setDispatchedNotice('');
                  setShowAuthModal(true);
                }}
                className="px-3 py-1.5 rounded-md text-xs font-medium border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f3f4f6] dark:hover:bg-[#30363d] flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogIn className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                <span>Sign In</span>
              </button>
              <button
                type="button"
                onClick={() => setIsMobileMenuOpen(true)}
                aria-label="Open navigation"
                title="Open navigation"
                className="p-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] hover:bg-[#f3f4f6] dark:hover:bg-[#30363d] cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Mobile Compact Actions */}
        <div className="flex md:hidden items-center gap-1.5 shrink-0">
          <button
            type="button"
            role="status"
            aria-live="polite"
            aria-label={
              isOffline || networkPhase === 'offline'
                ? 'Network Offline'
                : networkPhase === 'reconnecting'
                ? 'Network Reconnecting'
                : 'Network Online'
            }
            onClick={() => probeLiveNetworkRef.current?.()}
            title={
              isOffline || networkPhase === 'offline'
                ? 'Offline — tap to re-check'
                : networkPhase === 'reconnecting'
                ? 'Reconnecting...'
                : `Connected${networkLatency !== null ? ` (${networkLatency}ms)` : ''} — tap to re-check`
            }
            className={`p-1.5 rounded-md border flex items-center justify-center cursor-pointer shrink-0 ${
              isOffline || networkPhase === 'offline'
                ? 'border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-400'
                : networkPhase === 'reconnecting' || networkPhase === 'slow'
                ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400'
                : 'border-emerald-500/35 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {isOffline || networkPhase === 'offline' ? (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            ) : networkPhase === 'reconnecting' ? (
              <RefreshCw className="w-3.5 h-3.5 shrink-0 animate-spin" />
            ) : (
              <Wifi className="w-3.5 h-3.5 shrink-0" />
            )}
          </button>

          <button
            type="button"
            aria-label="Open Nerve Shark chatbox"
            title={isSharkChannelActive && activeTab === 'workspace' ? 'Close Nerve Shark' : 'Open Nerve Shark'}
            onClick={() => {
              if (activeTab === 'workspace' && isSharkChannelActive) {
                handleCloseActiveChannel();
                return;
              }
              setActiveTab('workspace');
              selectedPeerHandleRef.current = 'nerve-shark';
              setSelectedPeerHandle('nerve-shark');
              setTimeout(() => chatComposerInputRef.current?.focus(), 0);
            }}
            className={`relative p-1.5 rounded-md border flex items-center justify-center cursor-pointer shrink-0 ${
              isSharkChannelActive && activeTab === 'workspace'
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] text-blue-600 dark:text-blue-400'
            }`}
          >
            <PenLine className="w-3.5 h-3.5 shrink-0" />
            {chatDrafts.some((d) => d.isShark) && (
              <span
                aria-hidden="true"
                className="absolute -top-1 -right-1 flex h-2 w-2"
              >
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-90" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500 shadow-[0_0_6px_rgba(59,130,246,0.95)]" />
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('workspace');
              setIsCodeDrawerOpen(true);
              setShowTerminal(true);
              setTimeout(() => {
                terminalSectionRef.current?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'start',
                });
                terminalInputRef.current?.focus();
              }, 100);
            }}
            title="Open Codespace Terminal"
            className="p-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] cursor-pointer flex items-center"
          >
            <Terminal className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
          </button>

          {isAuthenticated ? (
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              title={authenticatedDisplayName || activeSignedInEmail || 'Account'}
              aria-label={`Open account drawer for ${authenticatedDisplayName || activeSignedInEmail || 'Account'}`}
              className="p-0.5 rounded-full border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] cursor-pointer shrink-0 flex items-center justify-center hover:border-blue-500 transition-colors"
            >
              {authenticatedAvatarUrl ? (
                <img
                  src={authenticatedAvatarUrl}
                  alt={authenticatedDisplayName || activeSignedInEmail || 'Account'}
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-[11px] shrink-0">
                  {(authenticatedDisplayName[0] || activeSignedInEmail[0] || 'N').toUpperCase()}
                </span>
              )}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="p-1.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] bg-white dark:bg-[#21262d] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {/* =====================================================================
          FULL-VIEWPORT RIGHT-ALIGNED NAVIGATION DRAWER
          (Triggered via Avatar when signed in, Drawer icon when signed out)
      ===================================================================== */}
      {isMobileMenuOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[9998]">
            <aside
              role="dialog"
              aria-modal="true"
              aria-label="Nerve Navigation"
              className="fixed inset-0 z-[9999] w-full h-full bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] flex flex-col overflow-y-auto"
            >
              {/* Top Header Bar: Code icon + User placeholder & info when logged in, Nerve text alone when logged out */}
              <div className="flex items-center justify-between gap-3 px-4 sm:px-6 h-16 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] shrink-0">
                {isAuthenticated ? (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Code2 className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
                    {authenticatedAvatarUrl ? (
                      <img
                        src={authenticatedAvatarUrl}
                        alt={authenticatedDisplayName || activeSignedInEmail || 'Account'}
                        className="w-8 h-8 rounded-full object-cover shrink-0 border border-[#d0d7de] dark:border-[#30363d]"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-xs shrink-0 border border-[#d0d7de] dark:border-[#30363d]">
                        {(authenticatedDisplayName[0] || activeSignedInEmail[0] || 'N').toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      {authenticatedDisplayName ? (
                        <>
                          <div className="text-sm font-semibold truncate leading-tight text-[#1f2328] dark:text-[#e6edf3]">
                            {authenticatedDisplayName}
                          </div>
                          <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate font-mono">
                            {currentUser?.email || emailSession?.email || (detectedGitHubHandle ? `@${detectedGitHubHandle}` : '')}
                          </div>
                        </>
                      ) : (
                        <div className="text-xs font-mono font-medium truncate text-[#1f2328] dark:text-[#e6edf3]">
                          {currentUser?.email || emailSession?.email || (detectedGitHubHandle ? `@${detectedGitHubHandle}` : '')}
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <span className="font-bold text-base tracking-tight font-sans text-[#1f2328] dark:text-[#e6edf3]">
                    Nerve
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setIsMobileMenuOpen(false)}
                  aria-label="Close navigation"
                  className="p-2 rounded-md text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors shrink-0"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Full-View Body with All Options Left-Aligned & Plain */}
              <div className="flex-1 flex flex-col justify-between px-4 sm:px-6 py-5">
                <div className="w-full max-w-xs space-y-5">
                  {/* Primary Navigation Options (Left-aligned, single-line icon + name, plain, bold ash active tab) */}
                  <div className="space-y-1">
                    {isAuthenticated && (
                      <button
                        type="button"
                        onClick={() => {
                          setIsMobileMenuOpen(false);
                          setShowProfileModal(true);
                        }}
                        className="w-full px-1 py-2.5 min-h-[44px] text-sm font-normal text-[#1f2328] dark:text-[#f0f6fc] cursor-pointer flex items-center justify-start gap-3 text-left transition-colors"
                      >
                        <UserIcon className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                        <span>Profile</span>
                      </button>
                    )}
                    {[
                      { key: 'workspace', label: 'Workspace', icon: Layers },
                      { key: 'incidents', label: 'Incidents', icon: AlertTriangle },
                      { key: 'integration', label: 'Integration', icon: Globe },
                      { key: 'privacy', label: 'Privacy Policy', icon: Shield },
                      { key: 'terms', label: 'Terms & Conditions', icon: FileText },
                    ].map(({ key, label, icon: Icon }) => {
                      const isCurrent = activeTab === key;
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => {
                            setActiveTab(key as ActiveTab);
                            setIsMobileMenuOpen(false);
                          }}
                          className={`w-full px-1 py-2.5 min-h-[44px] text-sm cursor-pointer flex items-center justify-start gap-3 text-left transition-colors ${
                            isCurrent
                              ? 'font-bold text-[#6e7781] dark:text-[#8b949e]'
                              : 'font-normal text-[#1f2328] dark:text-[#f0f6fc]'
                          }`}
                        >
                          <Icon
                            strokeWidth={isCurrent ? 2.5 : 1.75}
                            className={`w-4 h-4 shrink-0 ${
                              isCurrent
                                ? 'text-[#6e7781] dark:text-[#8b949e]'
                                : 'text-[#1f2328] dark:text-[#f0f6fc]'
                            }`}
                          />
                          <span>{label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Action Options (Terminal, Appearance, New Issue — plain, left-aligned, no boxes or hover fills) */}
                  <div className="space-y-1 pt-4 border-t border-[#d0d7de] dark:border-[#30363d]">
                    <button
                      type="button"
                      onClick={() => {
                        const currentlyOpen = isCodeDrawerOpen && showTerminal;
                        const nextOpen = activeTab !== 'workspace' ? true : !currentlyOpen;
                        setActiveTab('workspace');
                        if (nextOpen) {
                          setIsCodeDrawerOpen(true);
                          setShowTerminal(true);
                        } else {
                          setShowTerminal(false);
                        }
                        setIsMobileMenuOpen(false);
                        setTimeout(() => {
                          terminalSectionRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          });
                          if (nextOpen) {
                            terminalInputRef.current?.focus();
                          }
                        }, 80);
                      }}
                      className="w-full px-1 py-2.5 min-h-[44px] text-sm font-normal text-[#1f2328] dark:text-[#f0f6fc] flex items-center justify-start gap-3 text-left cursor-pointer transition-colors"
                    >
                      <Terminal className="w-4 h-4 shrink-0 text-blue-600 dark:text-blue-400" />
                      <span>Terminal</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="w-full px-1 py-2.5 min-h-[44px] text-sm font-normal text-[#1f2328] dark:text-[#f0f6fc] flex items-center justify-start gap-3 text-left cursor-pointer transition-colors"
                    >
                      {isDark ? (
                        <Sun className="w-4 h-4 shrink-0 text-amber-400" />
                      ) : (
                        <Moon className="w-4 h-4 shrink-0 text-blue-600" />
                      )}
                      <span>Appearance</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setShowBugModal(true);
                      }}
                      className="w-full px-1 py-2.5 min-h-[44px] text-sm font-normal text-[#1f2328] dark:text-[#f0f6fc] flex items-center justify-start gap-3 text-left cursor-pointer transition-colors"
                    >
                      <Plus className="w-4 h-4 shrink-0 text-[#1f2328] dark:text-[#f0f6fc]" />
                      <span>New Issue</span>
                    </button>
                  </div>
                </div>

                {/* Bottom Action (Plain left-aligned Log out in red, or plain Sign In) */}
                <div className="w-full max-w-xs pt-4 mt-6 border-t border-[#d0d7de] dark:border-[#30363d]">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        handleSignOutAll();
                      }}
                      className="w-full px-1 py-2.5 min-h-[44px] text-sm font-normal text-red-600 dark:text-red-400 flex items-center justify-start gap-3 text-left cursor-pointer transition-opacity hover:opacity-80"
                    >
                      <LogOut className="w-4 h-4 shrink-0" />
                      <span>Log out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setIsMobileMenuOpen(false);
                        setAuthModalMode('signin');
                        setForgotPasswordStep('request');
                        setAuthError('');
                        setAuthSuccessNotice('');
                        setDispatchedNotice('');
                        setShowAuthModal(true);
                      }}
                      className="w-full px-1 py-2.5 min-h-[44px] text-sm font-normal text-[#1f2328] dark:text-[#f0f6fc] flex items-center justify-start gap-3 text-left cursor-pointer transition-colors"
                    >
                      <LogIn className="w-4 h-4 shrink-0 text-[#1f2328] dark:text-[#f0f6fc]" />
                      <span>Sign In</span>
                    </button>
                  )}
                </div>
              </div>
            </aside>
          </div>,
          document.body
        )}

      {/* Offline Queue Banner when items are waiting in LocalStorage */}
      {offlineQueue.length > 0 && (
        <div className="px-3 sm:px-6 py-1.5 bg-amber-50 dark:bg-amber-950/40 border-b border-amber-200 dark:border-amber-800/60 flex items-center justify-between text-xs">
          <span className="font-mono text-amber-800 dark:text-amber-300">
            Offline Queue: {offlineQueue.length} item(s) waiting for live network
          </span>
          {isSyncingQueue && (
            <span className="font-mono text-amber-700 dark:text-amber-300 flex items-center gap-1">
              <RefreshCw className="w-3 h-3 animate-spin" />
              <span>Auto-Syncing...</span>
            </span>
          )}
        </div>
      )}

      {/* =====================================================================
          VIEWPORT CONTENT
      ===================================================================== */}
      {activeTab === 'integration' && (
        <main className="flex-1 flex flex-col">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-8 text-xs font-mono text-[#656d76] dark:text-[#8b949e]">
                Loading Integration Console...
              </div>
            }
          >
            <Integration
            keyEnvironment={keyEnvironment}
            onChangeEnvironment={setKeyEnvironment}
            liveApiKey={liveApiKey}
            testApiKey={testApiKey}
            onGenerateNewKey={handleCreateApiKey}
            onTriggerWebhook={(eventType) => handleTriggerGitHubWebhook(eventType)}
            repositories={repositories}
            incidentReports={incidentReports}
            currentUser={currentUser}
            emailSession={emailSession}
            verifiedEmail={integrationVerifiedEmail}
            requiresReverification={requiresIntegrationReauth || Boolean(currentUser || emailSession)}
            onChangeVerifiedEmail={saveIntegrationVerifiedEmail}
            onSignOut={handleSignOutAll}
            onAutoLockSignOut={handleAutoSignOutFromIntegration}
            onBackToWorkspace={() => setActiveTab('workspace')}
            onOpenConnectedUsers={(email) => handleOpenConnectedUsersModal(email)}
            onUserAuthenticated={handleUserAuthenticatedFromIntegration}
            onUpdateRepoCiStatus={(repo, status) => {
              setRepositories((prev) =>
                prev[repo]
                  ? {
                      ...prev,
                      [repo]: {
                        ...prev[repo],
                        ciStatus: status,
                      },
                    }
                  : prev
              );
            }}
            onSyncTerminalExecution={handleSyncIntegrationExecution}
            isDark={isDark}
          />
          </Suspense>
        </main>
      )}

      {activeTab === 'incidents' && (
        <main className="flex-1 flex flex-col">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-8 text-xs font-mono text-[#656d76] dark:text-[#8b949e]">
                Loading Incidents Workbench...
              </div>
            }
          >
            <IncidentWorkflowView
            reports={incidentReports}
            selectedTicketId={selectedIncidentTicketId}
            onSelectTicket={(ticketId) => setSelectedIncidentTicketId(ticketId)}
            onCancelWorkflow={() => setSelectedIncidentTicketId('')}
            onDiscardIncident={(ticketId) => {
              setIncidentReports((prev) => prev.filter((r) => r.ticketId !== ticketId));
              setSelectedIncidentTicketId((curr) => (curr === ticketId ? '' : curr));
            }}
            onDeleteIncident={(ticketId) => {
              setIncidentReports((prev) => prev.filter((r) => r.ticketId !== ticketId));
              setSelectedIncidentTicketId((curr) => (curr === ticketId ? '' : curr));
            }}
            onDeleteActivityLog={(ticketId, logIndex) => {
              setIncidentReports((prev) =>
                prev.map((rep) =>
                  rep.ticketId === ticketId
                    ? {
                        ...rep,
                        systemLogsReport: rep.systemLogsReport.filter((_, idx) => idx !== logIndex),
                      }
                    : rep
                )
              );
            }}
            onRunTestForIncident={async (ticketId) => {
              const targetReport = incidentReports.find((r) => r.ticketId === ticketId);
              const testCmd =
                targetReport?.verificationCommand ||
                (targetReport?.issueType === 'security_audit'
                  ? targetReport.targetUrl
                    ? `anchor test ${targetReport.targetUrl} && security audit ${targetReport.targetUrl}`
                    : `security audit ${targetReport.repo}`
                  : targetReport?.issueType === 'app_endpoint'
                  ? `curl -i ${targetReport.targetUrl || targetReport.repo}`
                  : 'npm test');
              setIncidentReports((prev) =>
                prev.map((rep) =>
                  rep.ticketId === ticketId && rep.status === 'Investigating'
                    ? {
                        ...rep,
                        status: 'Testing Fix',
                        systemLogsReport: [
                          ...rep.systemLogsReport,
                          {
                            time: new Date().toLocaleTimeString(),
                            level: 'INFO',
                            event:
                              rep.issueType === 'security_audit'
                                ? 'SECURITY_AUDIT_STARTED'
                                : rep.issueType === 'app_endpoint'
                                ? 'APP_PROBE_STARTED'
                                : 'TEST_SUITE_STARTED',
                            details: `Running verification (${testCmd}) for ${ticketId}`,
                          },
                        ],
                      }
                    : rep
                )
              );
              setIsCodeDrawerOpen(true);
              await handleRunCodespaceCommand(testCmd);
              setActiveTab('workspace');
            }}
            onDeployFixForIncident={async (ticketId) => {
              await handleResolveIncidentWithPR(ticketId);
            }}
            onTriggerWebhook={(eventType, ticketId) =>
              handleTriggerGitHubWebhook(eventType, ticketId)
            }
            onOpenBugModal={() => setShowBugModal(true)}
            onBackToMessenger={() => setActiveTab('workspace')}
            isDark={isDark}
          />
          </Suspense>
        </main>
      )}

      {activeTab === 'privacy' && (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-8 text-xs font-mono text-[#656d76] dark:text-[#8b949e]">
              Loading Privacy Policy...
            </div>
          }
        >
          <LegalDocumentView
            page="privacy"
            onSwitchPage={(next) => setActiveTab(next)}
            onBackToWorkspace={() => setActiveTab('workspace')}
          />
        </Suspense>
      )}

      {activeTab === 'terms' && (
        <Suspense
          fallback={
            <div className="flex-1 flex items-center justify-center p-8 text-xs font-mono text-[#656d76] dark:text-[#8b949e]">
              Loading Terms &amp; Conditions...
            </div>
          }
        >
          <LegalDocumentView
            page="terms"
            onSwitchPage={(next) => setActiveTab(next)}
            onBackToWorkspace={() => setActiveTab('workspace')}
          />
        </Suspense>
      )}

      {activeTab === 'workspace' && (
        <main className="flex-1 flex flex-col lg:flex-row min-h-[calc(100vh-56px)] overflow-x-hidden">
          {/* =================================================================
              LEFT SIDEBAR: GitHub-Style Navigation (Search, Nerve Shark, Peers, Repos)
          ================================================================= */}
          <aside className="w-full lg:w-64 xl:w-72 shrink-0 bg-[#f6f8fa] dark:bg-[#161b22] border-b lg:border-b-0 lg:border-r border-[#d0d7de] dark:border-[#30363d] flex flex-col justify-between">
            <div className="p-3.5 space-y-5 overflow-y-auto">
              {/* Search Repos & Peers */}
              <div ref={githubSearchContainerRef} className="relative space-y-2">
                <form onSubmit={(e) => handleExecuteGitHubSearch(e)} className="space-y-1.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      ref={githubSearchInputRef}
                      type="text"
                      value={githubSearchQuery}
                      onChange={(e) => {
                        const nextVal = e.target.value;
                        setGithubSearchQuery(nextVal);
                        // Clearing the search query immediately clears unadded developers while keeping valid search history viewable
                        if (!nextVal.trim()) {
                          setGithubSearchResults({ repositories: [], users: [] });
                          const cleanedHistory = githubSearchHistory.filter((entry) =>
                            isSearchHistoryEntryAllowed(entry, peers)
                          );
                          setGithubSearchHistory(cleanedHistory);
                          setShowSearchDropdown(cleanedHistory.length > 0);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          handleClearGitHubSearchInput(false);
                        }
                      }}
                      onFocus={() => {
                        if (
                          githubSearchQuery.trim() &&
                          (githubSearchResults.repositories.length > 0 ||
                            githubSearchResults.users.length > 0)
                        ) {
                          setShowSearchDropdown(true);
                        } else if (!githubSearchQuery.trim() && visibleSearchHistory.length > 0) {
                          setShowSearchDropdown(true);
                        }
                      }}
                      placeholder="Search repo or @peer..."
                      className="w-full pl-8 pr-7 py-1.5 text-xs rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] placeholder:text-[#656d76] dark:placeholder:text-[#8b949e] focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    {githubSearchQuery && (
                      <button
                        type="button"
                        onClick={() => handleClearGitHubSearchInput(true)}
                        title="Clear search"
                        aria-label="Clear search"
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#656d76] hover:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3] cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-0.5 bg-white dark:bg-[#0d1117] p-0.5 rounded-md border border-[#d0d7de] dark:border-[#30363d] text-[11px]">
                      {(['all', 'repositories', 'users'] as const).map((filterKey) => (
                        <button
                          key={filterKey}
                          type="button"
                          onClick={() => {
                            setGithubSearchType(filterKey);
                            if (githubSearchQuery.trim()) {
                              handleExecuteGitHubSearch(undefined, filterKey);
                            }
                          }}
                          className={`px-2 py-0.5 rounded font-medium transition-colors cursor-pointer ${
                            githubSearchType === filterKey
                              ? 'bg-blue-600 text-white'
                              : 'text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                          }`}
                        >
                          {filterKey === 'repositories' ? 'Repos' : filterKey === 'users' ? 'Peers' : 'All'}
                        </button>
                      ))}
                    </div>
                    <button
                      type="submit"
                      disabled={isSearchingGitHub}
                      className="px-2.5 py-1 rounded-md text-[11px] font-semibold bg-[#21262d] dark:bg-[#30363d] hover:bg-blue-600 text-white cursor-pointer whitespace-nowrap shrink-0 transition-colors"
                    >
                      {isSearchingGitHub ? '...' : 'Search'}
                    </button>
                  </div>
                </form>

                {/* Search Results / Recent Searches Popover */}
                {showSearchDropdown && (
                  <div className="rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] shadow-lg p-2.5 space-y-2.5 z-20">
                    {!githubSearchQuery.trim() ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                            <History className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e]" />
                            <span>Recent Searches</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {visibleSearchHistory.length > 0 && (
                              <button
                                type="button"
                                onClick={handleClearAllSearchHistory}
                                className="text-[11px] font-medium text-[#656d76] hover:text-red-600 dark:text-[#8b949e] dark:hover:text-red-400 cursor-pointer transition-colors"
                              >
                                Clear
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowSearchDropdown(false)}
                              aria-label="Close recent searches"
                              className="p-0.5 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {visibleSearchHistory.length === 0 ? (
                          <div className="text-xs text-[#656d76] dark:text-[#8b949e] py-1">
                            No recent searches yet.
                          </div>
                        ) : (
                          <div className="max-h-52 overflow-y-auto space-y-1 pr-0.5">
                            {visibleSearchHistory.map((item) => {
                              const isAddedPeerItem =
                                item.isDeveloperQuery ||
                                item.type === 'users' ||
                                item.query.startsWith('@');
                              return (
                                <div
                                  key={`${item.type}:${item.query.toLowerCase()}`}
                                  className="group flex items-center justify-between gap-2 px-2 py-1.5 rounded-md border border-transparent hover:border-[#d0d7de] dark:hover:border-[#30363d] hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] transition-colors"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setGithubSearchQuery(item.query);
                                      setGithubSearchType(item.type);
                                      handleExecuteGitHubSearch(undefined, item.type, item.query);
                                    }}
                                    className="flex-1 min-w-0 flex items-center gap-2 text-left cursor-pointer"
                                  >
                                    {isAddedPeerItem ? (
                                      <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    ) : (
                                      <FolderGit2 className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] shrink-0" />
                                    )}
                                    <span className="text-xs font-mono text-[#1f2328] dark:text-[#e6edf3] truncate">
                                      {item.query}
                                    </span>
                                  </button>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <span className="text-[10px] text-[#656d76] dark:text-[#8b949e]">
                                      {isAddedPeerItem
                                        ? 'Peer'
                                        : item.type === 'repositories'
                                        ? 'Repo'
                                        : 'All'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveSearchHistoryEntry(item)}
                                      title="Remove from history"
                                      aria-label={`Remove ${item.query} from search history`}
                                      className="p-0.5 rounded text-[#656d76] opacity-70 hover:opacity-100 hover:text-red-600 dark:text-[#8b949e] dark:hover:text-red-400 cursor-pointer"
                                    >
                                      <X className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    ) : (
                      <>
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                            Search Results
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setShowSearchDropdown(false);
                              if (!githubSearchQuery.trim()) {
                                setGithubSearchResults({ repositories: [], users: [] });
                              }
                            }}
                            aria-label="Close search results"
                            className="p-0.5 rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {(githubSearchType === 'all' || githubSearchType === 'repositories') && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                              Repositories ({githubSearchResults.repositories.length})
                            </div>
                            {githubSearchResults.repositories.length === 0 ? (
                              <div className="text-xs text-[#656d76] py-1">No repositories found.</div>
                            ) : (
                              <div className="max-h-60 overflow-y-auto space-y-1.5 pr-0.5">
                                {githubSearchResults.repositories.map((repoItem) => {
                                  const alreadyTracked = Boolean(repositories[repoItem.fullName]);
                                  return (
                                    <div
                                      key={repoItem.fullName}
                                      className="p-2 rounded-md border border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <div className="text-xs font-mono font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                                          {repoItem.fullName}
                                        </div>
                                        <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                                          {repoItem.language} · {repoItem.stars.toLocaleString()} ★
                                        </div>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleTrackExternalRepository(repoItem)}
                                        className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 cursor-pointer ${
                                          alreadyTracked
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                                        }`}
                                      >
                                        {alreadyTracked ? 'Open' : 'Track'}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}

                        {(githubSearchType === 'all' || githubSearchType === 'users') && (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-medium text-[#656d76] dark:text-[#8b949e]">
                              Developers ({githubSearchResults.users.length})
                            </div>
                            {githubSearchResults.users.length === 0 ? (
                              <div className="text-xs text-[#656d76] py-1">No users found.</div>
                            ) : (
                              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-0.5">
                                {githubSearchResults.users.map((userItem) => {
                                  const alreadyPeer = peers.some(
                                    (p) => p.handle.toLowerCase() === userItem.login.toLowerCase()
                                  );
                                  return (
                                    <div
                                      key={userItem.login}
                                      className="p-2 rounded-md border border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <img
                                          src={userItem.avatarUrl}
                                          alt={userItem.login}
                                          className="w-5 h-5 rounded-full shrink-0"
                                          referrerPolicy="no-referrer"
                                        />
                                        <span className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                                          @{userItem.login}
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        disabled={isAddingPeer}
                                        onClick={() => handleTrackSearchedPeer(userItem.login)}
                                        className={`px-2 py-1 rounded text-[11px] font-medium shrink-0 cursor-pointer ${
                                          alreadyPeer
                                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                                        }`}
                                      >
                                        {alreadyPeer ? 'Open' : 'Add'}
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Direct Messages Section */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-1 gap-1.5">
                  <span className="text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e]">
                    Direct Messages ({peers.length})
                  </span>
                  <div className="flex items-center gap-2">
                    {chatDrafts.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setShowDraftsMenu(true)}
                        title={`${chatDrafts.length} saved draft(s) waiting for attention`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                      >
                        <span className="relative flex h-2 w-2" aria-hidden="true">
                          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-85" />
                          <span className="relative inline-flex rounded-full h-2 w-2 bg-blue-500 shadow-[0_0_6px_rgba(59,130,246,0.95)]" />
                        </span>
                        <span>Drafts ({chatDrafts.length})</span>
                      </button>
                    )}
                    {activeSignedInEmail && (
                      <button
                        type="button"
                        onClick={() => handleOpenConnectedUsersModal(activeSignedInEmail)}
                        className="text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                        title={`View @users connected to ${activeSignedInEmail}`}
                      >
                        @users
                      </button>
                    )}
                  </div>
                </div>

                <div className="space-y-1">
                  {peers.map((peer) => {
                    const isSelected = activePeer?.handle === peer.handle;
                    return (
                      <div
                        key={peer.id}
                        className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-md text-xs transition-colors ${
                          isSelected
                            ? 'bg-blue-600 text-white font-medium'
                            : 'text-[#1f2328] dark:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isSelected) {
                              handleCloseActiveChannel();
                              return;
                            }
                            if (isSharkChannelActive) {
                              archiveAndClearChannel('nerve-shark', true);
                            }
                            selectedPeerHandleRef.current = peer.handle;
                            setSelectedPeerHandle(peer.handle);
                          }}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                        >
                          {peer.avatarUrl ? (
                            <img
                              src={peer.avatarUrl}
                              alt={peer.handle}
                              className="w-5 h-5 rounded-full shrink-0"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono font-bold shrink-0 ${
                                isSelected
                                  ? 'bg-blue-500 text-white'
                                  : 'bg-[#e6ebf1] dark:bg-[#30363d] text-[#1f2328] dark:text-[#e6edf3]'
                              }`}
                            >
                              {peer.avatarInitials}
                            </span>
                          )}
                          <span className="truncate">@{peer.handle}</span>
                        </button>
                        <button
                          type="button"
                          title={`Remove @${peer.handle}`}
                          onClick={(e) => handleDeleteUserPeer(peer.handle, e)}
                          className={`p-0.5 rounded cursor-pointer ${
                            isSelected
                              ? 'text-white/80 hover:text-white'
                              : 'text-[#656d76] opacity-70 hover:opacity-100 hover:text-red-500'
                          }`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}

                  <form onSubmit={handleAddRealGitHubPeer} className="flex items-center gap-1 pt-1">
                    <input
                      type="text"
                      value={newPeerGithubHandle}
                      onChange={(e) => {
                        setNewPeerGithubHandle(e.target.value);
                        if (peerAddError) setPeerAddError('');
                      }}
                      placeholder="+ @peer-handle"
                      className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-mono rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] placeholder:text-[#656d76] dark:placeholder:text-[#8b949e] focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                    {newPeerGithubHandle.trim() && (
                      <button
                        type="submit"
                        disabled={isAddingPeer}
                        className="p-1.5 rounded-md bg-blue-600 text-white hover:bg-blue-500 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </form>
                  {peerAddError && (
                    <div className="px-2 py-1.5 rounded-md border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 text-[11px] flex items-start justify-between gap-1.5">
                      <span>{peerAddError}</span>
                      <button
                        type="button"
                        onClick={() => setPeerAddError('')}
                        aria-label="Dismiss error"
                        className="p-0.5 shrink-0 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Repositories Section */}
              {(() => {
                const allRepos = Object.values(repositories);
                const normalizedRepoFilter = repoListFilterQuery.trim().toLowerCase();
                const filteredRepos = normalizedRepoFilter
                  ? allRepos.filter((repoObj) => {
                      const target = `${repoObj.repo} ${repoObj.branch || ''} ${
                        repoObj.description || ''
                      }`.toLowerCase();
                      return target.includes(normalizedRepoFilter);
                    })
                  : allRepos;

                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between px-1">
                      <span className="text-[11px] font-semibold text-[#656d76] dark:text-[#8b949e] tabular-nums">
                        Repositories (
                        {normalizedRepoFilter
                          ? `${filteredRepos.length}/${allRepos.length}`
                          : allRepos.length}
                        )
                      </span>
                    </div>
                    {allRepos.length === 0 ? (
                      <p className="text-xs text-[#656d76] dark:text-[#8b949e] px-1 leading-relaxed">
                        Search above to track a GitHub, GitLab, or Bitbucket repository.
                      </p>
                    ) : (
                      <>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            value={repoListFilterQuery}
                            onChange={(e) => setRepoListFilterQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape' && repoListFilterQuery) {
                                e.preventDefault();
                                setRepoListFilterQuery('');
                              } else if (e.key === 'Enter' && filteredRepos.length > 0) {
                                e.preventDefault();
                                const topRepo = filteredRepos[0];
                                const firstFile = Object.keys(topRepo.files)[0];
                                if (firstFile) {
                                  void handleSelectRepoFile(
                                    topRepo.repo,
                                    firstFile,
                                    topRepo.files[firstFile].bugLine || 1
                                  );
                                }
                                setIsCodeDrawerOpen(true);
                              }
                            }}
                            placeholder="Search repo..."
                            aria-label="Search repositories"
                            className="w-full pl-8 pr-7 py-1.5 text-xs rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] placeholder:text-[#656d76] dark:placeholder:text-[#8b949e] focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                          {repoListFilterQuery && (
                            <button
                              type="button"
                              onClick={() => setRepoListFilterQuery('')}
                              title="Clear repository filter"
                              aria-label="Clear repository filter"
                              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-[#656d76] hover:text-[#1f2328] dark:text-[#8b949e] dark:hover:text-[#e6edf3] cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>

                        {filteredRepos.length === 0 ? (
                          <div className="px-2 py-2 rounded-md border border-dashed border-[#d0d7de] dark:border-[#30363d] text-xs text-[#656d76] dark:text-[#8b949e] flex items-center justify-between gap-2">
                            <span className="truncate">No matching repositories</span>
                            <button
                              type="button"
                              onClick={() => setRepoListFilterQuery('')}
                              className="text-blue-600 dark:text-blue-400 hover:underline font-medium shrink-0 cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            {filteredRepos.map((repoObj) => {
                              const isActiveRepo = activeRepo?.repo === repoObj.repo;
                              return (
                                <div
                                  key={repoObj.repo}
                                  className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-md text-xs transition-colors ${
                                    isActiveRepo
                                      ? 'bg-white dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d] font-semibold text-[#1f2328] dark:text-[#e6edf3]'
                                      : 'text-[#1f2328] dark:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5 border border-transparent'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const firstFile = Object.keys(repoObj.files)[0];
                                      if (firstFile) {
                                        void handleSelectRepoFile(
                                          repoObj.repo,
                                          firstFile,
                                          repoObj.files[firstFile].bugLine || 1
                                        );
                                      }
                                      setIsCodeDrawerOpen(true);
                                    }}
                                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                                  >
                                    <FolderGit2 className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] shrink-0" />
                                    <span className="font-mono truncate">{repoObj.repo}</span>
                                  </button>
                                  <button
                                    type="button"
                                    title={`Close ${repoObj.repo} (keep user active)`}
                                    aria-label={`Close repository ${repoObj.repo}`}
                                    onClick={(e) => handleCloseTrackedRepository(repoObj.repo, e)}
                                    className="p-0.5 rounded text-[#656d76] opacity-75 hover:opacity-100 hover:text-red-500 dark:text-[#8b949e] dark:hover:text-red-400 cursor-pointer shrink-0"
                                  >
                                    <X className="w-3 h-3" />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* Sidebar Bottom Controls */}
            <div className="p-3 border-t border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setGlobalFocusSwitch(!globalFocusSwitch)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium border cursor-pointer whitespace-nowrap transition-colors ${
                  globalFocusSwitch
                    ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                    : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
              >
                Focus: {globalFocusSwitch ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => setIsCodeDrawerOpen(!isCodeDrawerOpen)}
                aria-expanded={isCodeDrawerOpen}
                aria-controls="workspace-code-terminal-drawer"
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium border flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors ${
                  isCodeDrawerOpen
                    ? 'border-blue-500/50 bg-blue-500/10 text-blue-700 dark:text-blue-300'
                    : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5'
                }`}
                title="Toggle Code & Terminal Drawer"
              >
                {isCodeDrawerOpen ? (
                  <PanelRightClose className="w-3.5 h-3.5" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5" />
                )}
                <span>Code</span>
              </button>
            </div>
          </aside>

          {/* =================================================================
              CENTER PANE: Welcome Home OR Active Chat / Nerve Shark Chatbox
          ================================================================= */}
          <section className="flex-1 bg-white dark:bg-[#0d1117] flex flex-col justify-between min-w-0">
            {/* Chat Stream Body */}
            {!activePeer && !isSharkChannelActive ? (
              <div className="flex-1 overflow-y-auto p-6 sm:p-8">
                <div className="max-w-3xl mx-auto space-y-6">
                  <div className="space-y-1.5">
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1f2328] dark:text-[#e6edf3]">
                      {isAuthenticated
                        ? authenticatedDisplayName
                          ? `Welcome back, ${authenticatedDisplayName}`
                          : 'Welcome back'
                        : 'Welcome to Nerve'}
                    </h1>
                    <p className="text-sm text-[#656d76] dark:text-[#8b949e] max-w-xl">
                      Ask Nerve Shark how anything works, track a repository to inspect code and run tests, or message teammates over end-to-end encrypted P2P chat.
                    </p>
                  </div>

                  {/* 3 Clear GitHub-Style Action Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPeerHandle('nerve-shark');
                        setTimeout(() => chatComposerInputRef.current?.focus(), 0);
                      }}
                      className="text-left p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] hover:border-blue-500 transition-colors cursor-pointer space-y-2"
                    >
                      <PenLine className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          Ask Nerve Shark
                        </div>
                        <p className="text-xs text-[#656d76] dark:text-[#8b949e] leading-relaxed">
                          Chat in plain English to learn Nerve, review code, or fix bugs.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => githubSearchInputRef.current?.focus()}
                      className="text-left p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] hover:border-blue-500 transition-colors cursor-pointer space-y-2"
                    >
                      <FolderGit2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          Track a Repository
                        </div>
                        <p className="text-xs text-[#656d76] dark:text-[#8b949e] leading-relaxed">
                          Search GitHub, GitLab, or Bitbucket repos to browse files and run tests.
                        </p>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowBugModal(true)}
                      className="text-left p-4 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] hover:border-blue-500 transition-colors cursor-pointer space-y-2"
                    >
                      <GitPullRequest className="w-5 h-5 text-amber-600 dark:text-amber-400" />
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                          Report an Issue
                        </div>
                        <p className="text-xs text-[#656d76] dark:text-[#8b949e] leading-relaxed">
                          Log a bug with file and line context or open the incident pipeline.
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* Recent Activity & Contributors Feed */}
                  {(peers.length > 0 || incidentReports.length > 0) && (
                    <div className="rounded-lg border border-[#d0d7de] dark:border-[#30363d] overflow-hidden">
                      <div className="px-4 py-2.5 bg-[#f6f8fa] dark:bg-[#161b22] border-b border-[#d0d7de] dark:border-[#30363d] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-3 text-xs font-medium">
                          <button
                            type="button"
                            onClick={() => {
                              setWorkspaceDashboardTab('contributors');
                              setShowWorkspaceDashboard(true);
                            }}
                            className={`cursor-pointer ${
                              workspaceDashboardTab === 'contributors'
                                ? 'text-[#1f2328] dark:text-[#e6edf3] font-semibold'
                                : 'text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                            }`}
                          >
                            Contributors ({peers.length})
                          </button>
                          <span className="text-[#d0d7de] dark:text-[#30363d]">·</span>
                          <button
                            type="button"
                            onClick={() => {
                              setWorkspaceDashboardTab('prs');
                              setShowWorkspaceDashboard(true);
                            }}
                            className={`cursor-pointer ${
                              workspaceDashboardTab === 'prs'
                                ? 'text-[#1f2328] dark:text-[#e6edf3] font-semibold'
                                : 'text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                            }`}
                          >
                            Recent Incidents ({incidentReports.length})
                          </button>
                        </div>

                        {desktopNotifPermission === 'default' && (
                          <button
                            type="button"
                            onClick={requestDesktopNotificationPermission}
                            className="text-xs text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                          >
                            <Bell className="w-3.5 h-3.5" />
                            <span>Enable Alerts</span>
                          </button>
                        )}
                      </div>

                      <div className="divide-y divide-[#d0d7de] dark:divide-[#30363d] bg-white dark:bg-[#0d1117]">
                        {workspaceDashboardTab === 'contributors' ? (
                          peers.length === 0 ? (
                            <div className="p-4 text-xs text-[#656d76] dark:text-[#8b949e]">
                              No peers added yet. Add a handle in Direct Messages on the left.
                            </div>
                          ) : (
                            [...peers]
                              .sort((a, b) => b.proofOfWorkCommits - a.proofOfWorkCommits)
                              .map((peer) => (
                                <div
                                  key={peer.id}
                                  onClick={() => setSelectedPeerHandle(peer.handle)}
                                  className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] cursor-pointer transition-colors"
                                >
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    {peer.avatarUrl ? (
                                      <img
                                        src={peer.avatarUrl}
                                        alt={peer.handle}
                                        className="w-6 h-6 rounded-full shrink-0"
                                        referrerPolicy="no-referrer"
                                      />
                                    ) : (
                                      <div className="w-6 h-6 rounded-full bg-[#e6ebf1] dark:bg-[#30363d] flex items-center justify-center text-[10px] font-mono font-bold shrink-0">
                                        {peer.avatarInitials}
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <div className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                                        {peer.name}
                                      </div>
                                      <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                                        @{peer.handle}
                                      </div>
                                    </div>
                                  </div>
                                  <div className="text-right font-mono text-xs tabular-nums text-[#656d76] dark:text-[#8b949e] shrink-0">
                                    {peer.proofOfWorkCommits.toLocaleString()} commits · {peer.mergedPrs} PRs
                                  </div>
                                </div>
                              ))
                          )
                        ) : incidentReports.length === 0 ? (
                          <div className="p-4 text-xs text-[#656d76] dark:text-[#8b949e]">
                            No incidents logged yet. Click New Issue to open one.
                          </div>
                        ) : (
                          incidentReports.slice(0, 5).map((inc) => (
                            <div
                              key={inc.ticketId}
                              onClick={() => {
                                setSelectedIncidentTicketId(inc.ticketId);
                                setActiveTab('incidents');
                              }}
                              className="px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <GitCommit className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                                <div className="min-w-0">
                                  <div className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                                    {inc.ticketId} · {inc.summary}
                                  </div>
                                  <div className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] truncate">
                                    {getIncidentCategoryLabel(inc.issueType)} · {getIncidentTargetLabel(inc)} · {inc.status}
                                  </div>
                                </div>
                              </div>
                              <span className="text-xs font-mono text-blue-600 dark:text-blue-400 shrink-0">
                                {inc.issueType === 'app_endpoint' || inc.issueType === 'security_audit'
                                  ? 'Inspect →'
                                  : `L${inc.lineNumber} →`}
                              </span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            ) : !isSharkChannelActive && !hasProofOfWork ? (
              <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-3">
                <ShieldAlert className="w-6 h-6 text-red-500" />
                <h3 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Blocked by Proof-of-Work Gate (&lt;15 Commits)
                </h3>
                <button
                  type="button"
                  onClick={handleCloseActiveChannel}
                  className="px-3 py-1.5 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#21262d] rounded-md flex items-center gap-1 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Close</span>
                </button>
              </div>
            ) : !isSharkChannelActive && !isMutualFollow && activePeer ? (
              <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-3">
                <Lock className="w-6 h-6 text-amber-500" />
                <h3 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  Mutual Follow Required with @{activePeer.handle}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleFollowPeer(activePeer.handle)}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-md flex items-center gap-1.5 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Follow @{activePeer.handle}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseActiveChannel}
                    className="px-3 py-1.5 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#21262d] rounded-md flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </div>
            ) : !isSharkChannelActive && (globalFocusSwitch || activePeer?.focusModeOptOut) ? (
              <div className="flex-1 p-6 flex flex-col items-center justify-center text-center space-y-3">
                <SlidersHorizontal className="w-6 h-6 text-blue-500" />
                <h3 className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                  {globalFocusSwitch
                    ? 'Focus Mode Active'
                    : `${activePeer?.name || 'Peer'} is in Focus Mode`}
                </h3>
                <div className="flex items-center gap-2">
                  {globalFocusSwitch && (
                    <button
                      onClick={() => setGlobalFocusSwitch(false)}
                      className="px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md cursor-pointer"
                    >
                      Resume
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleCloseActiveChannel}
                    className="px-3 py-1.5 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#21262d] rounded-md flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Close</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 flex flex-col min-h-0">
                {/* Active Channel Header */}
                <div className="relative px-4 py-2.5 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {isSharkChannelActive ? (
                      <PenLine className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                    ) : (
                      <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                        {isSharkChannelActive ? 'Nerve Shark' : `@${activePeer?.handle || 'peer'}`}
                      </div>
                      <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] truncate">
                        {isSharkChannelActive
                          ? 'AI Chatbox & Code Guide · Type /exit to close'
                          : 'End-to-end encrypted P2P chat (AES-GCM-256)'}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto sm:shrink-0">
                    <div className="relative w-full sm:w-40 lg:w-48 order-last sm:order-none">
                      <Search className="w-3.5 h-3.5 text-[#656d76] dark:text-[#8b949e] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        value={chatMessageSearchQuery}
                        onChange={(e) => setChatMessageSearchQuery(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape' && chatMessageSearchQuery) {
                            setChatMessageSearchQuery('');
                          }
                        }}
                        aria-label="Search past messages in selected chat"
                        placeholder="Search messages..."
                        className="w-full pl-8 pr-6 py-1 text-xs rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] placeholder:text-[#656d76] dark:placeholder:text-[#8b949e] focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      {chatMessageSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setChatMessageSearchQuery('')}
                          aria-label="Clear message search"
                          className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                    {trimmedChatSearch && (
                      <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] tabular-nums">
                        {filteredCurrentMessages.length}/{currentMessages.length}
                      </span>
                    )}

                    {/* Drafts Menu Trigger with Shining Dot Notification */}
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDraftsMenu((prev) => !prev);
                          setConfirmClearChatAll(false);
                        }}
                        aria-expanded={showDraftsMenu}
                        title={
                          chatDrafts.length > 0
                            ? `${chatDrafts.length} draft(s) saved — click to review or resume`
                            : 'No saved drafts'
                        }
                        className={`relative px-2.5 py-1 text-xs font-medium rounded-md border flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                          showDraftsMenu
                            ? 'border-blue-500 bg-blue-600 text-white'
                            : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500'
                        }`}
                      >
                        <FileText className="w-3.5 h-3.5 shrink-0" />
                        <span>Drafts</span>
                        {chatDrafts.length > 0 && (
                          <span className="font-mono text-[11px] tabular-nums">
                            ({chatDrafts.length})
                          </span>
                        )}
                        {chatDrafts.length > 0 && (
                          <span
                            aria-label="Unattended drafts notification"
                            className="absolute -top-1 -right-1 flex h-2.5 w-2.5"
                          >
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-90" />
                            <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.95)]" />
                          </span>
                        )}
                      </button>
                    </div>

                    {/* General Delete All Entries Button (leaves chat open & clean to start afresh) */}
                    {currentMessages.length > 0 && (
                      confirmClearChatAll ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={handleClearActiveChatEntries}
                            className="px-2 py-1 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Delete All
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmClearChatAll(false)}
                            className="px-2 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] rounded-md whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setShowDraftsMenu(false);
                            setConfirmClearChatAll(true);
                          }}
                          title="Delete all entries in this chat and start fresh"
                          aria-label="Delete all entries in this chat"
                          className="px-2.5 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:text-red-600 dark:hover:text-red-400 hover:border-red-500/50 border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] rounded-md flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Clear All</span>
                        </button>
                      )
                    )}

                    <button
                      type="button"
                      onClick={handleCloseActiveChannel}
                      title={isSharkChannelActive ? 'Close Nerve Shark (moves entries to Drafts)' : 'Close chat (moves entries to Drafts)'}
                      aria-label={isSharkChannelActive ? 'Close Nerve Shark' : 'Close chat'}
                      className="px-2.5 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] hover:text-red-600 dark:hover:text-red-400 border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] rounded-md flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Close</span>
                    </button>
                  </div>
                </div>

                {/* Message Stream */}
                <div className="flex-1 p-4 sm:p-6 space-y-3.5 overflow-y-auto max-h-[calc(100vh-235px)]">
                  {currentMessages.length === 0 ? (
                    isSharkChannelActive ? (
                      <div className="max-w-xl mx-auto py-8 space-y-5">
                        <div className="space-y-1.5">
                          <p className="text-xs sm:text-sm text-[#656d76] dark:text-[#8b949e] leading-relaxed">
                            Use me as an everyday chatbox to learn how Nerve works, or ask me to review files, debug stack traces, and generate code patches.
                          </p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {[
                            'How do I use Nerve?',
                            'How do I track a GitHub repo and run tests?',
                            'How do E2EE peer chats and /bug tickets work?',
                            'Review the open file and suggest improvements',
                          ].map((starterPrompt) => (
                            <button
                              key={starterPrompt}
                              type="button"
                              onClick={() => void handleSendMessage(undefined, starterPrompt)}
                              className="text-left px-3 py-2.5 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] hover:border-blue-500 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] transition-colors cursor-pointer"
                            >
                              {starterPrompt}
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : (
                      <div className="h-full flex items-center justify-center text-xs text-[#656d76] dark:text-[#8b949e] py-12 text-center max-w-md mx-auto">
                        End-to-end encrypted chat open with @{activePeer?.handle || 'peer'}. Send a message, paste `owner/repo#branch/file:L10`, tag `@shark`, or run `/bug`.
                      </div>
                    )
                  ) : filteredCurrentMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center gap-2 text-center py-12">
                      <p className="text-xs text-[#656d76] dark:text-[#8b949e]">
                        No messages matching &quot;{trimmedChatSearch}&quot;.
                      </p>
                      <button
                        type="button"
                        onClick={() => setChatMessageSearchQuery('')}
                        className="px-2.5 py-1 rounded-md text-xs font-medium border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] cursor-pointer"
                      >
                        Clear search
                      </button>
                    </div>
                  ) : (
                    filteredCurrentMessages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`relative group rounded-lg border p-3.5 space-y-2 max-w-2xl ${
                          msg.senderRole === 'copilot'
                            ? 'border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22]'
                            : msg.senderRole === 'self'
                            ? 'ml-auto border-blue-200 dark:border-blue-900/60 bg-blue-50/60 dark:bg-[#13233a]'
                            : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#161b22]'
                        }`}
                      >
                        <div className="flex items-center justify-between text-xs text-[#656d76] dark:text-[#8b949e] gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            {msg.senderRole === 'copilot' && (
                              <PenLine className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                            )}
                            <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                              {msg.senderName}
                            </span>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <span className="font-mono text-[11px] mr-1">
                              {msg.timestamp}
                              {msg.edited ? ' · edited' : ''}
                            </span>
                            {msg.senderRole !== 'copilot' &&
                              msg.senderHandle !== 'nerve-shark' &&
                              (!isSharkChannelActive || msg.senderRole === 'self') && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleStartEditMessage(msg);
                                  }}
                                  title={isSharkChannelActive ? 'Edit question' : 'Edit message'}
                                  aria-label={isSharkChannelActive ? 'Edit question' : 'Edit message'}
                                  className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveReactionPickerMessageId(null);
                                setEditingMessageId(null);
                                setConfirmDeleteMessageId((prev) =>
                                  prev === msg.id ? null : msg.id
                                );
                              }}
                              title="Delete message"
                              aria-label="Delete message"
                              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#656d76] dark:text-[#8b949e] hover:text-red-500 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteMessageId(null);
                                setActiveReactionPickerMessageId((prev) =>
                                  prev === msg.id ? null : msg.id
                                );
                              }}
                              title="Add reaction emoji"
                              className="p-1 rounded hover:bg-black/5 dark:hover:bg-white/10 text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                              aria-label="Add reaction emoji"
                            >
                              <Smile className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {editingMessageId === msg.id ? (
                          <div className="space-y-2" onClick={(e) => e.stopPropagation()}>
                            <textarea
                              rows={2}
                              value={editingMessageText}
                              onChange={(e) => setEditingMessageText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  handleSaveEditMessage(msg.id);
                                } else if (e.key === 'Escape') {
                                  setEditingMessageId(null);
                                  setEditingMessageText('');
                                }
                              }}
                              className="w-full px-3 py-2 text-xs sm:text-sm rounded-md border border-blue-500 bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none"
                              autoFocus
                            />
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMessageId(null);
                                  setEditingMessageText('');
                                }}
                                className="px-2.5 py-1 rounded-md text-xs font-medium border border-[#d0d7de] dark:border-[#30363d] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditMessage(msg.id)}
                                disabled={!editingMessageText.trim()}
                                className="px-2.5 py-1 rounded-md text-xs font-semibold bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white cursor-pointer"
                              >
                                Save
                              </button>
                            </div>
                          </div>
                        ) : msg.senderRole === 'copilot' ? (
                          <MessageContentWithEditableCode
                            text={msg.text}
                            renderProse={(prose) =>
                              renderHighlightedMessageText(prose, trimmedChatSearch)
                            }
                            onUpdateText={(nextText) => {
                              if (!activePeerKey) return;
                              setMessagesByPeer((prev) => ({
                                ...prev,
                                [activePeerKey]: (prev[activePeerKey] || []).map((item) =>
                                  item.id === msg.id ? { ...item, text: nextText } : item
                                ),
                              }));
                            }}
                          />
                        ) : (
                          <p className="text-xs sm:text-sm text-[#1f2328] dark:text-[#e6edf3] leading-relaxed whitespace-pre-wrap">
                            {renderHighlightedMessageText(msg.text, trimmedChatSearch)}
                          </p>
                        )}

                        {confirmDeleteMessageId === msg.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-md border border-red-500/30 bg-red-500/5 text-xs"
                          >
                            <span className="text-[#1f2328] dark:text-[#e6edf3]">
                              Delete this message?
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteMessage(msg.id, 'me')}
                                className="px-2 py-1 rounded text-[11px] font-medium border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] cursor-pointer"
                              >
                                Delete for me
                              </button>
                              {canOpenP2PChannel && activePeer && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteMessage(msg.id, 'both')}
                                  className="px-2 py-1 rounded text-[11px] font-semibold bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                                >
                                  Delete for both
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMessageId(null)}
                                className="px-2 py-1 rounded text-[11px] text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Interactive Reactions */}
                        <div className="space-y-1.5 pt-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {msg.reactions &&
                              msg.reactions.map((reaction) => {
                                const hasReacted = reaction.users.includes(currentSenderHandle);
                                const userList = reaction.users
                                  .map((u) => (u === currentSenderHandle ? 'You' : `@${u}`))
                                  .join(', ');

                                return (
                                  <button
                                    key={reaction.emoji}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleToggleMessageReaction(msg.id, reaction.emoji);
                                    }}
                                    title={`Reacted by: ${userList}`}
                                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs transition-colors cursor-pointer border ${
                                      hasReacted
                                        ? 'bg-blue-50 dark:bg-blue-950/60 border-blue-500 text-blue-700 dark:text-blue-300 font-semibold'
                                        : 'bg-white dark:bg-[#0d1117] border-[#d0d7de] dark:border-[#30363d] text-[#656d76] dark:text-[#8b949e]'
                                    }`}
                                  >
                                    <span className="text-sm leading-none">{reaction.emoji}</span>
                                    <span className="font-mono text-[11px] font-medium leading-none">
                                      {reaction.count}
                                    </span>
                                  </button>
                                );
                              })}

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveReactionPickerMessageId((prev) =>
                                  prev === msg.id ? null : msg.id
                                );
                              }}
                              title="Choose reaction emoji"
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border transition-colors cursor-pointer ${
                                activeReactionPickerMessageId === msg.id
                                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-300 font-semibold'
                                  : 'border-dashed border-[#d0d7de] dark:border-[#30363d] text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                              }`}
                            >
                              <Smile className="w-3.5 h-3.5" />
                              <span>+</span>
                            </button>
                          </div>

                          {activeReactionPickerMessageId === msg.id && (
                            <div
                              className="w-full max-w-full flex flex-wrap items-center justify-between gap-1.5 p-2 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] shadow-lg z-30"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="flex flex-wrap items-center gap-1 flex-1 min-w-0">
                                {QUICK_REACTION_EMOJIS.map((emoji) => {
                                  const hasReacted = msg.reactions?.some(
                                    (r) => r.emoji === emoji && r.users.includes(currentSenderHandle)
                                  );
                                  return (
                                    <button
                                      key={emoji}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleToggleMessageReaction(msg.id, emoji);
                                        setActiveReactionPickerMessageId(null);
                                      }}
                                      className={`w-7 h-7 flex items-center justify-center rounded text-base transition-transform hover:scale-110 shrink-0 cursor-pointer ${
                                        hasReacted
                                          ? 'bg-blue-100 dark:bg-blue-900/60 ring-1 ring-blue-500'
                                          : 'hover:bg-black/5 dark:hover:bg-white/10'
                                      }`}
                                      title={`React with ${emoji}`}
                                    >
                                      {emoji}
                                    </button>
                                  );
                                })}
                              </div>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setActiveReactionPickerMessageId(null);
                                }}
                                className="w-6 h-6 flex items-center justify-center rounded text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer ml-auto shrink-0"
                                title="Close emoji picker"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {msg.parsedLinks &&
                          msg.parsedLinks.map((link, idx) => (
                            <div
                              key={`${msg.id}-link-${idx}`}
                              className="rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] p-2.5 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#1f2328] dark:text-[#e6edf3] font-mono truncate">
                                  {link.filePath}:{link.lineNumber}
                                </div>
                                <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] font-mono truncate">
                                  {link.repo}#{link.branch}
                                </div>
                              </div>
                              <button
                                onClick={() =>
                                  handleNavigateDeepLink(link.repo, link.filePath, link.lineNumber)
                                }
                                className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <FolderGit2 className="w-3 h-3" />
                                <span>L{link.lineNumber}</span>
                              </button>
                            </div>
                          ))}

                        {msg.incidentTicket && (
                          <div className="rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] p-2.5 space-y-2">
                            <div className="flex items-center justify-between text-xs font-mono">
                              <span className="font-semibold text-red-600 dark:text-red-400">
                                {msg.incidentTicket.ticketId} · {msg.incidentTicket.status}
                              </span>
                              <span className="text-[#656d76] dark:text-[#8b949e]">
                                {msg.incidentTicket.issueType === 'app_endpoint' ||
                                msg.incidentTicket.issueType === 'security_audit'
                                  ? getIncidentCategoryLabel(msg.incidentTicket.issueType)
                                  : `L${msg.incidentTicket.lineNumber}`}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                onClick={() =>
                                  handleResolveIncidentWithPR(msg.incidentTicket!.ticketId)
                                }
                                className="px-2.5 py-1 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-500 rounded-md flex items-center gap-1 cursor-pointer"
                              >
                                <GitPullRequest className="w-3 h-3" />
                                <span>
                                  {isIncidentResolvedStatus(msg.incidentTicket.status)
                                    ? msg.incidentTicket.issueType === 'app_endpoint' ||
                                      msg.incidentTicket.issueType === 'security_audit'
                                      ? 'Verified'
                                      : 'Merged'
                                    : msg.incidentTicket.issueType === 'app_endpoint' ||
                                      msg.incidentTicket.issueType === 'security_audit'
                                    ? 'Verify & Resolve'
                                    : 'Push PR'}
                                </span>
                              </button>

                              <button
                                onClick={() => {
                                  setSelectedIncidentTicketId(msg.incidentTicket!.ticketId);
                                  setActiveTab('incidents');
                                }}
                                className="px-2.5 py-1 text-xs font-medium text-[#1f2328] dark:text-[#e6edf3] bg-[#f6f8fa] dark:bg-[#21262d] border border-[#d0d7de] dark:border-[#30363d] rounded-md cursor-pointer"
                              >
                                Open Pipeline →
                              </button>
                            </div>
                          </div>
                        )}

                        {msg.sharedCodeSnippet && (
                          <div className="rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] overflow-hidden">
                            <div className="px-2.5 py-1.5 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] flex items-center justify-between gap-2 text-[11px] font-mono">
                              <div className="flex items-center gap-1.5 truncate">
                                <Code2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3] truncate">
                                  {msg.sharedCodeSnippet.filePath}
                                </span>
                                <span className="text-[#656d76] dark:text-[#8b949e]">
                                  · {msg.sharedCodeSnippet.language}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleNavigateDeepLink(
                                    msg.sharedCodeSnippet!.repo,
                                    msg.sharedCodeSnippet!.filePath,
                                    msg.sharedCodeSnippet!.highlightedLine
                                  )
                                }
                                className="text-blue-600 dark:text-blue-400 hover:underline shrink-0 cursor-pointer"
                              >
                                Inspect L{msg.sharedCodeSnippet.highlightedLine}
                              </button>
                            </div>
                            <div className="p-2 overflow-x-auto font-mono text-[11px] leading-relaxed">
                              {msg.sharedCodeSnippet.lines.map((snippetLine, sIdx) => {
                                const lineNum = msg.sharedCodeSnippet!.startLine + sIdx;
                                const isHighlighted =
                                  lineNum === msg.sharedCodeSnippet!.highlightedLine;
                                const snippetLang = detectCodeLanguage(
                                  msg.sharedCodeSnippet!.filePath,
                                  msg.sharedCodeSnippet!.language
                                );
                                return (
                                  <div
                                    key={lineNum}
                                    className={`flex items-start gap-2.5 px-1.5 py-0.5 rounded ${
                                      isHighlighted ? 'bg-red-500/20 font-semibold' : ''
                                    }`}
                                  >
                                    <span className="w-6 text-right text-[#656d76] dark:text-[#8b949e] select-none tabular-nums shrink-0">
                                      {lineNum}
                                    </span>
                                    <span className="whitespace-pre">
                                      {renderSyntaxHighlightedLine(snippetLine, snippetLang.id)}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {msg.copilotPatch && msg.copilotPatch.suggestedPatch && (
                          <EditableCodeBlock
                            code={msg.copilotPatch.suggestedPatch}
                            language={activeFile ? detectCodeLanguage(activeFile.path, activeFile.language).label : 'Patch'}
                            onSave={(nextCode) => {
                              if (!activePeerKey) return;
                              setMessagesByPeer((prev) => ({
                                ...prev,
                                [activePeerKey]: (prev[activePeerKey] || []).map((item) =>
                                  item.id === msg.id && item.copilotPatch
                                    ? {
                                        ...item,
                                        copilotPatch: {
                                          ...item.copilotPatch,
                                          suggestedPatch: nextCode,
                                          applied: false,
                                        },
                                      }
                                    : item
                                ),
                              }));
                            }}
                            leftFooterAction={
                              <button
                                type="button"
                                onClick={() => handleApplyPatchToCodespace(msg.id)}
                                className="px-2.5 py-1 text-[11px] font-medium text-white bg-blue-600 hover:bg-blue-500 rounded-md cursor-pointer whitespace-nowrap"
                              >
                                {msg.copilotPatch.applied || patchApplied
                                  ? 'Patch Applied'
                                  : 'Apply Suggested Fix'}
                              </button>
                            }
                          />
                        )}

                        {msg.senderRole === 'copilot' &&
                          msg.suggestedFollowUps &&
                          msg.suggestedFollowUps.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              {msg.suggestedFollowUps.map((followUp) => (
                                <button
                                  key={followUp}
                                  type="button"
                                  disabled={isSharkThinking}
                                  onClick={() => void handleSendMessage(undefined, followUp)}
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

                  {isSharkThinking && (
                    <div className="rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] p-3.5 max-w-md flex items-center justify-between gap-3 text-xs text-[#656d76] dark:text-[#8b949e]">
                      <div className="flex items-center gap-2">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-blue-600 dark:text-blue-400" />
                        <span>Nerve Shark is thinking...</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCancelNerveShark}
                        className="text-red-600 dark:text-red-400 hover:underline font-medium cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Composer (only shown when Nerve Shark or an active peer channel is open) */}
            {(canOpenP2PChannel || isSharkChannelActive) && (
              <div className="p-3.5 border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-2">
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {(() => {
                    const lastMsg = currentMessages[currentMessages.length - 1];
                    const hasOpenIncident =
                      Boolean(lastMsg?.incidentTicket) ||
                      incidentReports.some((r) => !isIncidentResolvedStatus(r.status));
                    const hasPendingPatch =
                      Boolean(lastMsg?.copilotPatch && !lastMsg.copilotPatch.applied) &&
                      !patchApplied;
                    const suggestions = isSharkChannelActive
                      ? [
                          'How do I use Nerve?',
                          'How do I connect API & SSH keys?',
                          ...(activeRepo && activeFile
                            ? [`Explain ${activeFile.path}`]
                            : ['How do I track a repository?']),
                        ]
                      : [
                          'Looking into it',
                          'Tests passed',
                          'Fix merged',
                          ...(hasOpenIncident ? ['Checking stack trace'] : []),
                          ...(hasPendingPatch ? ['Applying Shark patch'] : []),
                          ...(activeRepo && activeFile
                            ? [
                                `${activeRepo.repo}#${activeRepo.branch}/${activeFile.path}:L${highlightedLine}`,
                              ]
                            : []),
                        ];
                    return suggestions.map((replyText) => (
                      <button
                        key={replyText}
                        type="button"
                        onClick={() => handleSendMessage(undefined, replyText)}
                        className="px-2.5 py-1 rounded-md text-[11px] font-medium border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {replyText}
                      </button>
                    ));
                  })()}
                </div>

                <form onSubmit={(e) => handleSendMessage(e)} className="flex items-center gap-2">
                  <input
                    ref={chatComposerInputRef}
                    type="text"
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    placeholder={
                      isSharkChannelActive
                        ? 'Ask Nerve Shark how Nerve works, paste code, or type /exit to close...'
                        : 'Write a message, repo#branch/file:L42, @shark, or /bug...'
                    }
                    className="flex-1 min-w-0 px-3.5 py-2 text-xs sm:text-sm rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] placeholder:text-[#656d76] dark:placeholder:text-[#8b949e] focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  {isSharkThinking ? (
                    <button
                      type="button"
                      onClick={handleCancelNerveShark}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!composerText.trim()}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 rounded-md flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isOffline ? 'Queue' : 'Send'}</span>
                    </button>
                  )}
                </form>
              </div>
            )}
          </section>

          {/* =================================================================
              RIGHT DRAWER: Code Viewer & Shared Codespace Terminal
          ================================================================= */}
          <div
            id="workspace-code-terminal-drawer"
            aria-hidden={!isCodeDrawerOpen}
            inert={!isCodeDrawerOpen ? true : undefined}
            className={`shrink-0 transition-[max-height,width,opacity,border-color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
              isCodeDrawerOpen
                ? `${
                    displayBoardMode === 'split' && activeRepo && terminalExecutionAnalysis
                      ? 'w-full lg:w-[700px] xl:w-[780px]'
                      : 'w-full lg:w-[440px]'
                  } max-h-[4800px] lg:max-h-none opacity-100 border-t lg:border-t-0 lg:border-l border-[#d0d7de] dark:border-[#30363d] overflow-x-hidden lg:overflow-y-visible`
                : 'w-full lg:w-0 max-h-0 lg:max-h-none opacity-0 border-t-0 lg:border-l-0 border-transparent overflow-hidden pointer-events-none select-none'
            }`}
          >
            <section
              className={`w-full ${
                displayBoardMode === 'split' && activeRepo && terminalExecutionAnalysis
                  ? 'lg:w-[700px] xl:w-[780px]'
                  : 'lg:w-[440px]'
              } h-full bg-white dark:bg-[#0d1117] flex flex-col justify-between transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                isCodeDrawerOpen
                  ? 'translate-y-0 lg:translate-x-0 opacity-100'
                  : 'translate-y-3 lg:translate-y-0 lg:translate-x-8 opacity-0'
              }`}
            >
              {/* File Header & Repo/File Switcher */}
              <div className="p-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-2.5">
                {/* Row 1: Active File Path (hover-to-copy) + Primary Actions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {activeFile ? (
                      <div className="group flex items-center gap-1.5 min-w-0">
                        <button
                          type="button"
                          onClick={handleCopyActiveFilePath}
                          title={`Click to copy full path: ${
                            activeRepo ? `${activeRepo.repo}/${activeFile.path}` : activeFile.path
                          }`}
                          className="flex items-center gap-1.5 min-w-0 text-left rounded px-1 -mx-1 py-0.5 hover:bg-black/5 dark:hover:bg-white/5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-blue-500 transition-colors cursor-pointer"
                        >
                          <span className="text-xs font-bold text-[#1f2328] dark:text-[#e6edf3] font-mono truncate">
                            {activeFile.path}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-mono shrink-0 transition-opacity duration-150 ${
                              copiedFilePathFeedback
                                ? 'opacity-100 text-emerald-600 dark:text-emerald-400'
                                : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 text-[#656d76] dark:text-[#8b949e]'
                            }`}
                          >
                            {copiedFilePathFeedback ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </span>
                        </button>
                        <span className="text-[11px] font-mono text-blue-600 dark:text-blue-400 shrink-0 whitespace-nowrap">
                          · {detectCodeLanguage(activeFile.path, activeFile.language).label}
                        </span>
                      </div>
                    ) : (
                      <div className="text-xs font-bold text-[#1f2328] dark:text-[#e6edf3] font-mono truncate">
                        No repository tracked
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeFile && (
                      <button
                        type="button"
                        onClick={handleShareFileToChat}
                        disabled={!canOpenP2PChannel || !activePeer}
                        title={
                          canOpenP2PChannel && activePeer
                            ? `Share ${activeFile.path}:L${highlightedLine} snippet to chat`
                            : 'Select a mutual peer channel to share file snippets'
                        }
                        className="px-2 py-1 rounded-md text-[11px] font-medium border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500 dark:hover:border-blue-400 disabled:opacity-40 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        {sharedFileFeedback ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Share2 className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        )}
                        <span>{sharedFileFeedback ? 'Shared' : 'Share'}</span>
                      </button>
                    )}
                    {activeFile?.patchedLines && (
                      <button
                        type="button"
                        onClick={() => setPatchApplied(!patchApplied)}
                        className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          patchApplied
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-blue-600 hover:bg-blue-500 text-white'
                        }`}
                      >
                        {patchApplied ? 'Fix Applied' : 'Apply Fix'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextState = !showTerminal;
                        setShowTerminal(nextState);
                        if (nextState) {
                          setIsCodeDrawerOpen(true);
                          setTimeout(() => {
                            terminalSectionRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'start',
                            });
                            terminalInputRef.current?.focus();
                          }, 80);
                        }
                      }}
                      className={`px-2 py-1 rounded-md text-[11px] font-medium border transition-colors flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                        showTerminal
                          ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/40 text-blue-600 dark:text-blue-300 font-semibold'
                          : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-neutral-400'
                      }`}
                    >
                      <Terminal className="w-3 h-3" />
                      <span>Terminal</span>
                    </button>
                  </div>
                </div>

                {/* Row 2: Dedicated Repository Metadata Bar (No overlap with Share File) */}
                {activeRepo ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#d0d7de]/70 dark:border-[#30363d]/70 text-[11px] font-mono">
                    <div className="flex items-center gap-1.5 min-w-0 text-[#656d76] dark:text-[#8b949e]">
                      <FolderGit2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                        {activeRepo.repo}
                      </span>
                      <span className="shrink-0 tabular-nums">· L{highlightedLine}</span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={getGitHubRepoUrl(activeRepo)}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${activeRepo.repo} on GitHub`}
                        aria-label={`Open ${activeRepo.repo} on GitHub`}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500 hover:text-blue-600 dark:hover:text-blue-400 transition-colors whitespace-nowrap"
                      >
                        <ExternalLink className="w-2.5 h-2.5" />
                        <span>GitHub</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleToggleRepoStar(activeRepo.repo)}
                        aria-pressed={Boolean(starredRepos[activeRepo.repo])}
                        title={`${(
                          (activeRepo.stars ?? 0) + (starredRepos[activeRepo.repo] ? 1 : 0)
                        ).toLocaleString()} GitHub Stars — click to ${
                          starredRepos[activeRepo.repo] ? 'unstar' : 'star'
                        }`}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors cursor-pointer whitespace-nowrap ${
                          starredRepos[activeRepo.repo]
                            ? 'border-amber-500/50 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                            : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-amber-500/60'
                        }`}
                      >
                        <Star
                          className={`w-2.5 h-2.5 ${
                            starredRepos[activeRepo.repo]
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-amber-500'
                          }`}
                        />
                        <span className="tabular-nums font-semibold">
                          {formatStarCount(
                            (activeRepo.stars ?? 0) + (starredRepos[activeRepo.repo] ? 1 : 0)
                          )}
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#656d76] dark:text-[#8b949e] font-mono truncate">
                    Search any repository in the sidebar to inspect files
                  </div>
                )}

                {/* Row 3: Quick Repo Switcher (with inline Close) & Collapsible File Explorer Toggle */}
                {Object.keys(repositories).length > 0 && (
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <div className="flex items-center gap-1.5 overflow-x-auto min-w-0">
                      {Object.values(repositories).map((repoObj) => {
                        const isSelectedRepo = activeRepo?.repo === repoObj.repo;
                        return (
                          <div
                            key={repoObj.repo}
                            className={`inline-flex items-center rounded-md border text-[11px] font-mono transition-colors shrink-0 ${
                              isSelectedRepo
                                ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                : 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] border-[#d0d7de] dark:border-[#30363d]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                const firstFile = Object.keys(repoObj.files)[0];
                                if (firstFile) {
                                  void handleSelectRepoFile(
                                    repoObj.repo,
                                    firstFile,
                                    repoObj.files[firstFile].bugLine || 1
                                  );
                                }
                              }}
                              className="pl-2 pr-1 py-0.5 cursor-pointer whitespace-nowrap"
                            >
                              {repoObj.repo.split('/')[1] || repoObj.repo}
                            </button>
                            <button
                              type="button"
                              title={`Close ${repoObj.repo}`}
                              aria-label={`Close ${repoObj.repo}`}
                              onClick={(e) => handleCloseTrackedRepository(repoObj.repo, e)}
                              className={`pr-1.5 pl-0.5 py-0.5 cursor-pointer ${
                                isSelectedRepo
                                  ? 'text-white/80 hover:text-white'
                                  : 'text-[#656d76] hover:text-red-500'
                              }`}
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {activeRepo && (
                      <button
                        type="button"
                        onClick={() => setShowFileExplorer((prev) => !prev)}
                        className="px-2 py-0.5 rounded-md text-[11px] font-mono border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] hover:border-blue-500 flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        {showFileExplorer ? (
                          <ChevronDown className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        ) : (
                          <ChevronRight className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                        )}
                        <span>Files ({Object.keys(activeRepo.files).length})</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Collapsible Repository File Explorer Tree */}
                {activeRepo && showFileExplorer && (
                  <div className="rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] overflow-hidden font-mono text-xs">
                    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] text-[11px] text-[#656d76] dark:text-[#8b949e]">
                      <span className="font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                        Explorer · {activeRepo.branch}
                      </span>
                      <span className="tabular-nums">
                        {Object.keys(activeRepo.files).length} files
                      </span>
                    </div>
                    <div className="p-2 max-h-48 overflow-y-auto space-y-0.5">
                    {(() => {
                      const fileTree = buildRepositoryFileTree(Object.keys(activeRepo.files));
                      const renderNodes = (
                        nodes: FileExplorerTreeNode[],
                        depth = 0
                      ): React.ReactNode =>
                        nodes.map((node) => {
                          if (node.type === 'folder') {
                            const isCollapsed = Boolean(collapsedDirs[node.fullPath]);
                            return (
                              <div key={node.fullPath}>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollapsedDirs((prev) => ({
                                      ...prev,
                                      [node.fullPath]: !prev[node.fullPath],
                                    }))
                                  }
                                  style={{ paddingLeft: `${depth * 12 + 6}px` }}
                                  className="w-full py-1 pr-2 rounded flex items-center gap-1.5 text-left text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#161b22] cursor-pointer"
                                >
                                  {isCollapsed ? (
                                    <ChevronRight className="w-3 h-3 text-[#656d76] shrink-0" />
                                  ) : (
                                    <ChevronDown className="w-3 h-3 text-[#656d76] shrink-0" />
                                  )}
                                  {isCollapsed ? (
                                    <Folder className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                  ) : (
                                    <FolderOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                                  )}
                                  <span className="truncate font-semibold">{node.name}</span>
                                </button>
                                {!isCollapsed &&
                                  node.children &&
                                  renderNodes(node.children, depth + 1)}
                              </div>
                            );
                          }

                          const isCurrentFile = activeFile?.path === node.fullPath;
                          const fileMeta = activeRepo.files[node.fullPath];
                          const langBadge = detectCodeLanguage(
                            node.fullPath,
                            fileMeta?.language
                          ).label;

                          return (
                            <button
                              key={node.fullPath}
                              type="button"
                              onClick={() => {
                                void handleSelectRepoFile(
                                  activeRepo.repo,
                                  node.fullPath,
                                  fileMeta?.bugLine || 1
                                );
                              }}
                              style={{ paddingLeft: `${depth * 12 + 20}px` }}
                              className={`w-full py-1 pr-2 rounded flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                                isCurrentFile
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#161b22]'
                              }`}
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <FileCode
                                  className={`w-3.5 h-3.5 shrink-0 ${
                                    isCurrentFile
                                      ? 'text-white'
                                      : 'text-emerald-600 dark:text-emerald-400'
                                  }`}
                                />
                                <span className="truncate">{node.name}</span>
                              </span>
                              <span
                                className={`text-[10px] shrink-0 ${
                                  isCurrentFile
                                    ? 'text-white/90'
                                    : 'text-black/50 dark:text-white/50'
                                }`}
                              >
                                {langBadge}
                              </span>
                            </button>
                          );
                        });

                      return renderNodes(fileTree);
                    })()}
                    </div>
                  </div>
                )}

                {/* Display Board Controls Bar: sits directly under "Search any repository in the sidebar to inspect files" / metadata, on top of the display board (not inside it) */}
                {(activeRepo || terminalExecutionAnalysis) && (
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 pt-2 border-t border-[#d0d7de]/70 dark:border-[#30363d]/70">
                    {/* Left Edge: Conditional Repos & Execution Tag Placeholders */}
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      {activeRepo && (
                        <button
                          type="button"
                          onClick={() => setDisplayBoardMode('repo')}
                          title="Show Repositories workflow in full"
                          className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border cursor-pointer transition-colors ${
                            displayBoardMode === 'repo'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : displayBoardMode === 'split'
                              ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40'
                              : 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] border-[#d0d7de] dark:border-[#30363d] hover:border-blue-500'
                          }`}
                        >
                          Repos
                        </button>
                      )}
                      {terminalExecutionAnalysis && (
                        <button
                          type="button"
                          onClick={() => setDisplayBoardMode('test')}
                          title={`Show ${terminalExecutionAnalysis.tag} workflow in full`}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono font-semibold border cursor-pointer transition-colors ${
                            displayBoardMode === 'test'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : displayBoardMode === 'split'
                              ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/40'
                              : 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] border-[#d0d7de] dark:border-[#30363d] hover:border-blue-500'
                          }`}
                        >
                          {terminalExecutionAnalysis.tag}
                        </button>
                      )}
                    </div>

                    {/* Center: br Split Toggle (ONLY visible when BOTH Repos and Execution Tag workflows exist) */}
                    <div className="flex items-center justify-center">
                      {activeRepo && terminalExecutionAnalysis && (
                        <button
                          type="button"
                          onClick={() => {
                            if (displayBoardMode === 'split') {
                              setDisplayBoardMode(preSplitDisplayMode);
                            } else {
                              setPreSplitDisplayMode(
                                displayBoardMode === 'repo' ? 'repo' : 'test'
                              );
                              setDisplayBoardMode('split');
                            }
                          }}
                          aria-pressed={displayBoardMode === 'split'}
                          title={
                            displayBoardMode === 'split'
                              ? 'Collapse side-by-side split view and restore initial workflow'
                              : 'View Repos and execution outputs side by side'
                          }
                          className={`px-2.5 py-0.5 rounded text-[11px] font-mono font-bold border cursor-pointer transition-colors ${
                            displayBoardMode === 'split'
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] border-[#d0d7de] dark:border-[#30363d] hover:border-blue-500'
                          }`}
                        >
                          br
                        </button>
                      )}
                    </div>

                    {/* Right Edge: Icon-Only Full Display, Copy & Download Buttons */}
                    <div className="flex items-center justify-end gap-1 shrink-0">
                      {((displayBoardMode === 'repo' && activeRepo && (activeFile || repoContinuousRuns.length > 0)) ||
                        (displayBoardMode === 'test' && terminalExecutionAnalysis) ||
                        (displayBoardMode === 'split' && activeRepo && terminalExecutionAnalysis)) && (
                        <>
                          <button
                            type="button"
                            aria-label={
                              isDisplayBoardExpandedAll
                                ? 'Collapse outputs to single accordion view'
                                : 'Full display all outputs'
                            }
                            aria-pressed={isDisplayBoardExpandedAll}
                            onClick={() => setIsDisplayBoardExpandedAll((prev) => !prev)}
                            title={
                              isDisplayBoardExpandedAll
                                ? 'Accordion view (collapse previous outputs)'
                                : 'Full display (expand all outputs with chambered scroll)'
                            }
                            className={`p-1 rounded border cursor-pointer transition-colors ${
                              isDisplayBoardExpandedAll
                                ? 'border-blue-500 bg-blue-600 text-white'
                                : 'border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                            }`}
                          >
                            {isDisplayBoardExpandedAll ? (
                              <Minimize2 className="w-3.5 h-3.5" />
                            ) : (
                              <Maximize2 className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label="Copy display content"
                            onClick={handleCopyDisplayBoard}
                            title={copiedDisplayBoard ? 'Copied' : 'Copy display content'}
                            className="p-1 rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer transition-colors"
                          >
                            {copiedDisplayBoard ? (
                              <Check className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            aria-label="Download display content"
                            onClick={handleDownloadDisplayBoard}
                            title="Download display content as .txt"
                            className="p-1 rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer transition-colors"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Display Board Body: Repo Code, Execution Analysis, or br Side-by-Side Split with Rotate & Chambered Scroll */}
              <div className="flex-1 bg-white dark:bg-black p-3 font-mono text-xs leading-relaxed min-h-[180px]">
                {(() => {
                  const renderAnalysisDetailBlock = (
                    analysisData: TerminalExecutionAnalysis
                  ) => (
                    <div className="space-y-3">
                      <div
                        className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2 ${
                          analysisData.verdict === 'success'
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                        }`}
                      >
                        <span
                          className={`w-2 h-2 rounded-full shrink-0 ${
                            analysisData.verdict === 'success' ? 'bg-emerald-500' : 'bg-red-500'
                          }`}
                        />
                        <span>{analysisData.headline}</span>
                      </div>

                      {analysisData.observations.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                            Key Observations &amp; Deductions:
                          </div>
                          {analysisData.observations.map((obs, obsIdx) => (
                            <div
                              key={`${obs.title}-${obsIdx}`}
                              className={`p-2 rounded border text-[11px] space-y-0.5 ${
                                obs.severity === 'error'
                                  ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                                  : obs.severity === 'warn'
                                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                  : obs.severity === 'ok'
                                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                  : 'border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 text-neutral-800 dark:text-neutral-200'
                              }`}
                            >
                              <div className="font-bold">{obs.title}</div>
                              <div className="opacity-90">{obs.detail}</div>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="space-y-1">
                        <div className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                          Line-by-Line Output ({analysisData.lines.length} lines):
                        </div>
                        {analysisData.lines.map((line) => (
                          <div
                            key={line.lineNum}
                            className={`p-2 rounded border text-[11px] space-y-1 ${
                              line.status === 'error'
                                ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                                : line.status === 'warn'
                                ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                                : line.status === 'ok'
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                                : 'border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200'
                            }`}
                          >
                            <div className="flex items-start gap-2">
                              <span className="shrink-0 font-bold tabular-nums text-neutral-400">
                                L{line.lineNum}:
                              </span>
                              <span className="whitespace-pre-wrap break-all">{line.text}</span>
                            </div>
                            {line.reason && (
                              <div className="pl-6 text-[10px] opacity-80 italic">
                                → {line.reason}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  );

                  const renderAccordionRunsList = (
                    runs: TerminalContinuousRun[],
                    selectedRunId: string | null,
                    onToggleRun: (id: string) => void
                  ) => (
                    <div className="space-y-2">
                      {runs.map((run, idx) => {
                        const isLatest = idx === runs.length - 1;
                        const effectiveSelectedId =
                          selectedRunId === null && runs.length === 1
                            ? run.id
                            : selectedRunId ?? (isLatest ? run.id : null);
                        const isOpen =
                          isDisplayBoardExpandedAll || effectiveSelectedId === run.id;

                        return (
                          <div
                            key={run.id}
                            className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/40 dark:bg-neutral-950/50 overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={() => onToggleRun(run.id)}
                              aria-expanded={isOpen}
                              className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    run.exitCode === 0 ? 'bg-emerald-500' : 'bg-red-500'
                                  }`}
                                />
                                <span className="text-[11px] font-semibold truncate text-neutral-800 dark:text-neutral-200">
                                  [{run.analysis.tag}] $ {run.command}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] tabular-nums text-neutral-500 dark:text-neutral-400">
                                  {run.executedAt}
                                </span>
                                {isOpen ? (
                                  <ChevronUp className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                                )}
                              </div>
                            </button>
                            {isOpen && (
                              <div className="p-2.5 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black">
                                {renderAnalysisDetailBlock(run.analysis)}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );

                  const renderExecutionWorkflowPane = () => {
                    if (!terminalExecutionAnalysis) return null;
                    const runsToRender =
                      executionContinuousRuns.length > 0
                        ? executionContinuousRuns
                        : [
                            {
                              id: 'exec-current',
                              command: terminalExecutionAnalysis.tag,
                              executedAt: '',
                              exitCode: terminalExecutionAnalysis.verdict === 'success' ? 0 : 1,
                              analysis: terminalExecutionAnalysis,
                            },
                          ];

                    return renderAccordionRunsList(
                      runsToRender,
                      activeExecRunId,
                      (clickedId) => {
                        if (isDisplayBoardExpandedAll) {
                          setIsDisplayBoardExpandedAll(false);
                          setActiveExecRunId(clickedId);
                        } else {
                          setActiveExecRunId((prev) => (prev === clickedId ? '__none__' : clickedId));
                        }
                      }
                    );
                  };

                  const renderRepoWorkflowPane = () => {
                    const viewerLang = detectCodeLanguage(activeFile?.path, activeFile?.language);
                    const hasRepoRuns = repoContinuousRuns.length > 0;
                    const isFileSourceOpen =
                      isDisplayBoardExpandedAll || !hasRepoRuns || activeRepoRunId === '__source__';

                    return (
                      <div className="space-y-3">
                        {hasRepoRuns &&
                          renderAccordionRunsList(
                            repoContinuousRuns,
                            activeRepoRunId,
                            (clickedId) => {
                              if (isDisplayBoardExpandedAll) {
                                setIsDisplayBoardExpandedAll(false);
                                setActiveRepoRunId(clickedId);
                              } else {
                                setActiveRepoRunId((prev) =>
                                  prev === clickedId ? '__none__' : clickedId
                                );
                              }
                            }
                          )}

                        {displayedCodeLines.length === 0 ? (
                          !hasRepoRuns && (
                            <div className="h-full flex items-center justify-center text-black/60 dark:text-white/60 text-xs py-10 text-center">
                              Search and track any repository channel to inspect live source files.
                            </div>
                          )
                        ) : hasRepoRuns ? (
                          <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 overflow-hidden">
                            <button
                              type="button"
                              onClick={() => {
                                if (isDisplayBoardExpandedAll) {
                                  setIsDisplayBoardExpandedAll(false);
                                  setActiveRepoRunId('__source__');
                                } else {
                                  setActiveRepoRunId((prev) =>
                                    prev === '__source__' ? '__none__' : '__source__'
                                  );
                                }
                              }}
                              aria-expanded={isFileSourceOpen}
                              className="w-full px-2.5 py-1.5 flex items-center justify-between gap-2 text-left bg-neutral-50/40 dark:bg-neutral-950/50 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer transition-colors"
                            >
                              <span className="text-[11px] font-semibold truncate text-neutral-800 dark:text-neutral-200">
                                {activeFile?.path || 'Source File'} ({displayedCodeLines.length} lines)
                              </span>
                              {isFileSourceOpen ? (
                                <ChevronUp className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                              ) : (
                                <ChevronDown className="w-3.5 h-3.5 text-neutral-500 dark:text-neutral-400 shrink-0" />
                              )}
                            </button>
                            {isFileSourceOpen && (
                              <div className="p-2 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black">
                                {displayedCodeLines.map((lineText, idx) => {
                                  const displayLineNum = idx + 1;
                                  const isTargetLine = displayLineNum === highlightedLine;

                                  return (
                                    <div
                                      key={displayLineNum}
                                      onClick={() => setHighlightedLine(displayLineNum)}
                                      className={`flex items-start gap-3 px-2 py-0.5 rounded cursor-pointer ${
                                        isTargetLine
                                          ? 'bg-red-500/20 text-black dark:text-white font-semibold'
                                          : 'text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900'
                                      }`}
                                    >
                                      <span className="w-7 text-right text-black/50 dark:text-white/50 select-none tabular-nums shrink-0">
                                        {displayLineNum}
                                      </span>
                                      <span className="whitespace-pre">
                                        {renderSyntaxHighlightedLine(lineText, viewerLang.id)}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div>
                            {displayedCodeLines.map((lineText, idx) => {
                              const displayLineNum = idx + 1;
                              const isTargetLine = displayLineNum === highlightedLine;

                              return (
                                <div
                                  key={displayLineNum}
                                  onClick={() => setHighlightedLine(displayLineNum)}
                                  className={`flex items-start gap-3 px-2 py-0.5 rounded cursor-pointer ${
                                    isTargetLine
                                      ? 'bg-red-500/20 text-black dark:text-white font-semibold'
                                      : 'text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900'
                                  }`}
                                >
                                  <span className="w-7 text-right text-black/50 dark:text-white/50 select-none tabular-nums shrink-0">
                                    {displayLineNum}
                                  </span>
                                  <span className="whitespace-pre">
                                    {renderSyntaxHighlightedLine(lineText, viewerLang.id)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  };

                  if (!activeRepo && !terminalExecutionAnalysis) {
                    return (
                      <div className="h-full flex items-center justify-center text-black/60 dark:text-white/60 text-xs py-10 text-center">
                        Search and track any repository channel to inspect live source files.
                      </div>
                    );
                  }

                  const boardContentKey = `${displayBoardMode}-${isDisplayBoardExpandedAll}-${executionContinuousRuns.length}-${repoContinuousRuns.length}-${activeExecRunId || ''}-${activeRepoRunId || ''}-${activeFile?.path || ''}`;

                  if (displayBoardMode === 'split' && activeRepo && terminalExecutionAnalysis) {
                    const leftLabel = isDisplayBoardSwapped
                      ? terminalExecutionAnalysis.tag
                      : `Repos · ${activeRepo.repo.split('/')[1] || activeRepo.repo}`;
                    const rightLabel = isDisplayBoardSwapped
                      ? `Repos · ${activeRepo.repo.split('/')[1] || activeRepo.repo}`
                      : terminalExecutionAnalysis.tag;

                    return (
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2 h-full min-h-[220px]">
                        {/* Left Workflow Pane */}
                        <div className="min-w-0 flex flex-col">
                          <div className="mb-2 pb-1 border-b border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 truncate">
                            {leftLabel}
                          </div>
                          <ChamberedWorkflowViewport
                            maxHeightClass="max-h-[360px]"
                            contentKey={`${boardContentKey}-left-${isDisplayBoardSwapped}`}
                          >
                            {isDisplayBoardSwapped
                              ? renderExecutionWorkflowPane()
                              : renderRepoWorkflowPane()}
                          </ChamberedWorkflowViewport>
                        </div>

                        {/* Vertical Separating Line with Centered Rotate Toggle */}
                        <div className="relative flex md:flex-col items-center justify-center min-h-[28px] md:min-h-0 md:min-w-[26px]">
                          <div className="h-px w-full md:w-px md:h-full bg-[#d0d7de] dark:bg-[#30363d]" />
                          <button
                            type="button"
                            onClick={() => setIsDisplayBoardSwapped((prev) => !prev)}
                            aria-label="Rotate workflows left and right"
                            title={
                              isDisplayBoardSwapped
                                ? 'Rotate back: Repos Left / Execution Right'
                                : 'Rotate: Swap Left and Right workflows'
                            }
                            className="absolute z-10 p-1.5 rounded-full border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#656d76] dark:text-[#8b949e] hover:text-blue-600 dark:hover:text-blue-400 hover:border-blue-500 shadow-sm cursor-pointer transition-colors"
                          >
                            <ArrowLeftRight className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Right Workflow Pane */}
                        <div className="min-w-0 flex flex-col">
                          <div className="mb-2 pb-1 border-b border-neutral-200 dark:border-neutral-800 text-[10px] font-bold uppercase tracking-wider text-neutral-500 dark:text-neutral-400 truncate">
                            {rightLabel}
                          </div>
                          <ChamberedWorkflowViewport
                            maxHeightClass="max-h-[360px]"
                            contentKey={`${boardContentKey}-right-${isDisplayBoardSwapped}`}
                          >
                            {isDisplayBoardSwapped
                              ? renderRepoWorkflowPane()
                              : renderExecutionWorkflowPane()}
                          </ChamberedWorkflowViewport>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <ChamberedWorkflowViewport
                      maxHeightClass="max-h-[340px]"
                      contentKey={boardContentKey}
                    >
                      {displayBoardMode === 'test' && terminalExecutionAnalysis
                        ? renderExecutionWorkflowPane()
                        : renderRepoWorkflowPane()}
                    </ChamberedWorkflowViewport>
                  );
                })()}
              </div>

              {/* Persistent Multi-Terminal Session Drawer */}
              <div ref={terminalSectionRef}>
                {showTerminal && (
                  <div className="border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-3 space-y-2 relative">
                    {/* Summary View at the Top of the Terminal Area: Only renders when active terminal execution has Running/Success/Failure output */}
                    {(() => {
                      const buildSummary = deriveTerminalInstanceSummary(
                        activeTerminalInstance
                      );
                      if (buildSummary.status === 'Idle') return null;

                      const badgeStyle =
                        buildSummary.status === 'Passing'
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/40'
                          : buildSummary.status === 'Failing'
                          ? 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/40'
                          : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/40';
                      const dotStyle =
                        buildSummary.status === 'Passing'
                          ? 'bg-emerald-500'
                          : buildSummary.status === 'Failing'
                          ? 'bg-red-500'
                          : 'bg-amber-400 animate-pulse';

                      return (
                        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black text-[11px] font-mono text-black dark:text-white">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 ${badgeStyle}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${dotStyle}`} />
                              {buildSummary.label}
                            </span>
                            <span className="truncate text-black/70 dark:text-white/70">
                              {buildSummary.detail}
                            </span>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Row 1: Compact Terminal Tabs + Primary Actions (Run, PRs, Workspace Overflow) */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-neutral-200 dark:border-neutral-800 pb-1.5 text-xs font-mono text-black dark:text-white">
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        {/* Interactive Visual Tab Bar */}
                        {terminalInstances.map((inst, tabIdx) => {
                          const isCurrentInstance = inst.id === activeTerminalInstance.id;
                          const anySubRunning = Object.values(inst.subTabs).some(
                            (st) => st.isRunning
                          );
                          const instBuild = deriveBuildSubTabSummary(inst.subTabs.build);
                          const isError = inst.status === 'error' || instBuild.status === 'Failing';
                          const isSuccess = inst.status === 'success' || instBuild.status === 'Passing';

                          const displayTabName =
                            effectiveSplitDirection === 'horizontal' || isCurrentInstance
                              ? inst.name
                              : inst.name.toLowerCase() === 'terminal'
                              ? 'Term..'
                              : inst.name.length > 3
                              ? `${inst.name.slice(0, 3)}..`
                              : inst.name;

                          return (
                            <div
                              key={inst.id}
                              title={`${inst.name} (${inst.subTabs[inst.activeSubTab].label}) — CWD: ${
                                inst.cwd || 'workspace'
                              } — Click to focus; double-click or right-click to rename (Alt+${tabIdx + 1})`}
                              onClick={() => handleFocusTerminalInstance(inst.id, true)}
                              onContextMenu={(e) => handleOpenTerminalTabContextMenu(inst, e)}
                              onDoubleClick={(e) => handleOpenTerminalTabContextMenu(inst, e)}
                              className={`px-2 py-0.5 rounded text-[11px] font-mono flex items-center gap-1.5 border transition-all cursor-pointer shrink-0 ${
                                isCurrentInstance
                                  ? 'bg-blue-600 text-white border-blue-600 font-semibold ring-1 ring-blue-500/40 shadow-xs'
                                  : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-800 hover:border-neutral-400'
                              }`}
                            >
                              <span
                                className={`text-[9px] px-1 py-0.2 rounded font-bold shrink-0 ${
                                  isCurrentInstance
                                    ? 'bg-blue-800 text-white/90'
                                    : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-500'
                                }`}
                              >
                                {tabIdx + 1}
                              </span>
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                  anySubRunning
                                    ? 'bg-amber-400 animate-pulse'
                                    : isError
                                    ? 'bg-red-500'
                                    : isSuccess
                                    ? 'bg-emerald-400'
                                    : isCurrentInstance
                                    ? 'bg-white'
                                    : 'bg-emerald-500'
                                }`}
                              />
                              <span className="font-semibold">{displayTabName}</span>
                              <button
                                type="button"
                                title={`Rename ${inst.name} (max 8 chars, no spaces or .)`}
                                onClick={(e) => handleOpenTerminalTabContextMenu(inst, e)}
                                className={`p-0.5 rounded transition-colors cursor-pointer ${
                                  isCurrentInstance
                                    ? 'hover:bg-blue-700 text-white/80 hover:text-white'
                                    : 'hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-500 hover:text-black dark:hover:text-white'
                                }`}
                              >
                                <Edit3 className="w-2.5 h-2.5" />
                              </button>
                              {inst.isDeletable && (
                                <button
                                  type="button"
                                  title={`Close session ${inst.name} (Alt+W)`}
                                  onClick={(e) => handleDeleteTerminalInstance(inst.id, e)}
                                  className={`p-0.5 rounded transition-colors cursor-pointer ${
                                    isCurrentInstance
                                      ? 'hover:bg-blue-700 text-white/90 hover:text-white'
                                      : 'hover:bg-neutral-200 dark:hover:bg-neutral-800 text-neutral-500 hover:text-red-500'
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          );
                        })}

                        {/* '+' Button: Creates new terminal when only 1 exists, or toggles Open Terminals dropdown (with + New Terminal inside) when > 1 */}
                        <button
                          type="button"
                          aria-expanded={hasMultipleTerminals ? showTerminalsDropdown : undefined}
                          title={
                            hasMultipleTerminals
                              ? 'Open Terminals Switcher & + New Terminal'
                              : 'Create New Terminal Session Tab (Alt+T)'
                          }
                          onClick={() => {
                            if (hasMultipleTerminals) {
                              setShowTerminalsDropdown((prev) => {
                                const next = !prev;
                                if (next) {
                                  setShowPrimaryInstanceDropdown(false);
                                  setShowSecondaryInstanceDropdown(false);
                                  setShowSubTabDropdown(false);
                                  setShowSecondarySubTabDropdown(false);
                                  setShowTerminalOverflowMenu(false);
                                  setShowSplitLayoutMenu(false);
                                  setShowTerminalToolsMenu(false);
                                }
                                return next;
                              });
                            } else {
                              handleCreateNewTerminalInstance();
                            }
                          }}
                          className={`px-2 py-0.5 rounded text-[11px] font-mono border flex items-center gap-1 shrink-0 cursor-pointer ${
                            showTerminalsDropdown && hasMultipleTerminals
                              ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                              : 'border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500'
                          }`}
                        >
                          <Plus className="w-3 h-3" />
                          {hasMultipleTerminals && <ChevronDown className="w-2.5 h-2.5" />}
                        </button>
                      </div>

                      {/* Right Controls: Primary Run & PRs + Compact Workspace Overflow (Telemetry, Sessions, Issue) */}
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          title="Run repository build & test suite (npm run build && npm test)"
                          onClick={() =>
                            handleRunCodespaceCommand(
                              'npm run build && npm test',
                              activeTerminalInstance.id
                            )
                          }
                          disabled={isRunningTerminal}
                          className="px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500 disabled:opacity-40 cursor-pointer whitespace-nowrap"
                        >
                          Run
                        </button>
                        <button
                          type="button"
                          title="Inspect git working tree & open GitHub Pull Requests"
                          onClick={() =>
                            handleRunCodespaceCommand(
                              'git status && gh pr list',
                              activeTerminalInstance.id
                            )
                          }
                          disabled={isRunningTerminal}
                          className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white cursor-pointer whitespace-nowrap"
                        >
                          PRs
                        </button>
                        <button
                          type="button"
                          aria-expanded={showTerminalOverflowMenu}
                          aria-label="Workspace telemetry, sessions, and issue actions"
                          title="Codespace Telemetry, Sessions & New Issue"
                          onClick={() => {
                            setShowTerminalOverflowMenu((prev) => {
                              const next = !prev;
                              if (next) {
                                setShowTerminalsDropdown(false);
                                setShowPrimaryInstanceDropdown(false);
                                setShowSecondaryInstanceDropdown(false);
                                setShowSubTabDropdown(false);
                                setShowSecondarySubTabDropdown(false);
                                setShowSplitLayoutMenu(false);
                                setShowTerminalToolsMenu(false);
                              }
                              return next;
                            });
                          }}
                          className={`px-1.5 py-0.5 rounded border flex items-center gap-1 cursor-pointer transition-colors ${
                            showTerminalOverflowMenu || showSessionSummaryDrawer
                              ? 'bg-blue-600 text-white border-blue-600'
                              : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                              isCodespaceProcessRunning ? 'bg-emerald-500' : 'bg-neutral-400'
                            }`}
                          />
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Inline Push-Down Workspace, Telemetry, Sessions & Issue Strip */}
                    {showTerminalOverflowMenu && (
                      <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-black dark:text-white">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-bold text-black dark:text-white select-none">
                            Codespace &amp; CLI
                          </span>
                          <button
                            type="button"
                            onClick={() => setCodespaceProcessActive((prev) => !prev)}
                            title="Codespace Container Telemetry (click to toggle polling)"
                            className={`px-1.5 py-0.5 rounded border text-[10px] font-mono inline-flex items-center gap-1 cursor-pointer transition-colors ${
                              isCodespaceProcessRunning
                                ? 'border-emerald-500/40 bg-emerald-500/10 text-black dark:text-white'
                                : 'border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-neutral-500'
                            }`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                isCodespaceProcessRunning
                                  ? 'bg-emerald-500 animate-pulse'
                                  : 'bg-neutral-400'
                              }`}
                            />
                            <span className="tabular-nums">
                              CPU {codespaceResourceMetrics.cpuPercent}% · MEM{' '}
                              {codespaceResourceMetrics.memoryMb}MB
                            </span>
                          </button>
                          <span className="px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-[10px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                            ▲{networkMetrics.upKb} ▼{networkMetrics.downKb} KB/s
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setShowSessionSummaryDrawer((prev) => !prev);
                              setShowTerminalOverflowMenu(false);
                            }}
                            className={`px-2 py-0.5 rounded border flex items-center gap-1 cursor-pointer transition-colors ${
                              showSessionSummaryDrawer
                                ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500'
                            }`}
                          >
                            <Layers className="w-3 h-3" />
                            <span>Sessions</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowTerminalOverflowMenu(false);
                              handleOpenBugModalFromTerminal();
                            }}
                            className="px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500 flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                            <span>Issue</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Inline Push-Down Open Terminals Selector Panel (Prevents clipping & overlap across narrow drawers) */}
                    {showTerminalsDropdown && hasMultipleTerminals && (
                      <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5 text-xs font-mono text-black dark:text-white">
                        <div className="flex items-center justify-between gap-2 pb-1 border-b border-neutral-200 dark:border-neutral-800">
                          <span className="text-[11px] font-semibold text-black dark:text-white">
                            Open Terminals ({terminalInstances.length})
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                handleCreateNewTerminalInstance();
                                setShowTerminalsDropdown(false);
                              }}
                              className="px-2 py-0.5 rounded border border-blue-500/40 bg-blue-500/10 text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:bg-blue-500/20 flex items-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>New Terminal</span>
                            </button>
                            <button
                              type="button"
                              aria-label="Close open terminals list"
                              onClick={() => setShowTerminalsDropdown(false)}
                              className="p-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-neutral-600 dark:text-neutral-300 hover:text-black dark:hover:text-white cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <div className="space-y-1 max-h-44 overflow-y-auto">
                          {terminalInstances.map((inst, dropIdx) => {
                            const isCurrent = inst.id === activeTerminalInstance.id;
                            const instBuildSummary = deriveBuildSubTabSummary(inst.subTabs.build);
                            return (
                              <div
                                key={inst.id}
                                className={`px-2 py-1.5 rounded border text-[11px] font-mono flex items-center justify-between gap-2 transition-colors ${
                                  isCurrent
                                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                    : 'bg-white dark:bg-black text-black dark:text-white border-neutral-200 dark:border-neutral-800 hover:border-blue-500'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleFocusTerminalInstance(inst.id, true);
                                    setShowTerminalsDropdown(false);
                                  }}
                                  className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                                >
                                  <span
                                    className={`text-[10px] px-1 rounded font-bold shrink-0 ${
                                      isCurrent
                                        ? 'bg-blue-800 text-white'
                                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300'
                                    }`}
                                  >
                                    #{dropIdx + 1}
                                  </span>
                                  <span
                                    className={`w-2 h-2 rounded-full shrink-0 ${
                                      instBuildSummary.status === 'Failing'
                                        ? 'bg-red-500'
                                        : instBuildSummary.status === 'Running'
                                        ? 'bg-amber-400 animate-pulse'
                                        : isCurrent
                                        ? 'bg-white'
                                        : 'bg-emerald-500'
                                    }`}
                                  />
                                  <span className="truncate font-semibold">{inst.name}</span>
                                  <span
                                    className={`text-[10px] shrink-0 ${
                                      isCurrent
                                        ? 'text-white/85'
                                        : 'text-neutral-500 dark:text-neutral-400'
                                    }`}
                                  >
                                    ({inst.subTabs[inst.activeSubTab].label})
                                  </span>
                                </button>
                                {inst.isDeletable && (
                                  <button
                                    type="button"
                                    title={`Delete ${inst.name}`}
                                    onClick={(e) => handleDeleteTerminalInstance(inst.id, e)}
                                    className={`p-1 rounded shrink-0 cursor-pointer transition-colors ${
                                      isCurrent
                                        ? 'text-white/85 hover:bg-blue-700 hover:text-white'
                                        : 'text-neutral-500 hover:text-red-500 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                                    }`}
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Context Menu Popover for Quickly Renaming a Terminal Session Instance (max 8 chars, no space or .) */}
                    {terminalTabContextMenu && (
                      <form
                        onSubmit={handleCommitTerminalRename}
                        className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black shadow-lg space-y-1.5 text-xs font-mono"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="text-[11px] text-black/70 dark:text-white/70 shrink-0">
                            Rename:
                          </span>
                          <input
                            ref={renameTerminalInputRef}
                            type="text"
                            maxLength={8}
                            value={terminalTabContextMenu.draftName}
                            onChange={(e) => {
                              const rawVal = e.target.value;
                              if (rawVal.includes(' ') || rawVal.includes('.')) {
                                setTerminalRenameError('Spaces and "." are not allowed.');
                              } else if (rawVal.length > 8) {
                                setTerminalRenameError('Max 8 characters allowed.');
                              } else {
                                setTerminalRenameError('');
                              }
                              const sanitized = rawVal.replace(/[ .]/g, '').slice(0, 8);
                              setTerminalTabContextMenu((prev) =>
                                prev ? { ...prev, draftName: sanitized } : null
                              );
                            }}
                            onKeyDown={(e) => {
                              if (e.key === 'Escape') {
                                setTerminalTabContextMenu(null);
                                setTerminalRenameError('');
                              }
                            }}
                            placeholder="Max 8 chars (no space or .)"
                            className="flex-1 px-2 py-0.5 text-xs font-mono rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                          />
                          <button
                            type="submit"
                            className="px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTerminalTabContextMenu(null);
                              setTerminalRenameError('');
                            }}
                            className="px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 text-black dark:text-white text-[11px] cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                        {terminalRenameError && (
                          <div className="text-[11px] text-red-600 dark:text-red-400 flex items-center justify-between gap-2">
                            <span>{terminalRenameError}</span>
                            <button
                              type="button"
                              onClick={() => setTerminalRenameError('')}
                              aria-label="Dismiss warning"
                              className="p-0.5 shrink-0 text-current cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </form>
                    )}

                    {/* Row 2: Single-Line Positioned Primary & Vertical Split Placeholders (Abbreviated when inactive in V split; Full in H split) */}
                    {(() => {
                      const isPrimaryActive =
                        activeTerminalInstance.id === primaryPaneInstance.id;
                      const isSecondaryActive =
                        activeTerminalInstance.id === secondaryPaneInstance.id;

                      const formatVerticalLabel = (
                        raw: string,
                        isActiveSide: boolean
                      ): string => {
                        if (effectiveSplitDirection !== 'vertical') {
                          return raw;
                        }
                        if (isActiveSide) {
                          return raw.length > 6 ? `${raw.slice(0, 4)}..` : raw;
                        }
                        if (raw.toLowerCase() === 'terminal') return 'Term..';
                        return raw.length > 3 ? `${raw.slice(0, 3)}..` : raw;
                      };

                      const primaryTermDisplay = formatVerticalLabel(
                        primaryPaneInstance.name,
                        isPrimaryActive
                      );
                      const primarySubDisplay = formatVerticalLabel(
                        primaryPaneSession.label,
                        isPrimaryActive
                      );
                      const secondaryTermDisplay = formatVerticalLabel(
                        secondaryPaneInstance.name,
                        isSecondaryActive
                      );
                      const secondarySubDisplay = formatVerticalLabel(
                        secondaryPaneSession.label,
                        isSecondaryActive
                      );

                      return (
                        <div className="space-y-1.5 text-xs font-mono text-black dark:text-white">
                          {/* Row 2: Minimal Single Strip (Build/Logs + Split Layout + Filter + Download + Tools Menu) */}
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex items-center gap-1 min-w-0">
                              {/* Primary Terminal Instance Holder Trigger (when in Split View, allows picking any existing terminal e.g. t3) */}
                              {effectiveSplitDirection !== 'none' && (
                                <button
                                  type="button"
                                  aria-expanded={showPrimaryInstanceDropdown}
                                  onClick={() => {
                                    handleFocusTerminalInstance(primaryPaneInstance.id, false);
                                    setShowPrimaryInstanceDropdown((prev) => !prev);
                                    setShowSubTabDropdown(false);
                                    setShowSecondaryInstanceDropdown(false);
                                    setShowSecondarySubTabDropdown(false);
                                    setShowTerminalsDropdown(false);
                                    setShowSplitLayoutMenu(false);
                                    setShowTerminalToolsMenu(false);
                                    setShowTerminalOverflowMenu(false);
                                  }}
                                  className={`px-1.5 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 border font-semibold shrink-0 cursor-pointer ${
                                    showPrimaryInstanceDropdown
                                      ? 'bg-blue-600 text-white border-blue-600'
                                      : 'bg-neutral-900 text-white dark:bg-white dark:text-black border-neutral-900 dark:border-white'
                                  }`}
                                >
                                  <span>{primaryTermDisplay}</span>
                                  <ChevronDown className="w-3 h-3 shrink-0" />
                                </button>
                              )}

                              {/* Primary Build / Logs Trigger */}
                              <button
                                type="button"
                                aria-expanded={showSubTabDropdown}
                                onClick={() => {
                                  handleFocusTerminalInstance(primaryPaneInstance.id, false);
                                  setShowSubTabDropdown((prev) => !prev);
                                  setShowPrimaryInstanceDropdown(false);
                                  setShowSecondaryInstanceDropdown(false);
                                  setShowSecondarySubTabDropdown(false);
                                  setShowTerminalsDropdown(false);
                                  setShowSplitLayoutMenu(false);
                                  setShowTerminalToolsMenu(false);
                                  setShowTerminalOverflowMenu(false);
                                }}
                                className={`px-1.5 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 border font-semibold shrink-0 cursor-pointer ${
                                  showSubTabDropdown
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-neutral-900 text-white dark:bg-white dark:text-black border-neutral-900 dark:border-white'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    primaryPaneSession.isRunning
                                      ? 'bg-amber-400 animate-pulse'
                                      : 'bg-emerald-500'
                                  }`}
                                />
                                <span>{primarySubDisplay}</span>
                                <ChevronDown className="w-3 h-3 shrink-0" />
                              </button>

                              {/* Single Compact Split Layout Selector Button (replaces separate H, V, Grid buttons) */}
                              <button
                                type="button"
                                aria-expanded={showSplitLayoutMenu}
                                title={
                                  hasMultipleTerminals
                                    ? 'Choose Split Layout (Single, Horizontal, Vertical, or Grid)'
                                    : 'Split Layout (open 2+ terminals with + to enable split view)'
                                }
                                onClick={() => {
                                  setShowSplitLayoutMenu((prev) => !prev);
                                  setShowPrimaryInstanceDropdown(false);
                                  setShowSecondaryInstanceDropdown(false);
                                  setShowSubTabDropdown(false);
                                  setShowSecondarySubTabDropdown(false);
                                  setShowTerminalsDropdown(false);
                                  setShowTerminalToolsMenu(false);
                                  setShowTerminalOverflowMenu(false);
                                }}
                                className={`px-1.5 py-0.5 rounded text-[11px] font-mono border flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                                  showSplitLayoutMenu || effectiveSplitDirection !== 'none'
                                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                    : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500'
                                }`}
                              >
                                <Columns2 className="w-3 h-3 shrink-0" />
                                <span className="hidden sm:inline">
                                  {effectiveSplitDirection === 'none'
                                    ? 'Layout'
                                    : effectiveSplitDirection === 'horizontal'
                                    ? 'Split H'
                                    : effectiveSplitDirection === 'vertical'
                                    ? 'Split V'
                                    : 'Grid'}
                                </span>
                                <ChevronDown className="w-2.5 h-2.5 shrink-0" />
                              </button>

                              {/* Vertical Split Secondary Pane Triggers */}
                              {effectiveSplitDirection === 'vertical' && (
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    aria-expanded={showSecondaryInstanceDropdown}
                                    onClick={() => {
                                      handleFocusTerminalInstance(secondaryPaneInstance.id, false);
                                      setShowSecondaryInstanceDropdown((prev) => !prev);
                                      setShowSecondarySubTabDropdown(false);
                                      setShowPrimaryInstanceDropdown(false);
                                      setShowSubTabDropdown(false);
                                      setShowTerminalsDropdown(false);
                                      setShowSplitLayoutMenu(false);
                                      setShowTerminalToolsMenu(false);
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 border font-semibold shrink-0 cursor-pointer ${
                                      showSecondaryInstanceDropdown
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-neutral-900 text-white dark:bg-white dark:text-black border-neutral-900 dark:border-white'
                                    }`}
                                  >
                                    <span>{secondaryTermDisplay}</span>
                                    <ChevronDown className="w-3 h-3 shrink-0" />
                                  </button>

                                  <button
                                    type="button"
                                    aria-expanded={showSecondarySubTabDropdown}
                                    onClick={() => {
                                      handleFocusTerminalInstance(secondaryPaneInstance.id, false);
                                      setShowSecondarySubTabDropdown((prev) => !prev);
                                      setShowSecondaryInstanceDropdown(false);
                                      setShowPrimaryInstanceDropdown(false);
                                      setShowSubTabDropdown(false);
                                      setShowTerminalsDropdown(false);
                                      setShowSplitLayoutMenu(false);
                                      setShowTerminalToolsMenu(false);
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 border font-semibold shrink-0 cursor-pointer ${
                                      showSecondarySubTabDropdown
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : 'bg-neutral-900 text-white dark:bg-white dark:text-black border-neutral-900 dark:border-white'
                                    }`}
                                  >
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                        secondaryPaneSession.isRunning
                                          ? 'bg-amber-400 animate-pulse'
                                          : 'bg-emerald-500'
                                      }`}
                                    />
                                    <span>{secondarySubDisplay}</span>
                                    <ChevronDown className="w-3 h-3 shrink-0" />
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Right Side of Row 2: Compact Filter + Clear (dustbin + clr) + Download + Tools Toggle */}
                            <div className="flex flex-wrap items-center justify-end gap-1 min-w-0">
                              <div className="relative w-[124px] sm:w-[136px] shrink-0">
                                <Search className="w-3 h-3 text-neutral-400 absolute left-1.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                <input
                                  type="text"
                                  value={terminalLogFilter}
                                  onChange={(e) => setTerminalLogFilter(e.target.value)}
                                  placeholder="Filter logs..."
                                  aria-label="Filter terminal logs by keyword"
                                  className="w-full pl-5 pr-4 py-0.5 text-[11px] font-mono rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                                />
                                {terminalLogFilter && (
                                  <button
                                    type="button"
                                    onClick={() => setTerminalLogFilter('')}
                                    className="absolute right-1 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-black dark:hover:text-white cursor-pointer"
                                  >
                                    <X className="w-2.5 h-2.5" />
                                  </button>
                                )}
                              </div>

                              <button
                                type="button"
                                title={`Clear all Build and Logs output on ${activeTerminalInstance.name}`}
                                onClick={() => handleClearActiveTerminal(activeTerminalInstance.id)}
                                className="px-1.5 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-red-500/60 hover:text-red-500 flex items-center gap-1 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
                              >
                                <Trash2 className="w-3 h-3 shrink-0" />
                                <span>clr</span>
                              </button>

                              <button
                                type="button"
                                title={`Download current ${activeTerminalSession.label} session log output on ${activeTerminalInstance.name} as a raw text file (.txt)`}
                                onClick={() =>
                                  handleDownloadTerminalSessionLogs(activeTerminalInstance.id)
                                }
                                className="px-1.5 sm:px-2 py-0.5 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-neutral-400 dark:hover:border-neutral-500 flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Download className="w-3 h-3" />
                                <span className="hidden sm:inline">Download</span>
                              </button>

                              <button
                                type="button"
                                aria-expanded={showTerminalToolsMenu}
                                title="Terminal Tools (History & Bookmarks, Macros & Themes)"
                                onClick={() => {
                                  setShowTerminalToolsMenu((prev) => !prev);
                                  setShowSplitLayoutMenu(false);
                                  setShowPrimaryInstanceDropdown(false);
                                  setShowSecondaryInstanceDropdown(false);
                                  setShowSubTabDropdown(false);
                                  setShowSecondarySubTabDropdown(false);
                                  setShowTerminalsDropdown(false);
                                  setShowTerminalOverflowMenu(false);
                                }}
                                className={`px-1.5 py-0.5 rounded border flex items-center gap-1 shrink-0 cursor-pointer transition-colors ${
                                  showTerminalToolsMenu ||
                                  showTerminalHistoryPanel ||
                                  showTerminalSettings
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white hover:border-blue-500'
                                }`}
                              >
                                <SlidersHorizontal className="w-3 h-3" />
                                {bookmarkedTerminalCommands.length > 0 && (
                                  <span className="text-[10px] tabular-nums">
                                    {bookmarkedTerminalCommands.length}
                                  </span>
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Inline Push-Down Split Layout Picker (Single, H, V, Grid) */}
                          {showSplitLayoutMenu && (
                            <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  Terminal Split Layout
                                  {!hasMultipleTerminals && ' (open 2+ terminals with + to split)'}
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close split layout selector"
                                  onClick={() => setShowSplitLayoutMenu(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setTerminalSplitDirection('none');
                                    setShowSplitLayoutMenu(false);
                                  }}
                                  className={`px-2.5 py-1 rounded border text-[11px] font-mono cursor-pointer transition-colors ${
                                    effectiveSplitDirection === 'none'
                                      ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                      : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                  }`}
                                >
                                  Single
                                </button>
                                {(
                                  [
                                    { mode: 'horizontal', label: 'Horizontal (H)' },
                                    { mode: 'vertical', label: 'Vertical (V)' },
                                    { mode: 'grid', label: 'Grid' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.mode}
                                    type="button"
                                    disabled={!hasMultipleTerminals}
                                    onClick={() => {
                                      handleToggleSplitTerminal(opt.mode);
                                      setShowSplitLayoutMenu(false);
                                    }}
                                    className={`px-2.5 py-1 rounded border text-[11px] font-mono transition-colors ${
                                      !hasMultipleTerminals
                                        ? 'opacity-40 cursor-not-allowed bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-800'
                                        : effectiveSplitDirection === opt.mode
                                        ? 'bg-blue-600 text-white border-blue-600 font-semibold cursor-pointer'
                                        : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500 cursor-pointer'
                                    }`}
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Inline Push-Down Tools Drawer (History & Bookmarks, Macros & Themes) */}
                          {showTerminalToolsMenu && (
                            <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                              <button
                                type="button"
                                onClick={() => {
                                  setShowTerminalHistoryPanel((prev) => {
                                    const next = !prev;
                                    if (next) setShowTerminalSettings(false);
                                    return next;
                                  });
                                  setShowTerminalToolsMenu(false);
                                }}
                                className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer transition-colors ${
                                  showTerminalHistoryPanel
                                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                    : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                }`}
                              >
                                <Bookmark
                                  className={`w-3 h-3 ${
                                    bookmarkedTerminalCommands.length > 0 && !showTerminalHistoryPanel
                                      ? 'text-amber-500 fill-amber-500'
                                      : ''
                                  }`}
                                />
                                <span>History &amp; Bookmarks</span>
                                <span className="tabular-nums opacity-75">
                                  ({bookmarkedTerminalCommands.length})
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setShowTerminalSettings((prev) => {
                                    const next = !prev;
                                    if (next) setShowTerminalHistoryPanel(false);
                                    return next;
                                  });
                                  setShowTerminalToolsMenu(false);
                                }}
                                className={`px-2 py-1 rounded border flex items-center gap-1 cursor-pointer transition-colors ${
                                  showTerminalSettings
                                    ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                    : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                }`}
                              >
                                <SlidersHorizontal className="w-3 h-3" />
                                <span>Macros &amp; Themes</span>
                              </button>
                            </div>
                          )}

                          {/* Inline Push-Down Selectors for Row 2 Controls (Zero clipping or overlap) */}
                          {showPrimaryInstanceDropdown && effectiveSplitDirection !== 'none' && (
                            <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  Primary Pane Terminal
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close primary pane selector"
                                  onClick={() => setShowPrimaryInstanceDropdown(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {terminalInstances.map((inst) => {
                                  const isPrimarySelected = inst.id === primaryPaneInstance.id;
                                  return (
                                    <button
                                      key={inst.id}
                                      type="button"
                                      onClick={() => {
                                        if (inst.id === secondaryPaneInstance.id) {
                                          setSecondarySplitInstanceId(primaryPaneInstance.id);
                                        }
                                        setPrimarySplitInstanceId(inst.id);
                                        setActiveTerminalInstanceId(inst.id);
                                        setShowPrimaryInstanceDropdown(false);
                                        setTimeout(() => terminalInputRef.current?.focus(), 20);
                                      }}
                                      className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isPrimarySelected
                                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                          : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                      }`}
                                    >
                                      <span>{inst.name}</span>
                                      {isPrimarySelected && <Check className="w-3 h-3 shrink-0" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {showSubTabDropdown && (
                            <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  {primaryPaneInstance.name} View Mode
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close view mode selector"
                                  onClick={() => setShowSubTabDropdown(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {(['build', 'logs'] as const).map((subKey) => {
                                  const subTabObj = primaryPaneInstance.subTabs[subKey];
                                  const isSubActive = primaryPaneInstance.activeSubTab === subKey;
                                  return (
                                    <button
                                      key={subKey}
                                      type="button"
                                      onClick={() => {
                                        setTerminalInstances((prev) =>
                                          prev.map((inst) =>
                                            inst.id === primaryPaneInstance.id
                                              ? { ...inst, activeSubTab: subKey }
                                              : inst
                                          )
                                        );
                                        handleFocusTerminalInstance(primaryPaneInstance.id, true);
                                        setShowSubTabDropdown(false);
                                      }}
                                      className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isSubActive
                                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                          : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                      }`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          subTabObj.isRunning
                                            ? 'bg-amber-400 animate-pulse'
                                            : isSubActive
                                            ? 'bg-white'
                                            : 'bg-emerald-500'
                                        }`}
                                      />
                                      <span>{subTabObj.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {effectiveSplitDirection === 'vertical' && showSecondaryInstanceDropdown && (
                            <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  Secondary Pane Terminal
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close secondary pane selector"
                                  onClick={() => setShowSecondaryInstanceDropdown(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {terminalInstances.map((inst) => {
                                  const isSecSelected = inst.id === secondaryPaneInstance.id;
                                  return (
                                    <button
                                      key={inst.id}
                                      type="button"
                                      onClick={() => {
                                        if (inst.id === primaryPaneInstance.id) {
                                          setPrimarySplitInstanceId(secondaryPaneInstance.id);
                                        }
                                        setSecondarySplitInstanceId(inst.id);
                                        setActiveTerminalInstanceId(inst.id);
                                        setShowSecondaryInstanceDropdown(false);
                                        setTimeout(() => terminalInputRef.current?.focus(), 20);
                                      }}
                                      className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isSecSelected
                                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                          : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                      }`}
                                    >
                                      <span>{inst.name}</span>
                                      {isSecSelected && <Check className="w-3 h-3 shrink-0" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {effectiveSplitDirection === 'vertical' && showSecondarySubTabDropdown && (
                            <div className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5">
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  {secondaryPaneInstance.name} View Mode
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close secondary view mode selector"
                                  onClick={() => setShowSecondarySubTabDropdown(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {(['build', 'logs'] as const).map((subKey) => {
                                  const subTabObj = secondaryPaneInstance.subTabs[subKey];
                                  const isSubActive = secondaryPaneInstance.activeSubTab === subKey;
                                  return (
                                    <button
                                      key={subKey}
                                      type="button"
                                      onClick={() => {
                                        setTerminalInstances((prev) =>
                                          prev.map((inst) =>
                                            inst.id === secondaryPaneInstance.id
                                              ? { ...inst, activeSubTab: subKey }
                                              : inst
                                          )
                                        );
                                        handleFocusTerminalInstance(secondaryPaneInstance.id, true);
                                        setShowSecondarySubTabDropdown(false);
                                      }}
                                      className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isSubActive
                                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                          : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                      }`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          subTabObj.isRunning
                                            ? 'bg-amber-400 animate-pulse'
                                            : isSubActive
                                            ? 'bg-white'
                                            : 'bg-emerald-500'
                                        }`}
                                      />
                                      <span>{subTabObj.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Command History & Bookmarks Panel */}
                    {showTerminalHistoryPanel && (() => {
                      const uniqueHistory = Array.from(
                        new Set([...terminalCommandHistory].reverse().map((c) => c.trim()).filter(Boolean))
                      );
                      const filterTerm = terminalHistorySearch.trim().toLowerCase();
                      const filteredHistory = filterTerm
                        ? uniqueHistory.filter((cmd) => cmd.toLowerCase().includes(filterTerm))
                        : uniqueHistory;
                      const filteredBookmarks = filterTerm
                        ? bookmarkedTerminalCommands.filter((cmd) =>
                            cmd.toLowerCase().includes(filterTerm)
                          )
                        : bookmarkedTerminalCommands;
                      const activeList =
                        terminalHistoryPanelTab === 'bookmarks' ? filteredBookmarks : filteredHistory;

                      return (
                        <div className="p-2.5 rounded-lg border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] space-y-2 text-xs font-mono">
                          <div className="flex items-center justify-between gap-2 border-b border-[#d0d7de] dark:border-[#30363d] pb-1.5">
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setTerminalHistoryPanelTab('history')}
                                className={`px-2 py-0.5 rounded text-[11px] flex items-center gap-1 cursor-pointer transition-colors ${
                                  terminalHistoryPanelTab === 'history'
                                    ? 'bg-blue-600 text-white font-semibold'
                                    : 'text-[#1f2328] dark:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <History className="w-3 h-3" />
                                <span>History</span>
                                <span className="tabular-nums opacity-75">
                                  ({uniqueHistory.length})
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setTerminalHistoryPanelTab('bookmarks')}
                                className={`px-2 py-0.5 rounded text-[11px] flex items-center gap-1 cursor-pointer transition-colors ${
                                  terminalHistoryPanelTab === 'bookmarks'
                                    ? 'bg-blue-600 text-white font-semibold'
                                    : 'text-[#1f2328] dark:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/5'
                                }`}
                              >
                                <Bookmark className="w-3 h-3" />
                                <span>Bookmarks</span>
                                <span className="tabular-nums opacity-75">
                                  ({bookmarkedTerminalCommands.length})
                                </span>
                              </button>
                            </div>
                            <button
                              type="button"
                              aria-label="Close command history and bookmarks panel"
                              onClick={() => setShowTerminalHistoryPanel(false)}
                              className="p-0.5 rounded text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          <div className="relative">
                            <Search className="w-3 h-3 text-[#656d76] dark:text-[#8b949e] absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                              type="text"
                              value={terminalHistorySearch}
                              onChange={(e) => setTerminalHistorySearch(e.target.value)}
                              placeholder={
                                terminalHistoryPanelTab === 'bookmarks'
                                  ? 'Filter bookmarked commands...'
                                  : 'Filter command history...'
                              }
                              aria-label="Filter terminal commands"
                              className="w-full pl-6 pr-6 py-1 text-[11px] font-mono rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-blue-500"
                            />
                            {terminalHistorySearch && (
                              <button
                                type="button"
                                aria-label="Clear filter"
                                onClick={() => setTerminalHistorySearch('')}
                                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          <div className="space-y-1 max-h-36 overflow-y-auto">
                            {activeList.length === 0 ? (
                              <div className="py-3 px-2 text-center text-[11px] text-[#656d76] dark:text-[#8b949e]">
                                {terminalHistoryPanelTab === 'bookmarks'
                                  ? filterTerm
                                    ? 'No bookmarked commands match your filter.'
                                    : 'No bookmarked commands yet. Star any command in History for one-click execution.'
                                  : filterTerm
                                  ? 'No commands in history match your filter.'
                                  : 'Run a shell command below to populate history.'}
                              </div>
                            ) : (
                              activeList.map((cmd) => {
                                const isBookmarked = bookmarkedTerminalCommands.includes(cmd);
                                return (
                                  <div
                                    key={cmd}
                                    className="flex items-center justify-between gap-1.5 px-2 py-1 rounded border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] hover:border-blue-500/60 transition-colors"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => handleToggleBookmarkCommand(cmd)}
                                      aria-pressed={isBookmarked}
                                      title={
                                        isBookmarked
                                          ? `Remove "${cmd}" from bookmarks`
                                          : `Bookmark "${cmd}" for quick execution`
                                      }
                                      className={`p-0.5 rounded shrink-0 cursor-pointer transition-colors ${
                                        isBookmarked
                                          ? 'text-amber-500 hover:text-amber-600'
                                          : 'text-[#656d76] dark:text-[#8b949e] hover:text-amber-500'
                                      }`}
                                    >
                                      <Bookmark
                                        className={`w-3.5 h-3.5 ${
                                          isBookmarked ? 'fill-current' : ''
                                        }`}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      title={`Load "${cmd}" into terminal input`}
                                      onClick={() => {
                                        setTerminalInput(cmd);
                                        setTerminalHistoryIndex(-1);
                                        terminalInputRef.current?.focus();
                                      }}
                                      className="flex-1 min-w-0 text-left truncate text-[11px] text-[#1f2328] dark:text-[#e6edf3] hover:text-blue-600 dark:hover:text-blue-400 cursor-pointer"
                                    >
                                      {cmd}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isRunningTerminal}
                                      title={`Run "${cmd}" immediately`}
                                      onClick={() =>
                                        handleRunCodespaceCommand(
                                          cmd,
                                          activeTerminalInstance.id
                                        )
                                      }
                                      className="px-1.5 py-0.5 rounded bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-[10px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors"
                                    >
                                      <Play className="w-2.5 h-2.5 fill-current" />
                                      <span>Run</span>
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* Terminal Settings Panel: User-Definable Macros + ANSI Appearance Color Schemes */}
                    {showTerminalSettings && (
                      <div className="p-2.5 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black space-y-2 text-xs font-mono">
                        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-1.5">
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => setTerminalSettingsTab('macros')}
                              className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                                terminalSettingsTab === 'macros'
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'text-black dark:text-white'
                              }`}
                            >
                              Macros
                            </button>
                            <button
                              type="button"
                              onClick={() => setTerminalSettingsTab('appearance')}
                              className={`px-2 py-0.5 rounded text-[11px] cursor-pointer ${
                                terminalSettingsTab === 'appearance'
                                  ? 'bg-blue-600 text-white font-semibold'
                                  : 'text-black dark:text-white'
                              }`}
                            >
                              Appearance
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowTerminalSettings(false)}
                            className="text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {terminalSettingsTab === 'macros' ? (
                          <div className="space-y-2">
                            <form
                              onSubmit={handleAddTerminalMacro}
                              className="grid grid-cols-1 sm:grid-cols-3 gap-1.5"
                            >
                              <input
                                type="text"
                                value={newMacroShortcut}
                                onFocus={() => setIsRecordingShortcut(true)}
                                onBlur={() => setIsRecordingShortcut(false)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Tab' || e.key === 'Enter') return;
                                  e.preventDefault();
                                  const recorded = formatKeyboardEventShortcut(e);
                                  if (recorded && !['Ctrl', 'Alt', 'Shift'].includes(recorded)) {
                                    setNewMacroShortcut(recorded);
                                  }
                                }}
                                onChange={(e) => setNewMacroShortcut(e.target.value)}
                                placeholder="Key (e.g. Alt+B)"
                                title="Press a shortcut combination or type it (e.g. Alt+B)"
                                className="px-2 py-1 text-[11px] rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white"
                              />
                              <input
                                type="text"
                                value={newMacroCommand}
                                onChange={(e) => setNewMacroCommand(e.target.value)}
                                placeholder="npm run build && npm test"
                                className="px-2 py-1 text-[11px] rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white sm:col-span-2"
                              />
                              <input
                                type="text"
                                value={newMacroLabel}
                                onChange={(e) => setNewMacroLabel(e.target.value)}
                                placeholder="Label (optional)"
                                className="px-2 py-1 text-[11px] rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black text-black dark:text-white sm:col-span-2"
                              />
                              <button
                                type="submit"
                                className="px-2 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                + Bind Macro
                              </button>
                            </form>

                            <div className="space-y-1 max-h-28 overflow-y-auto">
                              {terminalMacros.map((macro) => (
                                <div
                                  key={macro.id}
                                  className="flex items-center justify-between gap-1.5 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800 text-[11px]"
                                >
                                  <div className="min-w-0 truncate">
                                    <span className="px-1.5 py-0.5 rounded bg-neutral-200 dark:bg-neutral-800 text-black dark:text-white font-semibold mr-1.5">
                                      {macro.shortcut}
                                    </span>
                                    <span className="text-black dark:text-white font-semibold mr-1">
                                      {macro.label}:
                                    </span>
                                    <span className="text-neutral-500 truncate">
                                      {macro.command}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRunCodespaceCommand(
                                          macro.command,
                                          activeTerminalInstance.id
                                        )
                                      }
                                      className="px-1.5 py-0.5 rounded bg-blue-600 text-white text-[10px] cursor-pointer"
                                    >
                                      Run
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTerminalMacro(macro.id)}
                                      className="p-0.5 text-neutral-500 hover:text-red-500 cursor-pointer"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {/* Quick-Toggle Button to Switch Terminal Output between Light and Dark Themes Independent of App Theme */}
                            <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black">
                              <div className="flex items-center gap-1.5">
                                {terminalOutputTheme === 'dark' ? (
                                  <Moon className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                                ) : (
                                  <Sun className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                                )}
                                <span className="text-[11px] font-semibold text-black dark:text-white">
                                  Terminal Output Theme:
                                </span>
                                <span className="text-[10px] text-neutral-500">
                                  ({terminalOutputTheme === 'dark' ? 'Dark' : 'Light'} · independent of app)
                                </span>
                              </div>
                              <div className="inline-flex items-center rounded border border-neutral-300 dark:border-neutral-700 p-0.5 bg-white dark:bg-black">
                                <button
                                  type="button"
                                  onClick={() => setTerminalOutputTheme('light')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1 cursor-pointer transition-colors ${
                                    terminalOutputTheme === 'light'
                                      ? 'bg-blue-600 text-white font-semibold'
                                      : 'text-black dark:text-white'
                                  }`}
                                >
                                  <Sun className="w-2.5 h-2.5" />
                                  <span>Light</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setTerminalOutputTheme('dark')}
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1 cursor-pointer transition-colors ${
                                    terminalOutputTheme === 'dark'
                                      ? 'bg-blue-600 text-white font-semibold'
                                      : 'text-black dark:text-white'
                                  }`}
                                >
                                  <Moon className="w-2.5 h-2.5" />
                                  <span>Dark</span>
                                </button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 gap-1.5">
                              {ANSI_COLOR_SCHEMES.map((scheme) => {
                                const isSelected = ansiColorScheme === scheme.id;
                                return (
                                  <button
                                    key={scheme.id}
                                    type="button"
                                    onClick={() => setAnsiColorScheme(scheme.id)}
                                    className={`p-2 rounded border text-left cursor-pointer transition-colors ${
                                      terminalOutputTheme === 'dark'
                                        ? 'bg-black text-white'
                                        : 'bg-white text-black'
                                    } ${
                                      isSelected
                                        ? 'border-blue-600 ring-1 ring-blue-600/30'
                                        : 'border-neutral-300 dark:border-neutral-800 hover:border-neutral-400'
                                    }`}
                                  >
                                    <div className="flex items-center justify-between">
                                      <span className="font-semibold text-[11px]">
                                        {scheme.label}
                                      </span>
                                      {isSelected && (
                                        <Check className="w-3 h-3 text-blue-600 dark:text-blue-400" />
                                      )}
                                    </div>
                                    <div className="text-[10px] mt-0.5">
                                      {renderAnsiFormattedLog(
                                        '\x1b[32mPASS\x1b[0m \x1b[33mWARN\x1b[0m \x1b[31mFAIL\x1b[0m',
                                        scheme.id,
                                        undefined,
                                        terminalOutputTheme
                                      )}
                                    </div>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Auto-Scrolling ANSI Escape Sequence Formatted & Live-Filtered Terminal Logs with Draggable Split Handles & Independent Themes */}
                    {(() => {
                      function renderPrimaryPaneLog(customStyle?: React.CSSProperties) {
                        const isPrimaryCopied = copiedTerminalLogs && copiedTerminalPaneId === `primary-${primaryPaneInstance.id}`;
                        return (
                        <div className={`relative min-w-0 ${customStyle ? 'h-full' : ''}`}>
                          {(primaryPaneSession.logs.length > 0 || terminalInput.trim().length > 0) && (
                            <button
                              type="button"
                              aria-label="Copy terminal logs"
                              title={isPrimaryCopied ? 'Copied!' : 'Copy all terminal log output'}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyTerminalLogs(primaryPaneInstance.id, `primary-${primaryPaneInstance.id}`);
                              }}
                              className={`absolute right-2.5 top-2 z-20 p-1.5 rounded border transition-colors cursor-pointer ${
                                terminalOutputTheme === 'dark'
                                  ? 'border-neutral-800 bg-black/80 text-neutral-400 hover:text-white hover:border-neutral-600'
                                  : 'border-neutral-200 bg-white/85 text-neutral-500 hover:text-black hover:border-neutral-400'
                              }`}
                            >
                              {isPrimaryCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <div
                            ref={terminalLogContainerRef}
                            onClick={() => handleFocusTerminalInstance(primaryPaneInstance.id, true)}
                            onScroll={handleTerminalLogScroll}
                            style={customStyle}
                            className={`min-w-0 overflow-y-auto rounded-lg border p-2.5 pr-10 font-mono text-[11px] space-y-1 cursor-text transition-colors ${
                              customStyle ? '' : 'h-32'
                            } ${
                              terminalOutputTheme === 'dark'
                                ? 'bg-black text-white'
                                : 'bg-white text-black'
                            } ${
                              effectiveSplitDirection !== 'none' &&
                              activeTerminalInstance.id === primaryPaneInstance.id
                                ? 'border-blue-500 ring-1 ring-blue-500/30'
                                : 'border-neutral-300 dark:border-neutral-800'
                            }`}
                          >
                          {(() => {
                            const rawFilter = terminalLogFilter.trim();
                            const filterKeyword = rawFilter.toLowerCase();
                            const allEntries = primaryPaneSession.logs
                              .flatMap((block) => (typeof block === 'string' ? block : String(block || '')).split('\n'))
                              .map((text, idx) => ({ text, lineNumber: idx + 1 }));
                            const filteredEntries = filterKeyword
                              ? allEntries.filter((entry) =>
                                  entry.text
                                    .replace(/\x1b\[[0-9;]*m/g, '')
                                    .toLowerCase()
                                    .includes(filterKeyword)
                                )
                              : allEntries;

                            return (
                              <>
                                {rawFilter && (
                                  <div className="px-2 py-1 mb-1 rounded border border-blue-500/40 bg-blue-500/10 flex items-center justify-between text-[10px]">
                                    <span>
                                      Searching: <strong>&quot;{rawFilter}&quot;</strong> ({filteredEntries.length} match{filteredEntries.length === 1 ? '' : 'es'})
                                    </span>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setTerminalLogFilter('');
                                      }}
                                      className="underline cursor-pointer"
                                    >
                                      Clear
                                    </button>
                                  </div>
                                )}
                                {rawFilter && filteredEntries.length === 0 ? (
                                  <div className="text-neutral-500 py-1">
                                    No lines matching &quot;{rawFilter}&quot; in {primaryPaneSession.label}.
                                  </div>
                                ) : (
                                  (() => {
                                    const primaryIsHtmlDoc = isLikelyHtmlPayloadBlock(
                                      primaryPaneSession.logs.join('\n')
                                    );
                                    return filteredEntries.map((entry) => {
                                      // eslint-disable-next-line no-control-regex
                                      const plainLine = entry.text.replace(/\x1b\[[0-9;]*m/g, '');
                                      const isErrorEntry = isGenuineTerminalErrorLine(
                                        plainLine,
                                        primaryIsHtmlDoc
                                      );
                                    const isSelectedLine =
                                      selectedTerminalLogLine?.instanceId ===
                                        primaryPaneInstance.id &&
                                      selectedTerminalLogLine?.subTab ===
                                        primaryPaneInstance.activeSubTab &&
                                      selectedTerminalLogLine?.lineNumber === entry.lineNumber;

                                    return (
                                      <div
                                        key={entry.lineNumber}
                                        data-line-number={entry.lineNumber}
                                        className={`flex items-start gap-2 px-1.5 py-0.5 rounded leading-relaxed transition-colors ${
                                          isSelectedLine
                                            ? 'bg-blue-500/20 ring-1 ring-blue-500/50'
                                            : isErrorEntry
                                            ? 'bg-red-500/10'
                                            : 'hover:bg-neutral-500/10'
                                        }`}
                                      >
                                        <button
                                          type="button"
                                          title={`Line ${entry.lineNumber} — click to highlight and copy line reference for incident triage`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedTerminalLogLine((prev) =>
                                              prev?.instanceId === primaryPaneInstance.id &&
                                              prev?.subTab === primaryPaneInstance.activeSubTab &&
                                              prev?.lineNumber === entry.lineNumber
                                                ? null
                                                : {
                                                    instanceId: primaryPaneInstance.id,
                                                    subTab: primaryPaneInstance.activeSubTab,
                                                    lineNumber: entry.lineNumber,
                                                  }
                                            );
                                            void copyTextToClipboard(
                                              `[${primaryPaneInstance.name}:${primaryPaneInstance.activeSubTab}#L${entry.lineNumber}] ${plainLine}`
                                            );
                                          }}
                                          className={`w-8 pr-1.5 text-right select-none tabular-nums shrink-0 border-r cursor-pointer font-mono text-[10px] leading-relaxed ${
                                            isSelectedLine
                                              ? 'text-blue-400 border-blue-500 font-bold'
                                              : isErrorEntry
                                              ? 'text-red-400 border-red-500/40 font-semibold'
                                              : terminalOutputTheme === 'dark'
                                              ? 'text-neutral-500 border-neutral-800 hover:text-neutral-300'
                                              : 'text-neutral-400 border-neutral-200 hover:text-neutral-700'
                                          }`}
                                        >
                                          {entry.lineNumber}
                                        </button>
                                        <div className="min-w-0 flex-1 break-all">
                                          {renderAnsiFormattedLog(
                                            entry.text,
                                            ansiColorScheme,
                                            rawFilter,
                                            terminalOutputTheme
                                          )}
                                        </div>
                                      </div>
                                    );
                                  });
                                  })()
                                )}
                              </>
                            );
                          })()}
                          </div>
                        </div>
                        );
                      }

                      function renderSecondaryPaneLog(customStyle?: React.CSSProperties) {
                        const isSecondaryCopied = copiedTerminalLogs && copiedTerminalPaneId === `secondary-${secondaryPaneInstance.id}`;
                        const secondaryHasContent =
                          secondaryPaneSession.logs.length > 0 ||
                          secondaryPaneSession.input.trim().length > 0;
                        return (
                        <div className={`relative min-w-0 ${customStyle ? 'h-full' : ''}`}>
                          {secondaryHasContent && (
                            <button
                              type="button"
                              aria-label="Copy terminal logs"
                              title={isSecondaryCopied ? 'Copied!' : 'Copy all terminal log output'}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleCopyTerminalLogs(secondaryPaneInstance.id, `secondary-${secondaryPaneInstance.id}`);
                              }}
                              className={`absolute right-2.5 top-2 z-20 p-1.5 rounded border transition-colors cursor-pointer ${
                                terminalOutputTheme === 'dark'
                                  ? 'border-neutral-800 bg-black/80 text-neutral-400 hover:text-white hover:border-neutral-600'
                                  : 'border-neutral-200 bg-white/85 text-neutral-500 hover:text-black hover:border-neutral-400'
                              }`}
                            >
                              {isSecondaryCopied ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}
                          <div
                            ref={secondaryTerminalLogContainerRef}
                            onClick={() => handleFocusTerminalInstance(secondaryPaneInstance.id, true)}
                            style={customStyle}
                            className={`min-w-0 overflow-y-auto rounded-lg border p-2.5 pr-10 font-mono text-[11px] space-y-1 cursor-text transition-colors ${
                              customStyle ? '' : 'h-32'
                            } ${
                              terminalOutputTheme === 'dark'
                                ? 'bg-black text-white'
                                : 'bg-white text-black'
                            } ${
                              activeTerminalInstance.id === secondaryPaneInstance.id
                                ? 'border-blue-500 ring-1 ring-blue-500/30'
                                : 'border-neutral-300 dark:border-neutral-800'
                            }`}
                          >
                          {(() => {
                            const rawFilter = terminalLogFilter.trim();
                            const filterKeyword = rawFilter.toLowerCase();
                            const allEntries = secondaryPaneSession.logs
                              .flatMap((block) => (typeof block === 'string' ? block : String(block || '')).split('\n'))
                              .map((text, idx) => ({ text, lineNumber: idx + 1 }));
                            const filteredEntries = filterKeyword
                              ? allEntries.filter((entry) =>
                                  entry.text
                                    .replace(/\x1b\[[0-9;]*m/g, '')
                                    .toLowerCase()
                                    .includes(filterKeyword)
                                )
                              : allEntries;
                            const secondaryIsHtmlDoc = isLikelyHtmlPayloadBlock(
                              secondaryPaneSession.logs.join('\n')
                            );

                            return (
                              <>
                                {rawFilter && (
                                  <div className="px-2 py-0.5 mb-1 rounded border border-blue-500/40 bg-blue-500/10 text-[10px]">
                                    Searching: <strong>&quot;{rawFilter}&quot;</strong> ({filteredEntries.length})
                                  </div>
                                )}
                                {filteredEntries.map((entry) => {
                                  // eslint-disable-next-line no-control-regex
                                  const plainLine = entry.text.replace(/\x1b\[[0-9;]*m/g, '');
                                  const isErrorEntry = isGenuineTerminalErrorLine(
                                    plainLine,
                                    secondaryIsHtmlDoc
                                  );
                                  const isSelectedLine =
                                    selectedTerminalLogLine?.instanceId ===
                                      secondaryPaneInstance.id &&
                                    selectedTerminalLogLine?.subTab ===
                                      secondaryPaneInstance.activeSubTab &&
                                    selectedTerminalLogLine?.lineNumber === entry.lineNumber;

                                  return (
                                    <div
                                      key={entry.lineNumber}
                                      data-line-number={entry.lineNumber}
                                      className={`flex items-start gap-2 px-1.5 py-0.5 rounded leading-relaxed transition-colors ${
                                        isSelectedLine
                                          ? 'bg-blue-500/20 ring-1 ring-blue-500/50'
                                          : isErrorEntry
                                          ? 'bg-red-500/10'
                                          : 'hover:bg-neutral-500/10'
                                      }`}
                                    >
                                      <button
                                        type="button"
                                        title={`Line ${entry.lineNumber} — click to highlight and copy line reference for incident triage`}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSelectedTerminalLogLine((prev) =>
                                            prev?.instanceId === secondaryPaneInstance.id &&
                                            prev?.subTab === secondaryPaneInstance.activeSubTab &&
                                            prev?.lineNumber === entry.lineNumber
                                              ? null
                                              : {
                                                  instanceId: secondaryPaneInstance.id,
                                                  subTab: secondaryPaneInstance.activeSubTab,
                                                  lineNumber: entry.lineNumber,
                                                }
                                          );
                                          void copyTextToClipboard(
                                            `[${secondaryPaneInstance.name}:${secondaryPaneInstance.activeSubTab}#L${entry.lineNumber}] ${plainLine}`
                                          );
                                        }}
                                        className={`w-8 pr-1.5 text-right select-none tabular-nums shrink-0 border-r cursor-pointer font-mono text-[10px] leading-relaxed ${
                                          isSelectedLine
                                            ? 'text-blue-400 border-blue-500 font-bold'
                                            : isErrorEntry
                                            ? 'text-red-400 border-red-500/40 font-semibold'
                                            : terminalOutputTheme === 'dark'
                                            ? 'text-neutral-500 border-neutral-800 hover:text-neutral-300'
                                            : 'text-neutral-400 border-neutral-200 hover:text-neutral-700'
                                        }`}
                                      >
                                        {entry.lineNumber}
                                      </button>
                                      <div className="min-w-0 flex-1 break-all">
                                        {renderAnsiFormattedLog(
                                          entry.text,
                                          ansiColorScheme,
                                          rawFilter,
                                          terminalOutputTheme
                                        )}
                                      </div>
                                    </div>
                                  );
                                })}
                              </>
                            );
                          })()}
                          </div>
                        </div>
                        );
                      }

                      function renderHorizontalSecondaryHeader() {
                        return (
                        <div className="space-y-1.5 pb-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {/* Trigger 1: Split Terminal Instance Holder */}
                              <button
                                type="button"
                                aria-expanded={showSecondaryInstanceDropdown}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleFocusTerminalInstance(secondaryPaneInstance.id, false);
                                  setShowSecondaryInstanceDropdown((prev) => !prev);
                                  setShowSecondarySubTabDropdown(false);
                                  setShowPrimaryInstanceDropdown(false);
                                  setShowSubTabDropdown(false);
                                  setShowTerminalsDropdown(false);
                                }}
                                className={`px-2.5 py-0.5 rounded text-[11px] font-mono flex items-center gap-1.5 border font-semibold cursor-pointer ${
                                  showSecondaryInstanceDropdown
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-neutral-900 text-white dark:bg-white dark:text-black border-neutral-900 dark:border-white'
                                }`}
                              >
                                <span>{secondaryPaneInstance.name}</span>
                                <ChevronDown className="w-3 h-3 shrink-0" />
                              </button>

                              {/* Trigger 2: Split Build / Logs Holder */}
                              <button
                                type="button"
                                aria-expanded={showSecondarySubTabDropdown}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleFocusTerminalInstance(secondaryPaneInstance.id, false);
                                  setShowSecondarySubTabDropdown((prev) => !prev);
                                  setShowSecondaryInstanceDropdown(false);
                                  setShowPrimaryInstanceDropdown(false);
                                  setShowSubTabDropdown(false);
                                  setShowTerminalsDropdown(false);
                                }}
                                className={`px-2.5 py-0.5 rounded text-[11px] font-mono flex items-center gap-1.5 border font-semibold cursor-pointer ${
                                  showSecondarySubTabDropdown
                                    ? 'bg-blue-600 text-white border-blue-600'
                                    : 'bg-neutral-900 text-white dark:bg-white dark:text-black border-neutral-900 dark:border-white'
                                }`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                    secondaryPaneSession.isRunning
                                      ? 'bg-amber-400 animate-pulse'
                                      : 'bg-emerald-500'
                                  }`}
                                />
                                <span>{secondaryPaneSession.label}</span>
                                <ChevronDown className="w-3 h-3 shrink-0" />
                              </button>
                            </div>
                          </div>

                          {/* Inline Push-Down Selectors for Horizontal / Grid Secondary Pane (Zero clipping or overlap) */}
                          {showSecondaryInstanceDropdown && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5 text-xs font-mono"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  Secondary Pane Terminal
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close secondary pane selector"
                                  onClick={() => setShowSecondaryInstanceDropdown(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {terminalInstances.map((inst) => {
                                  const isSecSelected = inst.id === secondaryPaneInstance.id;
                                  return (
                                    <button
                                      key={inst.id}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (inst.id === primaryPaneInstance.id) {
                                          setPrimarySplitInstanceId(secondaryPaneInstance.id);
                                        }
                                        setSecondarySplitInstanceId(inst.id);
                                        setActiveTerminalInstanceId(inst.id);
                                        setShowSecondaryInstanceDropdown(false);
                                        setTimeout(() => terminalInputRef.current?.focus(), 20);
                                      }}
                                      className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isSecSelected
                                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                          : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                      }`}
                                    >
                                      <span>{inst.name}</span>
                                      {isSecSelected && <Check className="w-3 h-3 shrink-0" />}
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          {showSecondarySubTabDropdown && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="p-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-950 space-y-1.5 text-xs font-mono"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-600 dark:text-neutral-300">
                                <span className="font-semibold text-black dark:text-white">
                                  {secondaryPaneInstance.name} View Mode
                                </span>
                                <button
                                  type="button"
                                  aria-label="Close secondary view mode selector"
                                  onClick={() => setShowSecondarySubTabDropdown(false)}
                                  className="p-0.5 rounded hover:bg-neutral-200 dark:hover:bg-neutral-800 cursor-pointer"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                {(['build', 'logs'] as const).map((subKey) => {
                                  const subTabObj = secondaryPaneInstance.subTabs[subKey];
                                  const isSubActive = secondaryPaneInstance.activeSubTab === subKey;
                                  return (
                                    <button
                                      key={subKey}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setTerminalInstances((prev) =>
                                          prev.map((inst) =>
                                            inst.id === secondaryPaneInstance.id
                                              ? { ...inst, activeSubTab: subKey }
                                              : inst
                                          )
                                        );
                                        handleFocusTerminalInstance(secondaryPaneInstance.id, true);
                                        setShowSecondarySubTabDropdown(false);
                                      }}
                                      className={`px-2.5 py-1 rounded border text-[11px] font-mono flex items-center gap-1.5 cursor-pointer transition-colors ${
                                        isSubActive
                                          ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                          : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-500'
                                      }`}
                                    >
                                      <span
                                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                                          subTabObj.isRunning
                                            ? 'bg-amber-400 animate-pulse'
                                            : isSubActive
                                            ? 'bg-white'
                                            : 'bg-emerald-500'
                                        }`}
                                      />
                                      <span>{subTabObj.label}</span>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        </div>
                        );
                      }

                      if (effectiveSplitDirection === 'vertical') {
                        return (
                          <div
                            ref={splitContainerRef}
                            className="relative flex items-stretch min-h-[130px] select-none overflow-x-auto"
                            style={{ userSelect: isDraggingSplitter ? 'none' : 'auto' }}
                          >
                            <div
                              style={{ width: `calc(${verticalSplitRatio}% - 4px)` }}
                              className="min-w-[120px] shrink-0"
                            >
                              {renderPrimaryPaneLog()}
                            </div>

                            {/* Draggable Vertical Splitter Handle */}
                            <div
                              role="separator"
                              aria-orientation="vertical"
                              title="Drag horizontally to resize terminal panes (Double-click to reset 50/50)"
                              onMouseDown={(e) => handleSplitterMouseDown('vertical', e)}
                              onDoubleClick={() => setVerticalSplitRatio(50)}
                              className={`w-2 mx-0.5 shrink-0 flex items-center justify-center cursor-col-resize rounded transition-colors group select-none ${
                                isDraggingSplitter === 'vertical'
                                  ? 'bg-blue-600'
                                  : 'hover:bg-blue-500/40 bg-neutral-200 dark:bg-neutral-800'
                              }`}
                            >
                              <div className="w-0.5 h-6 rounded bg-neutral-400 dark:bg-neutral-600 group-hover:bg-white" />
                            </div>

                            <div
                              style={{ width: `calc(${100 - verticalSplitRatio}% - 4px)` }}
                              className="min-w-[120px] shrink-0"
                            >
                              {renderSecondaryPaneLog()}
                            </div>
                          </div>
                        );
                      }

                      if (effectiveSplitDirection === 'horizontal') {
                        return (
                          <div
                            ref={splitContainerRef}
                            className="relative flex flex-col items-stretch space-y-1 select-none"
                            style={{ userSelect: isDraggingSplitter ? 'none' : 'auto' }}
                          >
                            <div
                              style={{ height: `${horizontalSplitHeight}px` }}
                              className="min-h-[60px] overflow-hidden"
                            >
                              {renderPrimaryPaneLog({ height: '100%' })}
                            </div>

                            {/* Draggable Horizontal Splitter Handle */}
                            <div
                              role="separator"
                              aria-orientation="horizontal"
                              title="Drag vertically to resize terminal panes (Double-click to reset default height)"
                              onMouseDown={(e) => handleSplitterMouseDown('horizontal', e)}
                              onDoubleClick={() => setHorizontalSplitHeight(140)}
                              className={`h-2 my-0.5 shrink-0 flex items-center justify-center cursor-row-resize rounded transition-colors group select-none ${
                                isDraggingSplitter === 'horizontal'
                                  ? 'bg-blue-600'
                                  : 'hover:bg-blue-500/40 bg-neutral-200 dark:bg-neutral-800'
                              }`}
                            >
                              <div className="h-0.5 w-10 rounded bg-neutral-400 dark:bg-neutral-600 group-hover:bg-white" />
                            </div>

                            <div className="min-h-[60px] flex-1">
                              {renderHorizontalSecondaryHeader()}
                              {renderSecondaryPaneLog()}
                            </div>
                          </div>
                        );
                      }

                      if (effectiveSplitDirection === 'grid') {
                        return (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="min-w-0">{renderPrimaryPaneLog()}</div>
                            <div className="min-w-0">
                              {renderHorizontalSecondaryHeader()}
                              {renderSecondaryPaneLog()}
                            </div>
                          </div>
                        );
                      }

                      return <div className="block">{renderPrimaryPaneLog()}</div>;
                    })()}

                    {/* Side Session Summary Drawer: Displays active session engines, cwd, tasks, system resource meters & theme switcher */}
                    {showSessionSummaryDrawer && (
                      <div className="p-3 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black space-y-3 text-xs font-mono text-black dark:text-white">
                        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-2">
                          <div className="flex items-center gap-2">
                            <Layers className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            <span className="font-semibold">
                              Terminal Session Engines &amp; System Monitor
                            </span>
                            <span className="text-[10px] text-neutral-500">
                              ({terminalInstances.length} open session{terminalInstances.length === 1 ? '' : 's'})
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowSessionSummaryDrawer(false)}
                            className="p-1 rounded text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Sessions Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {terminalInstances.map((inst, idx) => {
                            const isCurrent = inst.id === activeTerminalInstance.id;
                            const subBuild = inst.subTabs.build;
                            const buildSummary = deriveBuildSubTabSummary(subBuild);
                            const tasks = inst.tasks || [];

                            return (
                              <div
                                key={inst.id}
                                onClick={() => handleFocusTerminalInstance(inst.id, true)}
                                className={`p-2.5 rounded-lg border cursor-pointer transition-all ${
                                  isCurrent
                                    ? 'border-blue-600 bg-blue-50/20 dark:bg-blue-950/20 ring-1 ring-blue-500/30'
                                    : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 mb-1.5">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <span className="text-[10px] px-1 py-0.2 rounded bg-neutral-200 dark:bg-neutral-800 font-bold shrink-0">
                                      #{idx + 1}
                                    </span>
                                    <span className="font-bold truncate">
                                      {inst.name}
                                    </span>
                                    <span
                                      className={`w-2 h-2 rounded-full shrink-0 ${
                                        buildSummary.status === 'Failing'
                                          ? 'bg-red-500'
                                          : buildSummary.status === 'Running'
                                          ? 'bg-amber-400 animate-pulse'
                                          : 'bg-emerald-500'
                                      }`}
                                    />
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      title="Rename session"
                                      onClick={(e) => handleOpenTerminalTabContextMenu(inst, e)}
                                      className="p-0.5 hover:text-blue-500 cursor-pointer text-neutral-500"
                                    >
                                      <Edit3 className="w-3 h-3" />
                                    </button>
                                    {inst.isDeletable && (
                                      <button
                                        type="button"
                                        title="Close session"
                                        onClick={(e) => handleDeleteTerminalInstance(inst.id, e)}
                                        className="p-0.5 hover:text-red-500 cursor-pointer text-neutral-500"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    )}
                                  </div>
                                </div>

                                <div className="space-y-1 text-[11px] text-neutral-600 dark:text-neutral-400">
                                  <div className="flex items-center justify-between">
                                    <span>Working Dir:</span>
                                    <span className="font-mono text-black dark:text-white truncate max-w-[130px]">
                                      {inst.cwd || 'workspace'}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span>Active SubTab:</span>
                                    <span className="font-semibold text-black dark:text-white">
                                      {inst.subTabs[inst.activeSubTab].label}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span>Build State:</span>
                                    <span
                                      className={`font-semibold ${
                                        buildSummary.status === 'Passing'
                                          ? 'text-emerald-600 dark:text-emerald-400'
                                          : buildSummary.status === 'Failing'
                                          ? 'text-red-600 dark:text-red-400'
                                          : 'text-neutral-500'
                                      }`}
                                    >
                                      {buildSummary.label}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between">
                                    <span>Active Tasks:</span>
                                    <span className="text-black dark:text-white">
                                      {tasks.length > 0 ? `${tasks.length} active` : 'idle'}
                                    </span>
                                  </div>
                                </div>

                                <div className="mt-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-1">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleFocusTerminalInstance(inst.id, true);
                                    }}
                                    className={`px-2 py-0.5 rounded text-[10px] cursor-pointer ${
                                      isCurrent
                                        ? 'bg-blue-600 text-white font-semibold'
                                        : 'bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white hover:bg-neutral-200'
                                    }`}
                                  >
                                    {isCurrent ? 'Focused' : 'Focus'}
                                  </button>
                                  {hasMultipleTerminals && (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        title="Set as Secondary (Split V)"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSecondarySplitInstanceId(inst.id);
                                          setTerminalSplitDirection('vertical');
                                        }}
                                        className="px-1.5 py-0.5 rounded text-[10px] border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                                      >
                                        Split V
                                      </button>
                                      <button
                                        type="button"
                                        title="Set as Secondary (Split H)"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          setSecondarySplitInstanceId(inst.id);
                                          setTerminalSplitDirection('horizontal');
                                        }}
                                        className="px-1.5 py-0.5 rounded text-[10px] border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                                      >
                                        Split H
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Metrics & Theme Quick Switcher Row */}
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                          <div className="p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span className="flex items-center gap-1">
                                <Cpu className="w-3 h-3 text-blue-500" /> System Resource Gauges
                              </span>
                              <span className="text-[10px] text-neutral-500">Live Telemetry</span>
                            </div>
                            <div className="space-y-1.5">
                              <div>
                                <div className="flex justify-between text-[10px] text-neutral-600 dark:text-neutral-400 mb-0.5">
                                  <span>CPU Utilization</span>
                                  <span className="font-mono text-black dark:text-white font-semibold">
                                    {codespaceResourceMetrics.cpuPercent}%
                                  </span>
                                </div>
                                <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                                  <div
                                    className="h-full bg-blue-600 rounded-full transition-all duration-500"
                                    style={{ width: `${Math.min(100, codespaceResourceMetrics.cpuPercent)}%` }}
                                  />
                                </div>
                              </div>
                              <div>
                                <div className="flex justify-between text-[10px] text-neutral-600 dark:text-neutral-400 mb-0.5">
                                  <span>Memory Allocated</span>
                                  <span className="font-mono text-black dark:text-white font-semibold">
                                    {codespaceResourceMetrics.memoryMb} MB / 2048 MB
                                  </span>
                                </div>
                                <div className="w-full h-1.5 rounded-full bg-neutral-200 dark:bg-neutral-800 overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                                    style={{
                                      width: `${Math.min(100, (codespaceResourceMetrics.memoryMb / 2048) * 100)}%`,
                                    }}
                                  />
                                </div>
                              </div>
                              <div className="flex items-center justify-between text-[10px] pt-1 text-neutral-500">
                                <span>Network I/O:</span>
                                <span className="font-mono text-black dark:text-white font-semibold">
                                  ▲ {networkMetrics.upKb} KB/s · ▼ {networkMetrics.downKb} KB/s
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-semibold">
                              <span>Quick ANSI Theme Switcher</span>
                              <span className="text-[10px] text-neutral-500">Active: {ansiColorScheme}</span>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {(['cyber-dark', 'dracula', 'monokai', 'nord', 'vscode-dark'] as const).map(
                                (schemeId) => (
                                  <button
                                    key={schemeId}
                                    type="button"
                                    onClick={() => setAnsiColorScheme(schemeId)}
                                    className={`px-2 py-1 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                                      ansiColorScheme === schemeId
                                        ? 'bg-blue-600 text-white border-blue-600 font-semibold'
                                        : 'bg-white dark:bg-black text-black dark:text-white border-neutral-300 dark:border-neutral-700 hover:border-blue-400'
                                    }`}
                                  >
                                    {schemeId}
                                  </button>
                                )
                              )}
                            </div>
                            <div className="pt-1 text-[10px] text-neutral-500 flex flex-wrap gap-x-2 gap-y-0.5">
                              <span>Alt+T: New Tab</span>
                              <span>Alt+W: Close</span>
                              <span>Alt+1-9: Direct Tab</span>
                              <span>Alt+←/→: Cycle</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Quick One-Click Bookmarked Commands Bar */}
                    {bookmarkedTerminalCommands.length > 0 && (
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                        <button
                          type="button"
                          onClick={() => {
                            setTerminalHistoryPanelTab('bookmarks');
                            setShowTerminalHistoryPanel((prev) => !prev);
                            setShowTerminalSettings(false);
                          }}
                          title="Manage bookmarked commands"
                          className="text-[10px] font-mono text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Bookmark className="w-3 h-3 text-amber-500 fill-amber-500" />
                          <span>Saved</span>
                        </button>
                        {bookmarkedTerminalCommands.map((cmd) => (
                          <div
                            key={cmd}
                            className="inline-flex items-center rounded border border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] shrink-0 overflow-hidden"
                          >
                            <button
                              type="button"
                              disabled={isRunningTerminal}
                              title={`Run "${cmd}" in ${activeTerminalInstance.name}`}
                              onClick={() =>
                                handleRunCodespaceCommand(
                                  cmd,
                                  activeTerminalInstance.id
                                )
                              }
                              className="px-2 py-0.5 text-[11px] font-mono text-[#1f2328] dark:text-[#e6edf3] hover:bg-blue-600 hover:text-white disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <Play className="w-2.5 h-2.5 fill-current opacity-80 shrink-0" />
                              <span className="max-w-[160px] truncate">{cmd}</span>
                            </button>
                            <button
                              type="button"
                              title={`Remove "${cmd}" bookmark`}
                              aria-label={`Remove bookmark ${cmd}`}
                              onClick={() => handleToggleBookmarkCommand(cmd)}
                              className="px-1 py-0.5 text-[#656d76] dark:text-[#8b949e] hover:text-red-500 hover:bg-black/5 dark:hover:bg-white/5 border-l border-[#d0d7de] dark:border-[#30363d] cursor-pointer transition-colors"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Lightweight Command Suggestion Engine from terminalCommandHistory */}
                    {commandSuggestions.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1 px-2 py-1 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black text-[11px] font-mono">
                        <span className="text-[10px] text-neutral-500 mr-1">
                          Suggestions (Tab):
                        </span>
                        {commandSuggestions.map((suggestion) => {
                          const isBookmarked = bookmarkedTerminalCommands.includes(suggestion);
                          return (
                            <div
                              key={suggestion}
                              className="inline-flex items-center rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-black overflow-hidden"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  setTerminalInput(suggestion);
                                  setTerminalHistoryIndex(-1);
                                  terminalInputRef.current?.focus();
                                }}
                                className="px-2 py-0.5 text-black dark:text-white hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
                              >
                                {suggestion}
                              </button>
                              <button
                                type="button"
                                aria-pressed={isBookmarked}
                                title={
                                  isBookmarked
                                    ? `Remove "${suggestion}" from bookmarks`
                                    : `Bookmark "${suggestion}"`
                                }
                                onClick={() => handleToggleBookmarkCommand(suggestion)}
                                className={`px-1 py-0.5 border-l border-neutral-200 dark:border-neutral-800 cursor-pointer transition-colors ${
                                  isBookmarked
                                    ? 'text-amber-500 hover:text-amber-600'
                                    : 'text-neutral-400 hover:text-amber-500'
                                }`}
                              >
                                <Bookmark
                                  className={`w-2.5 h-2.5 ${isBookmarked ? 'fill-current' : ''}`}
                                />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (terminalInput.trim()) {
                          handleRunCodespaceCommand(
                            terminalInput,
                            activeTerminalInstance.id
                          );
                        }
                      }}
                      className="flex items-center gap-1.5 pt-0.5"
                    >
                      <span className="text-xs font-mono text-black dark:text-white shrink-0">
                        {activeTerminalInstance.name}$
                      </span>
                      <div className="relative flex-1 min-w-0">
                        <input
                          ref={terminalInputRef}
                          type="text"
                          value={terminalInput}
                          onChange={(e) => {
                            setTerminalInput(e.target.value);
                            setTerminalHistoryIndex(-1);
                          }}
                          onKeyDown={handleTerminalInputKeyDown}
                          aria-label="Codespace terminal command input"
                          className="w-full bg-white dark:bg-black border border-neutral-300 dark:border-neutral-800 rounded pl-2.5 pr-7 py-1 text-xs font-mono text-black dark:text-white focus:outline-none focus:border-blue-500"
                        />
                        {terminalInput.trim() && (
                          <button
                            type="button"
                            onClick={() => handleToggleBookmarkCommand(terminalInput)}
                            aria-pressed={bookmarkedTerminalCommands.includes(terminalInput.trim())}
                            title={
                              bookmarkedTerminalCommands.includes(terminalInput.trim())
                                ? 'Remove current command from bookmarks'
                                : 'Bookmark current command'
                            }
                            className={`absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded cursor-pointer transition-colors ${
                              bookmarkedTerminalCommands.includes(terminalInput.trim())
                                ? 'text-amber-500 hover:text-amber-600'
                                : 'text-neutral-400 hover:text-amber-500'
                            }`}
                          >
                            <Bookmark
                              className={`w-3.5 h-3.5 ${
                                bookmarkedTerminalCommands.includes(terminalInput.trim())
                                  ? 'fill-current'
                                  : ''
                              }`}
                            />
                          </button>
                        )}
                      </div>
                      <button
                        type="submit"
                        disabled={isRunningTerminal}
                        className="px-2.5 py-1 text-xs font-medium text-white bg-blue-600 hover:bg-blue-500 rounded cursor-pointer shrink-0"
                      >
                        Exec
                      </button>
                    </form>
                  </div>
                )}
              </div>
            </section>
          </div>
        </main>
      )}

      {/* =====================================================================
          SIGN IN & SIGN UP MODAL:
          - Direct Email & Password Sign-In
          - Sign Up with Email/Password + Activation Code / SMS Text Verification
          - Auto Sign-In with GitHub & Google
      ===================================================================== */}
      {showAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-sm rounded-xl border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white p-4 space-y-3.5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-2.5">
              <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-900 p-0.5 rounded-lg border border-neutral-200 dark:border-neutral-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('signin');
                    setForgotPasswordStep('request');
                    setAuthError('');
                    setAuthSuccessNotice('');
                    setDispatchedNotice('');
                  }}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    authModalMode === 'signin'
                      ? 'bg-blue-600 text-white'
                      : 'text-black dark:text-white'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthModalMode('signup');
                    setSignUpStep('credentials');
                    setAuthError('');
                    setAuthSuccessNotice('');
                    setDispatchedNotice('');
                  }}
                  className={`px-3 py-1 rounded-md font-semibold cursor-pointer ${
                    authModalMode === 'signup'
                      ? 'bg-blue-600 text-white'
                      : 'text-black dark:text-white'
                  }`}
                >
                  Sign Up
                </button>
              </div>

              <button
                onClick={() => setShowAuthModal(false)}
                aria-label="Close sign in dialog"
                className="p-1 rounded-lg text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {authModalMode === 'signin' ? (
              /* SIGN IN MODE: Direct Email & Password + Forgot Password + OAuth */
              <form onSubmit={handleEmailPasswordSignIn} className="space-y-2.5 text-xs">
                {authSuccessNotice && (
                  <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-xs flex items-start justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                      <span>{authSuccessNotice}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setAuthSuccessNotice('')}
                      aria-label="Dismiss notification"
                      className="p-0.5 shrink-0 text-current cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-medium text-black dark:text-white block">Email</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="nervep2p@gmail.com"
                      className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-medium text-black dark:text-white block">Password</label>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode('forgot');
                        setForgotPasswordStep('request');
                        setAuthError('');
                        setAuthSuccessNotice('');
                        setDispatchedNotice('');
                      }}
                      className="text-[11px] font-medium text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingAuth}
                  className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {isSubmittingAuth ? 'Signing In...' : 'Sign In'}
                </button>

                <div className="text-center pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('signup');
                      setSignUpStep('credentials');
                      setAuthError('');
                      setAuthSuccessNotice('');
                    }}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    New account? Sign up
                  </button>
                </div>
              </form>
            ) : authModalMode === 'forgot' ? (
              forgotPasswordStep === 'request' ? (
                /* FORGOT PASSWORD STEP 1: Request Reset Link & 6-Digit Code */
                <form onSubmit={handleRequestPasswordReset} className="space-y-2.5 text-xs">
                  <div className="space-y-0.5">
                    <div className="text-sm font-semibold text-black dark:text-white">
                      Reset your password
                    </div>
                    <p className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-snug">
                      Enter your account email and we&apos;ll send a reset link and 6-digit code.
                    </p>
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-black dark:text-white block">Email</label>
                    <div className="relative">
                      <Mail className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="email"
                        required
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="nervep2p@gmail.com"
                        className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                  >
                    {isSubmittingAuth ? 'Sending Reset...' : 'Send Password Reset'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAuthModalMode('signin');
                      setAuthError('');
                      setDispatchedNotice('');
                    }}
                    className="w-full py-1 text-center text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                  >
                    ← Back to Sign In
                  </button>
                </form>
              ) : (
                /* FORGOT PASSWORD STEP 2: Verify 6-Digit Reset Code & Set New Password */
                <form onSubmit={handleConfirmPasswordReset} className="space-y-2.5 text-xs">
                  {dispatchedNotice && (
                    <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-black dark:text-white text-[11px] leading-snug flex items-start justify-between gap-2">
                      <span>{dispatchedNotice}</span>
                      <button
                        type="button"
                        onClick={() => setDispatchedNotice('')}
                        aria-label="Dismiss notification"
                        className="p-0.5 shrink-0 text-current cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  <div className="space-y-1">
                    <label className="font-medium text-black dark:text-white block">
                      6-Digit Reset Code
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={6}
                      value={resetCodeInput}
                      onChange={(e) => setResetCodeInput(e.target.value)}
                      placeholder="123456"
                      className="w-full px-3 py-2 text-center tracking-widest text-sm font-mono font-bold rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-black dark:text-white block">
                      New Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={resetNewPassword}
                        onChange={(e) => setResetNewPassword(e.target.value)}
                        placeholder="Min 6 characters"
                        className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-black dark:text-white block">
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={resetConfirmPassword}
                        onChange={(e) => setResetConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password"
                        className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={isSubmittingAuth}
                    className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{isSubmittingAuth ? 'Updating...' : 'Update Password'}</span>
                  </button>

                  <div className="flex items-center justify-between pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setForgotPasswordStep('request');
                        setAuthError('');
                      }}
                      className="text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                    >
                      ← Resend / change email
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthModalMode('signin');
                        setForgotPasswordStep('request');
                        setAuthError('');
                        setDispatchedNotice('');
                      }}
                      className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                    >
                      Back to Sign In
                    </button>
                  </div>
                </form>
              )
            ) : signUpStep === 'credentials' ? (
              /* SIGN UP STEP 1: Email, Password & Delivery Channel (Email Code or SMS Text) */
              <form onSubmit={handleRequestSignUpActivationCode} className="space-y-2.5 text-xs">
                <div className="space-y-1">
                  <label className="font-medium text-black dark:text-white block">Email</label>
                  <div className="relative">
                    <Mail className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={authEmail}
                      onChange={(e) => setAuthEmail(e.target.value)}
                      placeholder="nervep2p@gmail.com"
                      className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-black dark:text-white block">
                    Create Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="password"
                      required
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="Min 6 characters"
                      className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="font-medium text-black dark:text-white block">
                    Send Activation Via
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setAuthDeliveryChannel('email')}
                      className={`py-1.5 px-2 rounded-lg border font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        authDeliveryChannel === 'email'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white'
                      }`}
                    >
                      <Mail className="w-3.5 h-3.5" />
                      <span>Email Code</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthDeliveryChannel('sms')}
                      className={`py-1.5 px-2 rounded-lg border font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                        authDeliveryChannel === 'sms'
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white'
                      }`}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>SMS Text</span>
                    </button>
                  </div>
                </div>

                {authDeliveryChannel === 'sms' && (
                  <div className="space-y-1">
                    <label className="font-medium text-black dark:text-white block">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      required
                      value={authPhone}
                      onChange={(e) => setAuthPhone(e.target.value)}
                      placeholder="+1 555 019 2834"
                      className="w-full px-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmittingAuth}
                  className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-semibold cursor-pointer"
                >
                  {isSubmittingAuth ? 'Sending Code...' : 'Send Activation Code'}
                </button>
              </form>
            ) : (
              /* SIGN UP STEP 2: Verify 6-Digit Activation Code to Activate Sign-In Request */
              <form onSubmit={handleVerifySignUpActivationCode} className="space-y-2.5 text-xs">
                {dispatchedNotice && (
                  <div className="p-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-black dark:text-white font-mono text-[11px] flex items-start justify-between gap-2">
                    <span>{dispatchedNotice}</span>
                    <button
                      type="button"
                      onClick={() => setDispatchedNotice('')}
                      aria-label="Dismiss notification"
                      className="p-0.5 shrink-0 text-current cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-medium text-black dark:text-white block">
                    Enter 6-Digit Activation Code
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={activationCodeInput}
                    onChange={(e) => setActivationCodeInput(e.target.value)}
                    placeholder="123456"
                    className="w-full px-3 py-2 text-center tracking-widest text-sm font-mono font-bold rounded-lg border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isSubmittingAuth}
                  className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{isSubmittingAuth ? 'Activating...' : 'Activate & Sign In'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSignUpStep('credentials')}
                  className="w-full py-1 text-center text-neutral-500 hover:text-black dark:hover:text-white cursor-pointer"
                >
                  ← Back to Email & Password Settings
                </button>
              </form>
            )}

            {authError && (
              <div className="p-2.5 rounded-lg border border-red-500/40 bg-red-500/10 text-red-600 dark:text-red-300 text-xs flex items-start justify-between gap-2">
                <span>{authError}</span>
                <button
                  type="button"
                  onClick={() => setAuthError('')}
                  aria-label="Dismiss warning"
                  className="p-0.5 shrink-0 text-current cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Dedicated GitHub OAuth Sign-In Button (using githubProvider) & Google OAuth */}
            <div className="pt-2.5 border-t border-neutral-200 dark:border-neutral-800 space-y-2 text-xs">
              <div className="text-[11px] font-medium text-center text-black/60 dark:text-white/60">
                Or Continue With OAuth
              </div>
              <button
                type="button"
                disabled={isSubmittingAuth}
                onClick={handleGitHubOAuthSignIn}
                className="w-full py-2.5 px-3 rounded-lg border border-neutral-800 dark:border-neutral-300 bg-neutral-900 dark:bg-white hover:bg-neutral-800 dark:hover:bg-neutral-200 disabled:opacity-50 text-white dark:text-black font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors"
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="w-4 h-4 fill-current shrink-0"
                >
                  <path
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
                  />
                </svg>
                <span>Sign in with GitHub</span>
              </button>

              <button
                type="button"
                disabled={isSubmittingAuth}
                onClick={handleGoogleOAuthSignIn}
                className="w-full py-2.5 px-3 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:opacity-50 text-neutral-900 dark:text-white font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-xs"
              >
                <svg
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                  className="w-4 h-4 shrink-0"
                >
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </button>

              <p className="text-[11px] text-center text-neutral-500 dark:text-neutral-400 pt-1 leading-snug">
                By continuing, you agree to Nerve&apos;s{' '}
                <a
                  href="/terms"
                  onClick={(e) => {
                    e.preventDefault();
                    setShowAuthModal(false);
                    setActiveTab('terms');
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Terms &amp; Conditions
                </a>{' '}
                and{' '}
                <a
                  href="/privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    setShowAuthModal(false);
                    setActiveTab('privacy');
                  }}
                  className="text-blue-600 dark:text-blue-400 hover:underline"
                >
                  Privacy Policy
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SAVED DRAFTS MODAL (Full visibility via Portal, works from sidebar & chat)
      ===================================================================== */}
      {showDraftsMenu &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 backdrop-blur-[1px] p-4"
            onClick={() => setShowDraftsMenu(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Saved Drafts"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[82vh] flex flex-col rounded-xl border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#161b22] shadow-2xl overflow-hidden"
            >
              <div className="px-4 py-3 border-b border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#0d1117] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2">
                  <FileText className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span className="text-sm font-semibold text-[#1f2328] dark:text-[#e6edf3]">
                    Saved Drafts ({chatDrafts.length})
                  </span>
                </div>
                <div className="flex items-center gap-2.5">
                  {chatDrafts.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setChatDrafts([])}
                      className="text-xs font-medium text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                    >
                      Clear all
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowDraftsMenu(false)}
                    aria-label="Close drafts menu"
                    className="p-1 rounded-md text-[#656d76] hover:text-[#1f2328] dark:hover:text-[#e6edf3] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-[#d0d7de] dark:divide-[#30363d]">
                {chatDrafts.length === 0 ? (
                  <div className="p-8 text-center text-xs sm:text-sm text-[#656d76] dark:text-[#8b949e]">
                    No saved drafts. Entries automatically move here when you close the tab or chatbox.
                  </div>
                ) : (
                  chatDrafts.map((draft) => (
                    <div key={draft.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-sm text-[#1f2328] dark:text-[#e6edf3] flex items-center gap-1.5 min-w-0">
                          {draft.isShark ? (
                            <PenLine className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
                          ) : (
                            <MessageSquare className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          )}
                          <span className="truncate">{draft.channelLabel}</span>
                          {draft.messages.length > 0 && (
                            <span className="text-[11px] font-mono font-normal text-[#656d76] dark:text-[#8b949e] shrink-0">
                              · {draft.messages.length} entr
                              {draft.messages.length === 1 ? 'y' : 'ies'}
                            </span>
                          )}
                        </span>
                        <span className="text-[11px] font-mono text-[#656d76] dark:text-[#8b949e] shrink-0">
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
                                {entry.senderRole === 'copilot'
                                  ? 'Nerve Shark:'
                                  : entry.senderRole === 'self'
                                  ? 'You:'
                                  : `@${entry.senderHandle}:`}
                              </span>
                              <span className="whitespace-pre-wrap break-words">{entry.text}</span>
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

                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleDeleteDraft(draft.id)}
                          className="px-2.5 py-1 rounded-md text-xs font-medium text-[#656d76] hover:text-red-600 dark:hover:text-red-400 border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#21262d] cursor-pointer"
                        >
                          Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRestoreDraft(draft)}
                          className="px-3 py-1 rounded-md text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 cursor-pointer"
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

      {/* =====================================================================
          COMPACT REPORT BUG MODAL (Minimal spacing for Mobile & Desktop)
      ===================================================================== */}
      {showBugModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-lg rounded-xl border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#161b22] text-[#1f2328] dark:text-[#e6edf3] p-4 space-y-3 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#d0d7de] dark:border-[#30363d] pb-2.5">
              <div className="space-y-0.5">
                <h3 className="text-sm font-bold text-[#1f2328] dark:text-[#e6edf3]">
                  New Issue
                </h3>
                <p className="text-[11px] text-[#656d76] dark:text-[#8b949e]">
                  Log a repository bug, tested app endpoint issue, or security audit finding.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBugModal(false)}
                aria-label="Close modal"
                className="p-1 rounded-md text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleDispatchBugModal} className="space-y-3 text-xs">
              {/* Issue Scope Selector */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                    Issue Scope
                  </label>
                  {terminalCommandHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={() => handleApplyLastTerminalToIssueModal()}
                      className="text-[11px] font-mono text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                    >
                      Use last CLI probe
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 p-1 rounded-md bg-[#f6f8fa] dark:bg-[#0d1117] border border-[#d0d7de] dark:border-[#30363d]">
                  {(
                    [
                      { key: 'repository', label: 'Repository', icon: FolderGit2 },
                      { key: 'app_endpoint', label: 'Tested App', icon: Globe },
                      { key: 'security_audit', label: 'Security Audit', icon: ShieldAlert },
                    ] as const
                  ).map((item) => {
                    const Icon = item.icon;
                    const active = bugIssueType === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => setBugIssueType(item.key)}
                        className={`px-2 py-1.5 rounded text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          active
                            ? 'bg-blue-600 text-white font-semibold'
                            : 'text-[#656d76] dark:text-[#8b949e] hover:text-[#1f2328] dark:hover:text-[#e6edf3]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {bugIssueType === 'repository' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Repository
                      </label>
                      <input
                        type="text"
                        list="tracked-repos-list"
                        value={bugRepo}
                        onChange={(e) => setBugRepo(e.target.value)}
                        placeholder="owner/repo"
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      <datalist id="tracked-repos-list">
                        {Object.keys(repositories).map((r) => (
                          <option key={r} value={r} />
                        ))}
                      </datalist>
                    </div>

                    <div className="space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Line
                      </label>
                      <input
                        type="number"
                        value={bugLine}
                        onChange={(e) => setBugLine(Number(e.target.value))}
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                      File Path
                    </label>
                    <input
                      type="text"
                      value={bugFile}
                      onChange={(e) => setBugFile(e.target.value)}
                      placeholder="src/index.ts"
                      className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}

              {bugIssueType === 'app_endpoint' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Target App / Endpoint URL
                      </label>
                      <input
                        type="text"
                        value={bugTargetUrl}
                        onChange={(e) => setBugTargetUrl(e.target.value)}
                        placeholder="https://api.example.com/health"
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Method
                      </label>
                      <select
                        value={bugHttpMethod}
                        onChange={(e) => setBugHttpMethod(e.target.value)}
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      >
                        <option value="GET">GET</option>
                        <option value="POST">POST</option>
                        <option value="PUT">PUT</option>
                        <option value="DELETE">DELETE</option>
                        <option value="HEAD">HEAD</option>
                      </select>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                      CLI Probe / Verification Command
                    </label>
                    <input
                      type="text"
                      value={bugVerificationCommand}
                      onChange={(e) => setBugVerificationCommand(e.target.value)}
                      placeholder="curl -i https://api.example.com/health"
                      className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                </>
              )}

              {bugIssueType === 'security_audit' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="sm:col-span-2 space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Target App / Service / Enclave
                      </label>
                      <input
                        type="text"
                        value={bugTargetUrl}
                        onChange={(e) => setBugTargetUrl(e.target.value)}
                        placeholder="https://api.example.com/health"
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Severity
                      </label>
                      <select
                        value={bugSeverity}
                        onChange={(e) =>
                          setBugSeverity(e.target.value as 'Critical' | 'High' | 'Medium' | 'Low')
                        }
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      >
                        <option value="Critical">Critical</option>
                        <option value="High">High</option>
                        <option value="Medium">Medium</option>
                        <option value="Low">Low</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Security Protocol / Standard
                      </label>
                      <input
                        type="text"
                        value={bugSecurityProtocol}
                        onChange={(e) => setBugSecurityProtocol(e.target.value)}
                        placeholder="TLSv1.3 / Headers / ZK Anchor"
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                        Audit Command
                      </label>
                      <input
                        type="text"
                        value={bugVerificationCommand}
                        onChange={(e) => setBugVerificationCommand(e.target.value)}
                        placeholder="security audit https://api.example.com/health"
                        className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] font-mono focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                </>
              )}

              <div className="space-y-1">
                <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                  Summary
                </label>
                <input
                  type="text"
                  value={bugSummary}
                  onChange={(e) => setBugSummary(e.target.value)}
                  placeholder={
                    bugIssueType === 'security_audit'
                      ? 'Describe the security vulnerability or header finding...'
                      : bugIssueType === 'app_endpoint'
                      ? 'Describe the tested app response or endpoint failure...'
                      : 'Describe the issue...'
                  }
                  className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] px-2.5 py-1.5 text-[#1f2328] dark:text-[#e6edf3] focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="space-y-1">
                <label className="font-medium text-[#1f2328] dark:text-[#e6edf3]">
                  {bugIssueType === 'repository'
                    ? 'Stack Trace'
                    : 'CLI Probe Output / Audit Logs'}
                </label>
                <textarea
                  rows={3}
                  value={bugStackTrace}
                  onChange={(e) => setBugStackTrace(e.target.value)}
                  placeholder={
                    bugIssueType === 'repository'
                      ? 'Optional stack trace...'
                      : 'Paste curl, Invoke-WebRequest, or security audit output...'
                  }
                  className="w-full rounded-md border border-[#d0d7de] dark:border-[#30363d] bg-white dark:bg-[#0d1117] p-2 text-[#1f2328] dark:text-[#e6edf3] font-mono text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#d0d7de] dark:border-[#30363d]">
                <button
                  type="button"
                  onClick={() => setShowBugModal(false)}
                  className="px-3 py-1.5 rounded-md text-[#1f2328] dark:text-[#e6edf3] hover:bg-[#f6f8fa] dark:hover:bg-[#21262d] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-md bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                >
                  {isOffline ? 'Queue Issue' : 'Create Issue'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          CI/CD BUILD STATUS 'FAILING' TOAST OVERLAY
      ===================================================================== */}
      {ciFailureToasts.length > 0 && (
        <div
          role="region"
          aria-label="CI/CD Build Failure Notifications"
          className="fixed bottom-3 right-3 z-50 w-full max-w-xs space-y-2 px-3 sm:px-0"
        >
          {ciFailureToasts.map((toast) => (
            <div
              key={toast.id}
              className="rounded-xl border border-red-500 bg-white dark:bg-black text-black dark:text-white p-3 shadow-xl space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-red-600 dark:text-red-400">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>CI Failing · {toast.repo}</span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setCiFailureToasts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  aria-label="Dismiss notification"
                  className="p-0.5 shrink-0 text-current cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="text-[11px] text-black dark:text-white leading-snug">
                {toast.reason}
              </p>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (repositories[toast.repo]) {
                      const firstFile = Object.keys(repositories[toast.repo].files)[0];
                      handleNavigateDeepLink(toast.repo, firstFile, 1, true);
                    }
                    setActiveTab('workspace');
                    setCiFailureToasts((prev) => prev.filter((t) => t.id !== toast.id));
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-red-600 hover:bg-red-500 text-white cursor-pointer"
                >
                  Inspect
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('integration');
                    setCiFailureToasts((prev) => prev.filter((t) => t.id !== toast.id));
                  }}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-medium border border-neutral-300 dark:border-neutral-800 bg-white dark:bg-black text-black dark:text-white cursor-pointer"
                >
                  CI Feed
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal: @users connected to signed-in email */}
      {showConnectedUsersModal && (
        <Suspense fallback={null}>
          <ConnectedEmailUsersModal
            isOpen={showConnectedUsersModal}
            email={connectedUsersLookupEmail || activeSignedInEmail}
            currentUser={currentUser}
            selectedPeerHandle={selectedPeerHandle}
            onClose={() => setShowConnectedUsersModal(false)}
            onSelectUser={handleSelectConnectedUser}
            onConnectGitHub={handleGitHubOAuthSignIn}
          />
        </Suspense>
      )}

      {/* Modal: GitHub-Style User Profile Setup (Avatar, Pull from GitHub, Manual Edit, Logout) */}
      {showProfileModal && isAuthenticated && (
        <Suspense fallback={null}>
          <UserProfileModal
            isOpen={showProfileModal && isAuthenticated}
            onClose={() => setShowProfileModal(false)}
            profile={effectiveUserProfile}
            email={activeSignedInEmail}
            currentUser={currentUser}
            onSaveProfile={handleSaveUserProfile}
            onLogout={handleSignOutAll}
          />
        </Suspense>
      )}

      {/* Quiet Legal Site Footer */}
      <footer className="mt-auto border-t border-[#d0d7de] dark:border-[#30363d] bg-[#f6f8fa] dark:bg-[#161b22] px-4 sm:px-6 py-3.5 text-xs text-[#656d76] dark:text-[#8b949e] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span>© {new Date().getFullYear()} Nerve</span>
          <span aria-hidden="true">·</span>
          <a
            href="mailto:nervep2p@gmail.com"
            className="hover:text-[#1f2328] dark:hover:text-[#e6edf3] transition-colors"
          >
            nervep2p@gmail.com
          </a>
        </div>
        <div className="flex items-center gap-4">
          <a
            href="/privacy"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('privacy');
            }}
            className="hover:text-[#1f2328] dark:hover:text-[#e6edf3] underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Privacy Policy
          </a>
          <a
            href="/terms"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('terms');
            }}
            className="hover:text-[#1f2328] dark:hover:text-[#e6edf3] underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
          >
            Terms &amp; Conditions
          </a>
        </div>
      </footer>
    </div>
  );
}
