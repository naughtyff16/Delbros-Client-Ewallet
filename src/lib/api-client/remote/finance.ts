// Remote (real backend) implementations — area: finance (invoices, SOA, hire coverage, e-wallet, top-ups, cash bonds). See ./types.ts.
//
// The portal screens were written against the in-browser mock, so each method below returns the mock's shape:
//  - billing.invoices → GET /portal/invoices?view=all (every invoice with lines, receipts, credit memos, proof of payment, disputes)
//  - credit.soa       → GET /portal/soa (whole history; the page cuts the period itself), lines carry the running balance
//  - ewallet.ledger   → GET /portal/ewallet?all=1 + /portal/topups + /portal/cash-bonds (cash bond ledger rebuilt here)
//  - removed client actions (acknowledge, proof of payment, dispute, bond withdrawal) are not overridden: the mock answers NOT_AVAILABLE
//  - files            → the picked file is uploaded first (POST /files → PUT /files/:id/content) and its fileId sent with the form
import { ApiError } from '../core';
import { SOA_SCOPE_NOTE, emptyAging, round2 } from '../../shared';
import { get, post, uploadFile, type UploadPurpose } from './http';
import type { Api, Overrides } from './types';

type R<N extends keyof Api, K extends keyof Api[N]> = Api[N][K] extends (...a: never[]) => infer T ? Awaited<T> : never;
type Row = Record<string, unknown>;

/** 'YYYY-MM-DD' (Manila business date) → an instant on that Manila day, so date formatting and sorting match the mock. */
const dayIso = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v}T12:00:00+08:00` : (v as string | undefined) ?? undefined);
const n = (v: unknown) => (v === null || v === undefined || v === '' ? 0 : Number(v));
const b = (v: unknown) => v === true || v === 1 || v === '1';

/** Backend field names → the names the screens show errors under. */
function renameFields<T>(p: Promise<T>, map: Record<string, string>): Promise<T> {
  return p.catch((e: unknown) => {
    if (e instanceof ApiError && e.fields) {
      const fields: Record<string, string> = {};
      for (const [k, v] of Object.entries(e.fields)) fields[map[k] ?? k] = v;
      throw new ApiError(e.code, e.message, e.status, fields, e.details);
    }
    throw e;
  });
}
const upload = (name: string | undefined, purpose: UploadPurpose, field: string) => renameFields(uploadFile(name, purpose), { file: field });

// ── Invoices ─────────────────────────────────────────────────────────────────────────────────
async function invoices(f: { client?: string; status?: string; q?: string; chassis?: string; billType?: string; branch?: string; from?: string; to?: string } = {}) {
  const { items } = await get<{ items: Row[] }>('/portal/invoices', { view: 'all' });
  const rows = items.map((i) => ({
    ...i,
    dueDate: (i.dueDate as string | null) ?? '', issuedAt: (i.issuedAt as string | null) ?? dayIso(i.invoiceDate),
    subtotal: n(i.subtotal), vat: n(i.vat), total: n(i.total), amountPaid: n(i.amountPaid), credited: n(i.credited), balance: n(i.balance),
    daysOverdue: n(i.daysOverdue), daysToHold: i.daysToHold == null ? undefined : n(i.daysToHold), pendingClearance: n(i.pendingClearance),
    hasHeld: b(i.hasHeld), isLease: b(i.isLease),
    acknowledgedAt: i.acknowledgedAt ?? undefined, acknowledgedBy: i.acknowledgedBy ?? undefined, acknowledgedVia: i.acknowledgedVia ?? undefined, cancelReason: i.cancelReason ?? undefined,
    lines: ((i.lines as Row[]) ?? []).map((l) => ({ ...l, from: l.from ?? undefined, to: l.to ?? undefined, chassisNo: l.chassisNo ?? undefined, amount: n(l.amount), held: b(l.held) })),
    payments: ((i.payments as Row[]) ?? []).map((p) => ({ ...p, fromPr: p.fromPr ?? undefined, amount: n(p.amount), counted: b(p.counted) })),
    credits: (i.credits as Row[]) ?? [], advices: (i.advices as Row[]) ?? [], disputes: (i.disputes as Row[]) ?? [],
  })) as unknown as R<'billing', 'invoices'>;
  const like = (s: unknown, q: string) => String(s ?? '').toLowerCase().includes(q.toLowerCase());
  return rows.filter((i) => (!f.client || i.clientCode === f.client)
    && (!f.status || (f.status === 'Held' ? i.hasHeld : i.payment === f.status || i.status === f.status))
    && (!f.chassis || i.lines.some((l) => like(l.chassisNo, f.chassis!)))
    && (!f.billType || i.billType === f.billType) && (!f.branch || i.branchCode === f.branch)
    && (!f.from || i.invoiceDate >= f.from) && (!f.to || i.invoiceDate <= f.to)
    && (!f.q || like(`${i.invoiceNo} ${i.clientName}`, f.q))) as R<'billing', 'invoices'>;
}

// ── Statement of account ─────────────────────────────────────────────────────────────────────
async function soa(code: string) {
  const r = await get<{ header: Row; rows: Row[]; notOnStatement: Row[]; awaitingClearance: Row[] }>('/portal/soa');
  const h = r.header ?? {};
  if (code && h.clientCode && h.clientCode !== code) throw new ApiError('NOT_FOUND', 'Not found', 404);
  const lines = (r.rows ?? []).map((x) => ({ date: dayIso(x.date)!, docType: x.docType as string, docNo: x.docNo as string, due: (x.due as string | null) ?? undefined,
    debit: n(x.debit), credit: n(x.credit), ref: (x.ref as string | null) ?? undefined, balance: round2(n(x.runningBalance)) }));
  const aging = { ...emptyAging(), ...((h.aging as Record<string, number> | null) ?? {}) };
  return {
    soaNo: (h.soaNo as string | null) ?? 'Not yet issued', asOf: new Date().toISOString(), lines,
    client: { clientCode: h.clientCode, clientName: h.clientName ?? h.billingName, billingName: h.billingName, billingCycle: h.billingCycle ?? 'Weekly',
      address1: h.address1 ?? '', address2: h.address2 ?? undefined, city: h.city ?? undefined, zipCode: h.zipCode ?? undefined, country: h.country ?? 'PHILIPPINES', tin: h.tin ?? undefined },
    aging: Object.fromEntries(Object.entries(aging).map(([k, v]) => [k, n(v)])),
    ewallet: undefined, cashBond: 0, stage: 'None', contracts: (h.contracts as string[] | null) ?? [], sends: [], acknowledgedAt: undefined, nextActionDue: undefined, preparedBy: undefined,
    company: { address: '', tin: '', permit: '', payeeBank: '', ...((h.company as Row | null) ?? {}) },
    contactEmail: '',
    notOnStatement: {
      unsettledDebitMemos: (r.notOnStatement ?? []).map((m) => ({ memoNo: m.memoNo, amount: n(m.amount), reason: m.reason, createdAt: m.createdAt })),
      ewalletBalance: h.ewalletBalance == null ? undefined : n(h.ewalletBalance), ewalletDeductions: n(h.ewalletDeductions),
    },
    // Extra (not in the mock): provisional receipts awaiting Treasury clearance and the backend's period totals.
    awaitingClearance: r.awaitingClearance ?? [], scopeNote: h.scopeNote,
  } as unknown as R<'credit', 'soa'>;
}

async function emailSoa(f: { from?: string; to?: string; copyBilling?: boolean } = {}) {
  const r = await post<{ soaNo: string; recipients: Row[]; notOnStatement: Row[] }>('/portal/soa/email', { from: f.from, to: f.to, copyBilling: !!f.copyBilling });
  return { soaNo: r.soaNo, at: new Date().toISOString(), period: { from: f.from, to: f.to },
    recipients: (r.recipients ?? []).map((x) => ({ to: (x.to as string) ?? (x.recipient as string), status: (x.status as string) ?? 'Queued' })),
    scope: SOA_SCOPE_NOTE, notOnStatement: (r.notOnStatement ?? []).map((m) => ({ memoNo: m.memoNo, amount: n(m.amount) })) } as unknown as R<'portal', 'emailSoa'>;
}

async function hireCoverage() {
  const { items } = await get<{ items: Row[] }>('/portal/hire-coverage');
  return items.map((x) => ({ ...x, gateIn: x.gateIn ?? undefined, inDay: x.inDay ?? undefined, cutOff: (x.cutOff as string | null) ?? '',
    billableToCutOff: n(x.billableToCutOff), invoicedDays: n(x.invoicedDays), accruingDays: n(x.accruingDays),
    invoices: (x.invoices as string[] | null) ?? [], missingDays: (x.missingDays as string[] | null) ?? [], billedTwiceDays: (x.billedTwiceDays as string[] | null) ?? [] })) as unknown as R<'portal', 'hireCoverage'>;
}

// ── Cash bonds ───────────────────────────────────────────────────────────────────────────────
// Client view (Document 1 §2.2 / §2.3, decisions Q01 / C02): the bond is Held or Applied — no refund computation, no withdrawal request.
const loadBonds = () => get<{ items?: Row[]; bonds?: Row[] }>('/portal/cash-bonds');
const opt = (v: unknown) => (v === null ? undefined : v);

function mapBonds(r: { items?: Row[]; bonds?: Row[] }) {
  return (r.items ?? r.bonds ?? []).map((bd) => {
    const o = (bd.outcome as Row | null) ?? null;
    return {
      id: bd.id as string, contractNo: opt(bd.contractNo) as string | undefined, amount: n(bd.amount), dateReceived: bd.dateReceived as string, receiptRef: bd.receiptRef as string,
      paymentMethod: opt(bd.paymentMethod), status: bd.status as string, contract: opt(bd.contract),
      outcome: o ? { kind: o.kind as string, at: o.at as string, amount: n(o.amount), reference: opt(o.reference) as string | undefined, toContractNo: opt(o.toContractNo) } : undefined,
    };
  });
}

async function cashBonds() { return mapBonds(await loadBonds()) as unknown as R<'portal', 'cashBonds'>; }

/** Cash bond ledger entries for the client: received, then applied / transferred when the contract ended. */
function bondLedger(bonds: ReturnType<typeof mapBonds>) {
  const entries = bonds.flatMap((bd) => [
    { id: `${bd.id}-R`, at: new Date(dayIso(bd.dateReceived)!).toISOString(), entry: 'Bond received', amount: bd.amount, reference: bd.receiptRef, contractNo: bd.contractNo, status: bd.status },
    ...(bd.outcome ? [{ id: `${bd.id}-O`, at: bd.outcome.at, entry: bd.outcome.kind === 'Transferred' ? 'Bond transferred' : bd.outcome.kind === 'Forfeited' ? 'Bond forfeited' : 'Bond applied',
      amount: -bd.outcome.amount, reference: bd.outcome.reference ?? '', contractNo: bd.contractNo, status: bd.status }]
      : bd.status === 'Applied' ? [{ id: `${bd.id}-A`, at: new Date().toISOString(), entry: 'Bond applied', amount: -bd.amount, reference: bd.receiptRef, contractNo: bd.contractNo, status: bd.status }] : []),
  ]).sort((x, y) => String(x.at).localeCompare(String(y.at)));
  let run = 0;
  return entries.map((e) => { run = round2(run + e.amount); return { ...e, balanceAfter: run }; });
}

// ── E-wallet ─────────────────────────────────────────────────────────────────────────────────
const mapTopup = (t: Row, code: string) => ({ ...t, clientCode: code, amount: n(t.amount), sendingBank: t.sendingBank ?? undefined, remarks: t.remarks ?? undefined,
  resubmitOf: t.resubmitOf ?? undefined, checkNo: t.checkNo ?? undefined, checkDate: t.checkDate ?? undefined, checkBank: t.checkBank ?? undefined,
  rejectReason: t.rejectReason ?? undefined, rejectedAt: t.rejectedAt ?? undefined, confirmedAt: t.confirmedAt ?? undefined, postedAt: t.postedAt ?? undefined,
  receiptNo: t.receiptNo ?? undefined, txnId: t.txnId ?? undefined, notified: (t.notified as Row[] | undefined) ?? [] });

async function ledger(code: string) {
  const [led, tops, bonds] = await Promise.all([
    get<{ wallet: Row; items: Row[] }>('/portal/ewallet', { all: 1 }),
    get<{ items: Row[] }>('/portal/topups'),
    loadBonds(),
  ]);
  const w = led.wallet ?? {};
  const wallet = w.balance == null ? null : { clientCode: (w.clientCode as string) ?? code, balance: n(w.balance), minimumBalance: n(w.minimumBalance), createdAt: '',
    state: w.state, healthyFrom: w.healthyFrom == null ? undefined : n(w.healthyFrom), lowBalanceReminders: (w.lowBalanceReminders as Row[] | null) ?? [] };
  const mapped = mapBonds(bonds);
  const txns = (led.items ?? []).map((t) => ({ ...t, clientCode: code, amount: n(t.amount), balanceAfter: n(t.balanceAfter), referenceId: t.referenceId ?? undefined,
    receiptNo: t.receiptNo ?? undefined, reason: t.reason ?? undefined, reversesId: t.reversesId ?? undefined, reversedById: t.reversedById ?? undefined,
    debitMemoNo: t.debitMemoNo ?? undefined, creditMemoNo: t.creditMemoNo ?? undefined, correctedByMemoNo: t.correctedByMemoNo ?? undefined,
    corrects: t.corrects ?? undefined, debitMemoFor: t.debitMemoFor ?? undefined, by: '', agingSyncedAt: t.type === 'Replenishment' ? undefined : t.at }));
  return {
    wallet, clientName: undefined, clientStatus: undefined, allowRescue: false, txns, topups: (tops.items ?? []).map((t) => mapTopup(t, code)), payeeBank: '',
    bond: { held: round2(mapped.filter((x) => x.status === 'Held').reduce((a, x) => a + x.amount, 0)), entries: bondLedger(mapped) },
    lastAgingSync: txns.find((t) => t.agingSyncedAt)?.agingSyncedAt, notifications: [],
  } as unknown as R<'ewallet', 'ledger'>;
}

async function requestTopup(f: { amount: number; transferDate: string; method: string; sendingBank?: string; reference: string; proofFileName: string; proofSizeMb?: number; remarks?: string; resubmitOf?: string; checkNo?: string; checkDate?: string; checkBank?: string }) {
  const proofFileId = await upload(f.proofFileName, 'TOPUP_PROOF', 'proofFileName');
  const r = await renameFields(post<Row>('/portal/topups', { amount: f.amount, transferDate: f.transferDate, method: f.method, sendingBank: f.sendingBank, reference: f.reference,
    proofFileId, remarks: f.remarks, resubmitOf: f.resubmitOf, checkNo: f.checkNo, checkDate: f.checkDate, checkBank: f.checkBank }), { proofFile: 'proofFileName', proofFileId: 'proofFileName' });
  return { ...mapTopup({ sendingBank: f.sendingBank, remarks: f.remarks, checkNo: f.checkNo, checkDate: f.checkDate, checkBank: f.checkBank, ...r }, ''), proofFileName: f.proofFileName } as unknown as R<'ewallet', 'requestTopup'>;
}

export const overrides: Overrides = {
  billing: { invoices },
  credit: { soa },
  ewallet: { ledger, requestTopup },
  portal: { emailSoa, hireCoverage, cashBonds },
};
