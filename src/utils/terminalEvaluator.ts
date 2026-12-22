// Client-side offline fallback evaluator for Nerve Terminal.
// Never returns simulated test, git, security audit, or HTTP responses.

export interface TerminalExecutionResult {
  output: string;
  exitCode: number;
  telemetry: {
    cpuPercent: number;
    memoryMb: number;
  } | null;
}

export function evaluateClientTerminalCommand(
  command: string,
  _repo: string = 'workspace',
  _branch: string = 'main',
  _patchApplied: boolean = false
): TerminalExecutionResult {
  const rawCommand = String(command || '').trim();
  if (!rawCommand) {
    return {
      output: '',
      exitCode: 0,
      telemetry: null,
    };
  }

  const evaluateSingleCommand = (singleCmd: string): { output: string; exitCode: number } => {
    const trimmed = singleCmd.trim();
    const lower = trimmed.toLowerCase();

    if (lower === 'help') {
      return {
        output: [
          `\x1b[36mNerve Live Security Audit, Network & GitHub CLI — Supported Real Commands:\x1b[0m`,
          `  \x1b[32mcurl -i -A "agent" <url>\x1b[0m     Live HTTP request returning real status, headers & body`,
          `  \x1b[32mInvoke-WebRequest -Uri ...\x1b[0m   Live PowerShell HTTP probe (iwr / irm / Select-Object)`,
          `  \x1b[32mpython -c "...urllib..."\x1b[0m     Live HTTP probe for Python URL snippets`,
          `  \x1b[32manchor test <url>\x1b[0m            Live HTTPS, security headers, TLS & DNS audit`,
          `  \x1b[32msecurity audit <url|repo>\x1b[0m    Live CORS/cookie/header audit or OSV.dev CVE dependency scan`,
          `  \x1b[32mssl check <host>\x1b[0m             Live TLS handshake, cipher, cert chain & SHA-256`,
          `  \x1b[32mping / Test-Connection\x1b[0m       Live DNS lookup & TCP/443 latency probe`,
          `  \x1b[32mjwt decode <token>\x1b[0m           Decode Base64URL JWT header & payload`,
          `  \x1b[32mgit status / log / diff\x1b[0m      Live GitHub commits, branches & patches for active repo`,
          `  \x1b[32mnpm test / gh run list\x1b[0m       Live GitHub Actions workflow & check-run status`,
          `  \x1b[32mgh pr list / create\x1b[0m          List or open real GitHub Pull Requests`,
          `  \x1b[32mls / cat <file>\x1b[0m              Browse real repository files from GitHub or workspace`,
          `  \x1b[32mnetstat / ps / Get-Process\x1b[0m   Live Node server process & network interfaces`,
        ].join('\n'),
        exitCode: 0,
      };
    }

    if (lower.startsWith('jwt decode')) {
      const tokenMatch = trimmed.match(/eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)?/);
      if (!tokenMatch) {
        return {
          output: `\x1b[31mUsage: jwt decode <header.payload.signature>\x1b[0m`,
          exitCode: 1,
        };
      }
      try {
        const [hB64, pB64] = tokenMatch[0].split('.');
        const decodePart = (s: string) => {
          const norm = s.replace(/-/g, '+').replace(/_/g, '/');
          const padded = norm + '='.repeat((4 - (norm.length % 4)) % 4);
          return JSON.stringify(JSON.parse(atob(padded)), null, 2);
        };
        return {
          output: [
            `\x1b[36m--- JWT Header ---\x1b[0m`,
            decodePart(hB64),
            `\x1b[36m--- JWT Payload ---\x1b[0m`,
            decodePart(pB64),
            `\x1b[33mNote: Base64URL decode only; verify signature against issuer public key.\x1b[0m`,
          ].join('\n'),
          exitCode: 0,
        };
      } catch {
        return {
          output: `\x1b[31mInvalid JWT token format.\x1b[0m`,
          exitCode: 1,
        };
      }
    }

    return {
      output: `\x1b[31mError: Live execution backend (/api/v1/codespaces/execute) is unreachable. No simulated results are generated.\x1b[0m`,
      exitCode: 1,
    };
  };

  const chainedParts = rawCommand
    .split('&&')
    .map((s) => s.trim())
    .filter(Boolean);

  const outputs: string[] = [];
  let finalExitCode = 0;

  for (const part of chainedParts) {
    const { output, exitCode } = evaluateSingleCommand(part);
    outputs.push(output);
    finalExitCode = exitCode;
    if (exitCode !== 0) {
      break;
    }
  }

  return {
    output: outputs.join('\n\n'),
    exitCode: finalExitCode,
    telemetry: null,
  };
}
