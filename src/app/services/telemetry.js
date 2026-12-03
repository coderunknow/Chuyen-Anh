import { memorySafeStorage, readJson, writeJson } from '../core/state-and-storage.js';

/* ----------------------- diagnostics log (opt-in) ------------------------- */

// A diagnostic log the learner can send to the maintainer, and nothing else.
// Three rules make it defensible rather than a tracker:
//   1. Opt-in. Consent is off by default and stored with the moment it was given;
//      without consent nothing is written at all.
//   2. Local. The log lives in this browser's localStorage and the application
//      makes no network request to send it — the learner downloads the file and
//      sends it themselves. That is why there is no endpoint here to configure.
//   3. Narrow. Events carry a kind, a short machine name and at most six finite
//      counters. Free text is scrubbed of quoted fragments and e-mail addresses
//      and capped, so an answer, a search query or a word studied cannot ride
//      along inside an error message.
export const TELEMETRY_CONTRACT = 1;
export const TELEMETRY_CONSENT_KEY = 'chuyen-anh.telemetry-consent.v1';
export const TELEMETRY_LOG_KEY = 'chuyen-anh.telemetry.v1';
export const TELEMETRY_MAX_EVENTS = 200;
export const TELEMETRY_CONTACT_URL = 'https://github.com/coderunknow/Chuyen-Anh/issues';
// The only address the application ever posts to. It is the project's own
// ingestion function (api/telemetry.js in this repository, deployed on Vercel),
// which validates the report again and stores it in the project's Supabase
// database. No third-party analytics, no cookie, no client-side key.
export const TELEMETRY_ENDPOINT = 'https://chuyen-anh-telemetry.vercel.app/api/telemetry';
export const TELEMETRY_RETENTION_DAYS = 90;
export const TELEMETRY_MAX_SEND_EVENTS = 50;
export const TELEMETRY_REQUEST_TIMEOUT_MS = 12000;
export const TELEMETRY_KINDS = Object.freeze([
  'boot', 'session-start', 'session-end', 'search-open', 'backup', 'exam-practice', 'error', 'settings'
]);

export const TELEMETRY_TOKEN = /^[a-z0-9][a-z0-9._-]{0,39}$/;
// Quoted fragments are where learner text arrives: a JSON.parse error quotes the
// offending snippet and a validation message quotes the field it rejected. Pairing
// quotes is not enough (nested quotes leave the inner text behind), so the note
// keeps only what precedes the first quote — the useful part is the error kind,
// not the content the learner typed.
export const TELEMETRY_QUOTE = /["'`«»“”‘’]/;
export const TELEMETRY_EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
// Secret-shaped strings an error message can quote verbatim (a failed fetch
// prints its own Authorization header, a request error can carry a token in a
// URL). Kept in sync with SECRET_SHAPES in api/telemetry.js, which re-scrubs
// every note server-side. Quoted fragments and e-mail addresses do not catch
// any of these, and a diagnostics note must never become the way a credential
// leaves a device.
export const TELEMETRY_SECRET_SHAPES = [
  // Classic tokens plus GitHub's fine-grained personal access tokens
  // (github_pat_ + 22 + '_' + 59 characters).
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b|\bgithub_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59}\b/g, '…'],
  [/\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/g, '…'],
  // RFC 6750 b64token: 1*( ALPHA / DIGIT / "-" / "." / "_" / "~" / "+" / "/" ) *"=".
  // No minimum length: a short credential is still a credential.
  [/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, '…'],
  // RFC 3986 user-info: everything between '://' and the LAST '@' of the
  // authority is the credential — the WHATWG URL parser treats earlier '@'
  // characters as credential DATA, so stopping at the first '@' would leave
  // the password of https://alice@team:secret@host intact. The scan still
  // stops at '/', '?', '#' and whitespace: user-info sits between the scheme
  // and the authority, so a query or fragment after the host — even one that
  // itself contains an '@' — is not a credential and must reach the log
  // intact (https://api.example.test?contact=alice@localhost keeps its host).
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/?#]*@/gi, '$1…@']
];

export function scrubTelemetryText(value, maxLength = 120) {
  let text = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ');
  // Secret patterns run before the quote split: an apostrophe inside URL
  // user-info (RFC 3986 allows it) would otherwise truncate the text before the
  // '@' is redacted, leaving the password prefix in the note.
  for (const [pattern, replacement] of TELEMETRY_SECRET_SHAPES) text = text.replace(pattern, replacement);
  text = text.split(TELEMETRY_QUOTE)[0];
  text = text.replace(TELEMETRY_EMAIL, '…').replace(/\s+/g, ' ').trim();
  const cap = Number.isFinite(Number(maxLength)) && Number(maxLength) > 0 ? Math.floor(Number(maxLength)) : 120;
  return text.length > cap ? `${text.slice(0, cap - 1)}…` : text;
}

export function sanitizeTelemetryConsent(value) {
  const source = value && typeof value === 'object' ? value : {};
  const decided = typeof source.decidedAt === 'string' && Number.isFinite(Date.parse(source.decidedAt))
    ? new Date(Date.parse(source.decidedAt)).toISOString() : null;
  // An "enabled" flag with no recorded decision is not consent.
  return { contract: TELEMETRY_CONTRACT, enabled: source.enabled === true && decided !== null, decidedAt: decided };
}

export function loadTelemetryConsent(storage = memorySafeStorage()) {
  const raw = readJson(storage, TELEMETRY_CONSENT_KEY, null);
  return sanitizeTelemetryConsent(raw);
}

export function saveTelemetryConsent(consent, storage = memorySafeStorage()) {
  const clean = sanitizeTelemetryConsent(consent);
  return writeJson(storage, TELEMETRY_CONSENT_KEY, clean);
}

export function telemetryConsentDecision(enabled, at = new Date().toISOString()) {
  return sanitizeTelemetryConsent({ enabled, decidedAt: at });
}

export function sanitizeTelemetryEvent(value) {
  if (!value || typeof value !== 'object') return null;
  const kind = String(value.kind ?? '');
  if (!TELEMETRY_KINDS.includes(kind)) return null;
  const at = typeof value.at === 'string' && Number.isFinite(Date.parse(value.at))
    ? new Date(Date.parse(value.at)).toISOString() : null;
  if (!at) return null;
  const event = { at, kind };
  if (TELEMETRY_TOKEN.test(String(value.name ?? ''))) event.name = String(value.name);
  const counters = value.counters && typeof value.counters === 'object' && !Array.isArray(value.counters)
    ? Object.entries(value.counters) : [];
  const kept = {};
  for (const [key, raw] of counters) {
    if (!TELEMETRY_TOKEN.test(key)) continue;
    const number = Number(raw);
    if (!Number.isFinite(number) || Math.abs(number) > 1e9) continue;
    kept[key] = Math.round(number * 100) / 100;
    if (Object.keys(kept).length >= 6) break;
  }
  if (Object.keys(kept).length) event.counters = kept;
  const note = scrubTelemetryText(value.note);
  if (note) event.note = note;
  return event;
}

export function appendTelemetryEvent(log, event, limit = TELEMETRY_MAX_EVENTS) {
  const clean = sanitizeTelemetryEvent(event);
  if (!clean) return Array.isArray(log) ? log.slice() : [];
  const cap = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : TELEMETRY_MAX_EVENTS;
  return [...(Array.isArray(log) ? log : []), clean].slice(-cap);
}

export function loadTelemetryLog(storage = memorySafeStorage()) {
  const parsed = readJson(storage, TELEMETRY_LOG_KEY, []);
  return Array.isArray(parsed) ? parsed.map(sanitizeTelemetryEvent).filter(Boolean).slice(-TELEMETRY_MAX_EVENTS) : [];
}

export function saveTelemetryLog(log, storage = memorySafeStorage()) {
  return writeJson(storage, TELEMETRY_LOG_KEY, Array.isArray(log) ? log.slice(-TELEMETRY_MAX_EVENTS) : []);
}

export function clearTelemetryLog(storage = memorySafeStorage()) {
  return removeStored(storage, TELEMETRY_LOG_KEY);
}

export function removeStored(storage, key) {
  if (!storage) return false;
  try { storage.removeItem(key); return true; } catch { return false; }
}

// A report is the only thing the learner sends, so its shape is fixed here: the
// version, the consent decision, a coarse environment bucket and the events.
// Exact viewport width, user agent, device id, timezone and any learner content
// are deliberately absent, and the file says so.
export function buildTelemetryReport({ log = [], consent = null, appVersion = '', environment = {}, generatedAt = new Date().toISOString() } = {}) {
  const cleanConsent = sanitizeTelemetryConsent(consent);
  const events = (Array.isArray(log) ? log : []).map(sanitizeTelemetryEvent).filter(Boolean).slice(-TELEMETRY_MAX_EVENTS);
  const env = {};
  if (['vi', 'en'].includes(environment.language)) env.language = environment.language;
  if (['system', 'light', 'dark'].includes(environment.theme)) env.theme = environment.theme;
  const width = Number(environment.viewportWidth);
  if (Number.isFinite(width) && width > 0) env.viewport = width < 480 ? 'mobile' : width < 900 ? 'tablet' : 'desktop';
  if (typeof environment.reducedMotion === 'boolean') env.reducedMotion = environment.reducedMotion;
  if (['classic', 'modern'].includes(environment.interface)) env.interface = environment.interface;
  return {
    contract: TELEMETRY_CONTRACT,
    product: 'Chuyen-Anh',
    appVersion: scrubTelemetryText(appVersion, 40),
    generatedAt: typeof generatedAt === 'string' && Number.isFinite(Date.parse(generatedAt))
      ? new Date(Date.parse(generatedAt)).toISOString() : new Date().toISOString(),
    consent: { enabled: cleanConsent.enabled, decidedAt: cleanConsent.decidedAt },
    environment: env,
    eventCount: events.length,
    events,
    notCollected: [
      'answers or grades typed by the learner',
      'search queries',
      'vocabulary words studied',
      'backup file contents',
      'user agent, device identifiers, timezone or IP address',
      'exact viewport size'
    ]
  };
}

export function telemetryReportFilename(generatedAt = new Date().toISOString()) {
  const parsed = Number.isFinite(Date.parse(generatedAt)) ? new Date(Date.parse(generatedAt)) : new Date();
  return `chuyen-anh-diagnostics-${parsed.toISOString().slice(0, 10)}.json`;
}

// A report may be offered when the learner has opted in and something has been
// recorded. Transmission itself is still a separate, explicit action.
export function canSendTelemetry(consent, log) {
  return sanitizeTelemetryConsent(consent).enabled === true && Array.isArray(log) && log.length > 0;
}

// The request body is a strict subset of the downloadable report: no consent
// record, no generated timestamp, no free-text explanation. Only what the
// endpoint accepts and the database stores.
export function buildTelemetryRequest({ log = [], appVersion = '', environment = {} } = {}) {
  const report = buildTelemetryReport({ log, appVersion, environment });
  return {
    contract: TELEMETRY_CONTRACT,
    appVersion: report.appVersion,
    environment: report.environment,
    events: report.events.slice(-TELEMETRY_MAX_SEND_EVENTS)
  };
}

// One POST, with a timeout, that reports a machine reason instead of throwing:
// the caller shows a sentence and keeps the local log either way. Nothing here
// retries, so a learner cannot be turned into a retry loop.
export async function sendTelemetryReport(request, {
  fetchImpl = null,
  endpoint = TELEMETRY_ENDPOINT,
  timeoutMs = TELEMETRY_REQUEST_TIMEOUT_MS
} = {}) {
  const body = request && typeof request === 'object' ? request : null;
  const events = Array.isArray(body?.events) ? body.events : [];
  if (!body || events.length === 0) return { ok: false, status: 0, error: 'empty-report' };
  const transport = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (typeof transport !== 'function') return { ok: false, status: 0, error: 'unsupported' };
  const limit = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) >= 1000
    ? Math.min(Number(timeoutMs), 60000)
    : TELEMETRY_REQUEST_TIMEOUT_MS;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), limit) : null;
  try {
    const response = await transport(endpoint, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined
    });
    const status = Number(response?.status) || 0;
    if (status >= 200 && status < 300) return { ok: true, status, error: null };
    if (status === 429) return { ok: false, status, error: 'rate-limited' };
    if (status === 400 || status === 403 || status === 413 || status === 415) {
      return { ok: false, status, error: 'rejected' };
    }
    return { ok: false, status, error: 'unavailable' };
  } catch (error) {
    // A blocked request, a DNS failure and an aborted request are all "did not
    // arrive"; the learner gets the same sentence plus the local file fallback.
    return { ok: false, status: 0, error: error?.name === 'AbortError' ? 'timeout' : 'offline' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// What the learner is told after a failed send, per machine reason.
export function telemetrySendMessage(result) {
  const reason = result && typeof result === 'object' ? result.error : null;
  if (result?.ok === true) return 'Đã gửi chẩn đoán. Cảm ơn bạn.';
  if (reason === 'rate-limited') return 'Máy chủ đang giới hạn tần suất. Thử lại sau 10 phút.';
  if (reason === 'rejected') return 'Máy chủ từ chối gói tin này. Nhật ký vẫn còn trên thiết bị.';
  if (reason === 'timeout') return 'Hết thời gian chờ. Nhật ký vẫn còn trên thiết bị.';
  if (reason === 'offline') return 'Không kết nối được máy chủ. Nhật ký vẫn còn trên thiết bị.';
  if (reason === 'empty-report') return 'Chưa có mục nào để gửi.';
  return 'Máy chủ tạm thời không khả dụng. Nhật ký vẫn còn trên thiết bị.';
}
