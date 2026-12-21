const WORKSPACE_LEAK_RE = new RegExp(
  [
    'drive[.]google[.]com',
    'docs[.]google[.]com',
    'googledrive[:][/][/]',
    'workspace[_]drive[_]folder[_]id',
    'evidence[_]scans[_]folder[_]id',
    'scan[_]evidence[_]drive[_]id',
    '\\bDrive\\s+ID\\b',
    '[/]working[_]dir[/]',
    '[/]home[/]spark[/]',
    '\\bwt-agent-\\d+\\b',
    '\\bc_[0-9a-f]{12,}\\b',
  ].join('|'),
  'i'
);
const RAW_GDRIVE_ID_RE =
  /(?<![A-Za-z0-9_/-])(?:1[A-Za-z0-9_-]{27,49}|0B[A-Za-z0-9_-]{26,48})(?![A-Za-z0-9_/-])/g;

export function findWorkspaceOrDriveLeak(text) {
  const m = String(text ?? '').match(WORKSPACE_LEAK_RE);
  if (m) return m[0];
  for (const gm of String(text ?? '').matchAll(RAW_GDRIVE_ID_RE)) {
    const tok = gm[0];
    if (/[A-Z]/.test(tok) && /[a-z]/.test(tok) && /\d/.test(tok)) {
      return tok;
    }
  }
  return null;
}
