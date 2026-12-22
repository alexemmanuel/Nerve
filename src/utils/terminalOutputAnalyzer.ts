export interface AnalyzedTerminalLine {
  lineNum: number;
  text: string;
  status: 'ok' | 'error' | 'warn' | 'info';
  reason?: string;
}

export interface TerminalObservationItem {
  lineNum?: number;
  severity: 'ok' | 'error' | 'warn' | 'info';
  title: string;
  detail: string;
}

export interface TerminalExecutionAnalysis {
  tag: string;
  verdict: 'success' | 'failure';
  headline: string;
  observations: TerminalObservationItem[];
  lines: AnalyzedTerminalLine[];
}

export function stripAnsiCodes(input: string): string {
  // eslint-disable-next-line no-control-regex
  return input.replace(/\x1b\[[0-9;]*m/g, '');
}

export function inferExecutionTag(command: string): string {
  const lower = command.trim().toLowerCase();
  if (
    lower.startsWith('curl') ||
    lower.includes('invoke-webrequest') ||
    /\biwr\b/i.test(lower) ||
    lower.includes('urllib') ||
    lower.includes('fetch')
  ) {
    return 'Fetch';
  }
  if (lower.startsWith('anchor')) return 'Anchor';
  if (lower.startsWith('security audit') || lower.startsWith('npm audit')) return 'Audit';
  if (lower.includes('debug') || lower.startsWith('ssl check') || lower.startsWith('jwt decode')) {
    return 'Debug';
  }
  if (
    lower.includes('build') ||
    lower.startsWith('tsc') ||
    lower.includes('lint') ||
    lower.includes('typecheck')
  ) {
    return 'Build';
  }
  if (
    lower.includes('test') ||
    lower.startsWith('vitest') ||
    lower.startsWith('jest') ||
    lower.startsWith('ping') ||
    lower.startsWith('test-connection')
  ) {
    return 'Test';
  }
  return 'Run';
}

export function isLikelyHtmlPayloadBlock(rawText: string): boolean {
  const clean = stripAnsiCodes(rawText);
  return /<!doctype\s+html|<html[\s>]|<\/html>/i.test(clean);
}

/**
 * Determines whether a single raw log line in the terminal represents a real error
 * (avoiding false-positive red highlights on CSS/JS lines inside a 200 OK HTML payload).
 */
export function isGenuineTerminalErrorLine(
  plainLine: string,
  insideHtmlDocument: boolean = false
): boolean {
  const trimmed = plainLine.trim();
  if (!trimmed) return false;

  if (insideHtmlDocument) {
    // Only flag HTTP 4xx/5xx status lines or explicit transport/CLI failures when displaying HTML bodies
    return (
      /^HTTP\/[0-9.]+\s+[45]\d\d\b/i.test(trimmed) ||
      /^(curl:|Invoke-WebRequest\s*:|urllib\.error\.|Error:\s+Live execution backend)/i.test(trimmed)
    );
  }

  return (
    /^HTTP\/[0-9.]+\s+[45]\d\d\b/i.test(trimmed) ||
    /^(curl:|Invoke-WebRequest\s*:|urllib\.error\.|Error:|ERR!|FATAL|TS\d{4}:)/i.test(trimmed) ||
    /\b(error TS\d+|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|UNABLE_TO_VERIFY_LEAF_SIGNATURE|FAIL\b|FAILED\b|fatal:|exception\b)/i.test(
      trimmed
    )
  );
}

export function analyzeTerminalExecutionOutput(
  command: string,
  outputText: string,
  exitCode: number
): TerminalExecutionAnalysis {
  const tag = inferExecutionTag(command);
  const verdict: 'success' | 'failure' = exitCode === 0 ? 'success' : 'failure';
  const rawLines = outputText.split('\n');
  const cleanLines = rawLines.map((l) => stripAnsiCodes(l));
  const fullCleanText = cleanLines.join('\n');
  const hasHtmlDoc = isLikelyHtmlPayloadBlock(fullCleanText);

  let inStyleBlock = false;
  let inScriptBlock = false;
  let passedHeaders = false;

  const analyzedLines: AnalyzedTerminalLine[] = cleanLines.map((line, idx) => {
    const lineNum = idx + 1;
    const trimmed = line.trim();
    const lower = trimmed.toLowerCase();

    if (trimmed === '' && !passedHeaders && lineNum > 1) {
      passedHeaders = true;
    }
    if (/<style[\s>]/i.test(trimmed)) inStyleBlock = true;
    if (/<script[\s>]/i.test(trimmed)) inScriptBlock = true;

    const isEmbeddedMarkup = hasHtmlDoc && (inStyleBlock || inScriptBlock || /^</.test(trimmed));

    let status: AnalyzedTerminalLine['status'] = 'info';
    let reason: string | undefined;

    // 1. Check HTTP Status Line
    const httpMatch = trimmed.match(/^HTTP\/([0-9.]+)\s+(\d{3})\s*(.*)$/i);
    if (httpMatch) {
      const code = Number(httpMatch[2]);
      const msg = httpMatch[3] || '';
      if (code >= 200 && code < 400) {
        status = 'ok';
        reason = `Line ${lineNum} says "${trimmed}" — server responded cleanly with HTTP ${code} ${msg}.`;
      } else {
        status = 'error';
        reason = `Line ${lineNum} shows red because the server returned HTTP ${code} ${msg} error status.`;
      }
    } else if (/^StatusCode\s*:\s*(\d{3})/i.test(trimmed)) {
      const code = Number(trimmed.match(/^StatusCode\s*:\s*(\d{3})/i)?.[1] || 0);
      if (code >= 200 && code < 400) {
        status = 'ok';
        reason = `Line ${lineNum} confirms PowerShell HTTP status ${code}.`;
      } else {
        status = 'error';
        reason = `Line ${lineNum} shows red because PowerShell received failing status ${code}.`;
      }
    } else if (/^Content-Type\s*:/i.test(trimmed)) {
      status = 'info';
      reason = `Line ${lineNum} declares "${trimmed}", indicating response format.`;
    } else if (/^Server\s*:/i.test(trimmed)) {
      status = 'info';
      reason = `Line ${lineNum} identifies edge/origin server ("${trimmed}").`;
    } else if (/^(CF-RAY|alt-svc|Strict-Transport-Security|X-Frame-Options|Content-Security-Policy)\s*:/i.test(trimmed)) {
      status = 'ok';
      reason = `Line ${lineNum} reports transport/edge metadata: "${trimmed}".`;
    } else if (isEmbeddedMarkup && exitCode === 0) {
      if (/\b(error|fail|failed|non_match|\.bad)\b/i.test(trimmed)) {
        status = 'info';
        reason = `Line ${lineNum} is client-side HTML/CSS/JS logic ("${trimmed.slice(0, 60)}"), not a runtime failure.`;
      } else {
        status = 'info';
      }
    } else if (isGenuineTerminalErrorLine(trimmed, hasHtmlDoc)) {
      status = 'error';
      if (/curl:\s*\(\d+\)/i.test(trimmed)) {
        reason = `Line ${lineNum} shows red because curl reported a transport/connection failure: ${trimmed}.`;
      } else if (/error TS\d+/i.test(trimmed)) {
        reason = `Line ${lineNum} shows red because TypeScript reported a compile error: ${trimmed}.`;
      } else if (/\b(FAIL|FAILED)\b/i.test(trimmed)) {
        reason = `Line ${lineNum} shows red because an assertion or check failed: ${trimmed}.`;
      } else if (/\b(ECONNREFUSED|ENOTFOUND|ETIMEDOUT)\b/i.test(trimmed)) {
        reason = `Line ${lineNum} shows red due to a network/DNS resolution failure: ${trimmed}.`;
      } else {
        reason = `Line ${lineNum} shows red because an error condition was detected: ${trimmed}.`;
      }
    } else if (
      /\b(PASS|PASSED|MATCH|Verified|succeeded|200 OK|0 vulnerabilities|Compiled successfully)\b/i.test(
        trimmed
      )
    ) {
      status = 'ok';
      reason = `Line ${lineNum} confirms success: "${trimmed.slice(0, 80)}".`;
    } else if (/\b(WARN|WARNING|MISSING|Deprecated|Note:)\b/i.test(trimmed) && !isEmbeddedMarkup) {
      status = 'warn';
      reason = `Line ${lineNum} flags a warning or missing header: "${trimmed.slice(0, 80)}".`;
    }

    if (/<\/style>/i.test(trimmed)) inStyleBlock = false;
    if (/<\/script>/i.test(trimmed)) inScriptBlock = false;

    return {
      lineNum,
      text: line,
      status,
      reason,
    };
  });

  // Build concise key observations
  const observations: TerminalObservationItem[] = [];
  const firstNonEmpty = analyzedLines.find((l) => l.text.trim().length > 0);
  if (firstNonEmpty) {
    const httpLine = firstNonEmpty.text.trim().match(/^HTTP\/([0-9.]+)\s+(\d{3})\s*(.*)$/i);
    if (httpLine) {
      const code = Number(httpLine[2]);
      observations.push({
        lineNum: firstNonEmpty.lineNum,
        severity: code >= 200 && code < 400 ? 'ok' : 'error',
        title: `Line ${firstNonEmpty.lineNum} (${firstNonEmpty.text.trim()})`,
        detail:
          code >= 200 && code < 400
            ? `Endpoint returned HTTP ${code} ${httpLine[3] || 'OK'}, confirming live reachability.`
            : `Endpoint returned failing HTTP ${code} ${httpLine[3] || ''}.`,
      });
    } else {
      observations.push({
        lineNum: firstNonEmpty.lineNum,
        severity: firstNonEmpty.status,
        title: `Line ${firstNonEmpty.lineNum}`,
        detail:
          firstNonEmpty.reason ||
          `Starts with "${firstNonEmpty.text.trim().slice(0, 90)}" (${verdict === 'success' ? 'normal start' : 'check output'}).`,
      });
    }
  }

  // Note headers or HTML doc summary if HTTP probe
  const contentTypeLine = analyzedLines.find((l) => /^Content-Type\s*:/i.test(l.text.trim()));
  if (contentTypeLine) {
    observations.push({
      lineNum: contentTypeLine.lineNum,
      severity: 'info',
      title: `Line ${contentTypeLine.lineNum} (${contentTypeLine.text.trim()})`,
      detail: hasHtmlDoc
        ? 'Response delivers a full HTML page (client-side JS/CSS error handlers inside the document are inert source code, not server errors).'
        : 'Indicates payload media type returned by the server.',
    });
  }

  // Highlight genuine red error lines (up to 4)
  const errorLines = analyzedLines.filter((l) => l.status === 'error');
  for (const errLine of errorLines.slice(0, 4)) {
    observations.push({
      lineNum: errLine.lineNum,
      severity: 'error',
      title: `Line ${errLine.lineNum} flagged red`,
      detail: errLine.reason || `Error reported: ${errLine.text.trim()}`,
    });
  }

  // Highlight warnings (up to 2)
  const warnLines = analyzedLines.filter((l) => l.status === 'warn');
  for (const warnLine of warnLines.slice(0, 2)) {
    observations.push({
      lineNum: warnLine.lineNum,
      severity: 'warn',
      title: `Line ${warnLine.lineNum} notice`,
      detail: warnLine.reason || warnLine.text.trim(),
    });
  }

  // Highlight explicit verification/pass lines if no HTTP status already covered them
  const okLines = analyzedLines.filter(
    (l) => l.status === 'ok' && l.lineNum !== firstNonEmpty?.lineNum
  );
  if (errorLines.length === 0 && okLines.length > 0 && observations.length < 4) {
    const sampleOk = okLines[okLines.length - 1];
    observations.push({
      lineNum: sampleOk.lineNum,
      severity: 'ok',
      title: `Line ${sampleOk.lineNum} verified`,
      detail: sampleOk.reason || sampleOk.text.trim(),
    });
  }

  const headline =
    verdict === 'success'
      ? errorLines.length === 0
        ? `${tag} succeeded (exit 0) — ${analyzedLines.length} lines inspected${hasHtmlDoc ? ' · valid HTML response' : ''}`
        : `${tag} finished (exit 0) with ${errorLines.length} error notice(s)`
      : `${tag} failed (exit ${exitCode}) — ${errorLines.length > 0 ? `${errorLines.length} red error line(s) found (first at L${errorLines[0].lineNum})` : 'check command output'}`;

  return {
    tag,
    verdict,
    headline,
    observations,
    lines: analyzedLines,
  };
}

export interface TerminalContinuousRun {
  id: string;
  command: string;
  executedAt: string;
  exitCode: number;
  analysis: TerminalExecutionAnalysis;
}

/**
 * Classifies whether a terminal command targets the tracked Repository workflow
 * (git, file inspection, repo build/lint/CI commands) vs external HTTP/Test/Anchor/Audit probes.
 */
export function isRepoFocusedTerminalCommand(
  command: string,
  activeRepoName?: string
): boolean {
  const clean = command.trim();
  const lower = clean.toLowerCase();
  if (!lower) return false;

  // Explicit HTTP/network/TLS/anchor probes always belong to the Execution Tag workflow
  const hasExternalUrl = /https?:\/\/[^\s'"]+/i.test(lower);
  const isNetworkOrAuditProbe =
    /^(curl|curl\.exe|invoke-webrequest|iwr|invoke-restmethod|irm|anchor|ssl\s+check|ping|test-connection|jwt\s+decode|security\s+audit)\b/i.test(
      lower
    );
  if (isNetworkOrAuditProbe || (hasExternalUrl && !lower.startsWith('git clone'))) {
    return false;
  }

  // Repository-scoped commands
  if (
    /^(git|ls|dir|cat|head|tail|find|grep|rg|tree|pwd|gh)\b/i.test(lower) ||
    /^(npm\s+run\s+(build|lint|typecheck|dev)|tsc|yarn\s+build|pnpm\s+build)\b/i.test(lower)
  ) {
    return true;
  }

  // If command explicitly references the tracked repo slug or short name (and is not a probe)
  if (activeRepoName) {
    const cleanRepo = activeRepoName.trim().toLowerCase();
    const shortRepo = cleanRepo.split('/').pop() || cleanRepo;
    if (
      (cleanRepo && lower.includes(cleanRepo)) ||
      (shortRepo.length >= 3 && new RegExp(`\\b${shortRepo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(lower))
    ) {
      return true;
    }
  }

  return false;
}

export function formatTerminalAnalysisAsText(analysis: TerminalExecutionAnalysis): string {
  const obsText = analysis.observations
    .map((o) => `- ${o.title}: ${o.detail}`)
    .join('\n');
  const linesText = analysis.lines
    .map(
      (l) =>
        `Line ${l.lineNum}: [${l.status.toUpperCase()}] ${l.text}${
          l.reason ? ` // ${l.reason}` : ''
        }`
    )
    .join('\n');
  return `${analysis.headline}\n\n${obsText}\n\n${linesText}`.trim();
}

