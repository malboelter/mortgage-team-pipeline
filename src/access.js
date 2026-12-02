/**
 * Team membership + Arive stage → dashboard tab mapping.
 * The team (loan officer / assistant / processor emails) comes from config: see team.js.
 */

import { TEAM } from './team.js';

/** Valid manual board_tab values (and auto-derived tabs except referrals). */
export const BOARD_TABS = [
  'applications',
  'hold',
  'refi',
  'preapprovals',
  'construction',
  'loan_setup',
  'in_process',
  'closed',
  'dead',
];

export const BOARD_TAB_LABELS = {
  applications: 'Applications Sent',
  hold: 'Hold',
  refi: 'Refi Opportunities',
  preapprovals: 'Pre-Approvals',
  construction: 'Construction Loan',
  loan_setup: 'Loan Setup',
  in_process: 'Loans In Process',
  closed: 'Closed Loans',
  dead: 'Dead',
  referrals: 'Referral Partners',
};

export const TAB_STAGES = {
  applications: ['APPLICATION_INTAKE', 'QUALIFICATION'],
  preapprovals: ['PREAPPROVED'],
  loan_setup: ['LOAN_SETUP'],
  in_process: [
    'DISCLOSURE_SENT',
    'UNDERWRITING_SUBMITTED',
    'APPROVED_WITH_CONDITION',
    'RE_SUBMITTAL',
    'CLEAR_TO_CLOSE',
    'DOCS_OUT',
    'DOCS_SIGNED',
    'SUSPENDED',
  ],
  closed: ['LOAN_FUNDED', 'BROKER_CHECK_RECEIVED', 'COMMISSION_PAID'],
};

const STAGE_TO_TAB = (() => {
  const m = Object.create(null);
  for (const [tab, stages] of Object.entries(TAB_STAGES)) {
    for (const s of stages) m[s] = tab;
  }
  return m;
})();

export function normEmail(v) {
  return String(v || '')
    .trim()
    .toLowerCase();
}

/** True when LO + LOA + Processor emails all match the team (case-insensitive). */
export function isTeamMatch(loEmail, loaEmail, processorEmail) {
  return (
    normEmail(loEmail) === TEAM.lo.email &&
    normEmail(loaEmail) === TEAM.loa.email &&
    normEmail(processorEmail) === TEAM.processor.email
  );
}

/** True when a voucher (or display) loan officer is the team's LO: team LO email, first name or full name. */
export function isTeamLoanOfficer(value) {
  const s = String(value || '').trim().toLowerCase();
  if (!s) return false;
  if (normEmail(s) === TEAM.lo.email) return true;
  const first = TEAM.lo.first.toLowerCase();
  return !!first && (s === TEAM.lo.name.toLowerCase() || s.split(/\s+/)[0] === first);
}

/** Map Arive stage code → tab key. Unknown stages fall under applications. */
export function stageToTab(stage) {
  const s = String(stage || '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '_');
  if (!s) return 'applications';
  // Arive has used LOAN_SETUP plus suffixed/close variants over time.
  if (s === 'LOAN_SETUP' || s.startsWith('LOAN_SETUP_')) return 'loan_setup';
  return STAGE_TO_TAB[s] || 'applications';
}

/**
 * Effective board tab: manual board_tab overrides Arive stage mapping.
 * Hold / Refi / Dead / Construction are manual-only (webhook never sets them).
 */
export function effectiveBoardTab(loan) {
  const manual = String(loan?.board_tab || '')
    .trim()
    .toLowerCase();
  if (manual && BOARD_TABS.includes(manual)) return manual;
  return stageToTab(loan?.stage);
}

export function isValidBoardTab(tab) {
  const t = String(tab || '')
    .trim()
    .toLowerCase();
  return BOARD_TABS.includes(t);
}

export function stagesForTab(tab) {
  const key = String(tab || '').toLowerCase();
  if (key === 'referrals' || key === 'hold' || key === 'refi' || key === 'dead' || key === 'construction') return [];
  return TAB_STAGES[key] || null;
}

/** Pretty Title Case for stage codes (APPLICATION_INTAKE → Application Intake). */
export function titleCaseStage(stage) {
  const raw = String(stage || '').trim();
  if (!raw) return '—';
  return raw
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Format ISO / YYYY-MM-DD / datetime → MM-DD-YYYY. */
export function formatDateMDY(value) {
  if (value == null || value === '') return '—';
  const s = String(value).trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[2]}-${m[3]}-${m[1]}`;
  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) {
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const yyyy = d.getFullYear();
    return `${mm}-${dd}-${yyyy}`;
  }
  return s;
}

export function formatMoney(n) {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—';
  const v = Number(n);
  return v.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  });
}

/** Pipeline flow columns (manual pipeline_stage values). Underwriting merged into processing_underwriting. */
export const PIPELINE_STAGES = [
  { key: 'first_contact', label: 'First Contact', n: 1 },
  { key: 'warm_handoff', label: 'Warm Handoff', n: 2 },
  { key: 'application', label: 'Application', n: 3 },
  { key: 'documents', label: 'Documents', n: 4 },
  { key: 'approval', label: 'Approval', n: 5 },
  { key: 'rate_lock', label: 'Rate Lock', n: 6 },
  { key: 'disclosed', label: 'Disclosed', n: 7 },
  { key: 'processing_underwriting', label: 'Processing / Underwriting', n: 8 },
  { key: 'closing', label: 'Closing', n: 9 },
];

export const PIPELINE_STAGE_KEYS = PIPELINE_STAGES.map((s) => s.key);

export function isValidPipelineStage(v) {
  if (v == null || v === '') return true; // null/empty = Auto
  return PIPELINE_STAGE_KEYS.includes(String(v).trim().toLowerCase());
}

/** Near-closing Arive stages → Pipeline Closing (not already funded). */
export const NEAR_CLOSING_STAGES = ['CLEAR_TO_CLOSE', 'DOCS_OUT', 'DOCS_SIGNED'];

/** Already funded / closed — stay off the Pipeline stage flow (Closed tab / Past Clients). */
export const FUNDED_STAGES = ['LOAN_FUNDED', 'BROKER_CHECK_RECEIVED', 'COMMISSION_PAID'];

/**
 * True when estimated_funding_date is today or within the next `withinDays` days (CT calendar).
 */
export function hasUpcomingClosingDate(fundingDate, withinDays = 45) {
  if (!fundingDate) return false;
  const raw = String(fundingDate).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) return false;
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const d = String(today.getDate()).padStart(2, '0');
  const todayKey = `${y}-${m}-${d}`;
  if (raw < todayKey) return false; // already past
  const end = new Date(today.getTime() + withinDays * 86400000);
  const ey = end.getFullYear();
  const em = String(end.getMonth() + 1).padStart(2, '0');
  const ed = String(end.getDate()).padStart(2, '0');
  return raw <= `${ey}-${em}-${ed}`;
}

/**
 * Auto-map Pipeline board effective tab (+ Arive stage + optional funding date) → Pipeline stage key.
 * Returns null when the loan is off the main flow (hold/refi/dead/already closed).
 * Closing = near-closing stage OR upcoming funding date — never already-funded closed loans.
 */
export function autoPipelineStage(effectiveTab, ariveStage, fundingDate) {
  const tab = String(effectiveTab || '').trim().toLowerCase();
  const stage = String(ariveStage || '').trim().toUpperCase().replace(/\s+/g, '_');

  // Off the Pipeline flow entirely
  if (tab === 'hold' || tab === 'refi' || tab === 'dead') return null;
  if (tab === 'closed' || FUNDED_STAGES.includes(stage)) return null;

  // Closing: about to close only
  if (NEAR_CLOSING_STAGES.includes(stage)) return 'closing';
  if (hasUpcomingClosingDate(fundingDate) && tab === 'in_process') return 'closing';

  if (tab === 'applications' || stage === 'APPLICATION_INTAKE' || stage === 'QUALIFICATION') {
    return 'application';
  }
  if (tab === 'preapprovals' || stage === 'PREAPPROVED') return 'approval';
  if (tab === 'construction') return 'documents';
  if (tab === 'loan_setup' || (stage && stage.indexOf('LOAN_SETUP') === 0)) return 'documents';
  if (tab === 'in_process') return 'processing_underwriting';
  if (['DISCLOSURE_SENT','UNDERWRITING_SUBMITTED','APPROVED_WITH_CONDITION','RE_SUBMITTAL','SUSPENDED'].includes(stage)) {
    return 'processing_underwriting';
  }
  return 'application';
}

export function effectivePipelineStage(pipelineStage, effectiveTab, ariveStage, fundingDate) {
  const manual = pipelineStage != null && String(pipelineStage).trim() !== ''
    ? String(pipelineStage).trim().toLowerCase()
    : null;
  if (manual === 'underwriting' || manual === 'processing_handoff') {
    return 'processing_underwriting'; // legacy merge
  }
  if (manual && PIPELINE_STAGE_KEYS.includes(manual)) return manual;
  return autoPipelineStage(effectiveTab, ariveStage, fundingDate);
}
