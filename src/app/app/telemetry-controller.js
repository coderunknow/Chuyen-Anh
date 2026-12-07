// Telemetry consent, the bounded local log, and the diagnostics report.
//
// Recording is opt-in: nothing is written unless consent is on, and turning consent off
// erases the log. The module reads and writes its values through `state`, the accessors over
// createApp's live bindings. It never sends anything: the report is only built here.
import { APP_VERSION } from '../core/constants.js';
import { appendTelemetryEvent, buildTelemetryReport, clearTelemetryLog, loadTelemetryLog, saveTelemetryConsent, saveTelemetryLog, telemetryConsentDecision } from '../services/telemetry.js';

export function createTelemetryController({ state, storage }) {
  function recordTelemetry(kind, name, counters = null, note = '') {
    if (!state.telemetryConsent.enabled) return;
    state.telemetryLog = appendTelemetryEvent(state.telemetryLog, { at: new Date().toISOString(), kind, name, counters, note });
    saveTelemetryLog(state.telemetryLog, storage);
  }

  // Turning the switch off is a withdrawal of consent, so it erases what was
  // recorded instead of leaving the log behind under a "disabled" flag.
  function setTelemetryConsent(enabled) {
    const at = new Date().toISOString();
    const next = telemetryConsentDecision(enabled, at);
    if (!saveTelemetryConsent(next, storage)) return false;
    state.telemetryConsent = next;
    if (!enabled) {
      state.telemetryLog = [];
      clearTelemetryLog(storage);
    } else {
      state.telemetryLog = loadTelemetryLog(storage);
      recordTelemetry('settings', 'telemetry-enabled');
    }
    return true;
  }

  function clearDiagnostics() {
    state.telemetryLog = [];
    clearTelemetryLog(storage);
    if (state.telemetryConsent.enabled) recordTelemetry('settings', 'log-cleared');
  }

  function telemetryEnvironment() {
    return {
      language: state.language,
      theme: state.theme,
      interface: state.presentation.interface,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 0,
      reducedMotion: typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches === true : false
    };
  }

  function telemetryReport() {
    return buildTelemetryReport({
      log: state.telemetryLog,
      consent: state.telemetryConsent,
      appVersion: APP_VERSION,
      environment: telemetryEnvironment()
    });
  }

  return {
    recordTelemetry,
    setTelemetryConsent,
    clearDiagnostics,
    telemetryEnvironment,
    telemetryReport,
  };
}
