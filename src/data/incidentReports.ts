export type IncidentIssueCategory = 'repository' | 'app_endpoint' | 'security_audit';

export interface IncidentWorkflowReport {
  ticketId: string;
  issueType?: IncidentIssueCategory;
  targetUrl?: string;
  httpMethod?: string;
  severity?: 'Critical' | 'High' | 'Medium' | 'Low';
  securityProtocol?: string;
  verificationCommand?: string;
  repo: string;
  branch: string;
  filePath: string;
  lineNumber: number;
  summary: string;
  stackTrace: string;
  status: 'Investigating' | 'Testing Fix' | 'PR Merged & Deployed' | 'Mitigated & Verified';
  timestamp: string;
  reportedAtIso?: string;
  mergedAtIso?: string;
  architectureBreakdown: {
    serviceLayer: string;
    runtime: string;
    blastRadius: string;
    rootCause: string;
  };
  implementedFix: {
    file: string;
    diff: string;
    author: string;
  };
  systemLogsReport: Array<{
    time: string;
    level: 'INFO' | 'WARN' | 'ERROR' | 'SUCCESS';
    event: string;
    details: string;
  }>;
}

export function isIncidentResolvedStatus(status: string): boolean {
  return (
    status.includes('Merged') ||
    status.includes('Mitigated') ||
    status.includes('Verified') ||
    status.includes('Resolved')
  );
}

export function getIncidentCategoryLabel(issueType?: IncidentIssueCategory): string {
  if (issueType === 'app_endpoint') return 'Tested App';
  if (issueType === 'security_audit') return 'Security Audit';
  return 'Repository';
}

export function getIncidentTargetLabel(
  report: Pick<
    IncidentWorkflowReport,
    'issueType' | 'targetUrl' | 'repo' | 'filePath' | 'lineNumber' | 'httpMethod' | 'severity'
  >
): string {
  if (report.issueType === 'app_endpoint') {
    const methodPrefix = report.httpMethod ? `${report.httpMethod} ` : '';
    const fallbackTarget = report.filePath?.startsWith('/')
      ? `${report.repo}${report.filePath}`
      : `${report.repo}/${report.filePath}`;
    return `${methodPrefix}${report.targetUrl || fallbackTarget}`;
  }
  if (report.issueType === 'security_audit') {
    const sevPrefix = report.severity ? `[${report.severity}] ` : '';
    return `${sevPrefix}${report.targetUrl || report.repo}`;
  }
  return `${report.repo}/${report.filePath}:L${report.lineNumber}`;
}

