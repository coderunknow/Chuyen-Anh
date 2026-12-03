import { PREVIOUS_APP_DEFINITION_PREFIX, escapeHtml } from '../core/state-and-storage.js';
import { examplesFor } from '../domain/question-builder.js';

export function formatDate(value, language = 'vi') {
  try { return new Date(value).toLocaleDateString(language === 'en' ? 'en-GB' : 'vi-VN'); } catch { return ''; }
}

export function formatDuration(seconds, language = 'vi') {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (language === 'en') {
    if (total < 60) return `${total} sec`;
    const minutes = Math.floor(total / 60);
    const remainder = total % 60;
    return remainder ? `${minutes} min ${remainder} sec` : `${minutes} min`;
  }
  if (total < 60) return `${total} giây`;
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return remainder ? `${minutes} phút ${remainder} giây` : `${minutes} phút`;
}

export function formatNextReview(timestamp, language = 'vi') {
  const diff = timestamp - Date.now();
  if (diff <= 0) return language === 'en' ? 'due now' : 'đến hạn';
  const hours = Math.max(1, Math.ceil(diff / 3600000));
  if (language === 'en') {
    if (hours < 24) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    const days = Math.ceil(hours / 24);
    return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  return hours < 24 ? `${hours} giờ nữa` : `${Math.ceil(hours / 24)} ngày nữa`;
}

export function exampleHtml(entry) {
  const example = examplesFor(entry)[0];
  if (!example) return '';
  return `<div class="example"><strong>Ví dụ</strong><br><em>${escapeHtml(example.en)}</em>${example.vi ? `<br><span>${escapeHtml(example.vi)}</span>` : ''}</div>`;
}

export function vocabularyMetadataHtml(entry) {
  const notes = entry?.notes;
  // A retained previous-app gloss is labelled as historical; the canonical
  // meaning is the one shown as the answer, so this text must not read like it.
  const previousMeaning = typeof notes === 'string' && notes.startsWith(PREVIOUS_APP_DEFINITION_PREFIX)
    ? notes.slice(PREVIOUS_APP_DEFINITION_PREFIX.length)
    : null;
  const noteField = previousMeaning === null
    ? ['Ghi chú / phân biệt / nguồn', notes]
    : ['Nghĩa của phiên bản ứng dụng trước (chỉ tham chiếu lịch sử; không phải nghĩa hiện tại)', previousMeaning];
  const fields = [
    ['Họ từ', entry?.wordFamily],
    ['Đồng nghĩa', entry?.synonyms],
    ['Trái nghĩa', entry?.antonyms],
    ['Cụm từ', entry?.collocations],
    ['Văn phong', entry?.register],
    ['Sắc thái', entry?.connotation],
    noteField
  ];
  const rows = fields.map(([label, value]) => {
    const text = (Array.isArray(value) ? value : [value])
      .filter(item => typeof item === 'string' && item.trim())
      .join(', ');
    return text ? `<div class="vocab-detail"><dt>${label}</dt><dd>${escapeHtml(text)}</dd></div>` : '';
  }).filter(Boolean);
  return rows.length ? `<dl class="vocabulary-metadata">${rows.join('')}</dl>` : '';
}

export function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function todayKey() { return dateKey(); }
