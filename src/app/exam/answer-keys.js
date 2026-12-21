import { escapeHtml, normalize } from '../core/state-and-storage.js';
import { EXAM_ANSWER_STATUSES, EXAM_CONFIDENCE_LEVELS, EXAM_PAPER_QUESTION_LIMIT, EXAM_SOURCE_STATUSES, examInlineMarkdown, examPlain, examStableHash } from './archive.js';
import { examNormalizeText } from './exam-text.js';

export function splitExamTableRow(line) {
  const source = String(line ?? '').trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = []; let cell = '';
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\\' && source[index + 1] === '|') { cell += '|'; index += 1; }
    else if (source[index] === '|') { cells.push(cell.trim()); cell = ''; }
    else cell += source[index];
  }
  cells.push(cell.trim());
  return cells;
}
export function examTableRule(line) {
  const cells = splitExamTableRow(line);
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell.replace(/\s/g, '')));
}
export function examTableAlign(line) {
  return splitExamTableRow(line).map(cell => {
    const c = cell.replace(/\s/g, '');
    return c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left';
  });
}
export function examListInfo(line) {
  const m = String(line ?? '').match(/^(\s*)(?:(\d{1,3})\\?[.)]\s+|([-*])\s+)/);
  if (!m) return null;
  return { indent: m[1].length, ordered: Boolean(m[2]), number: m[2] ? Number(m[2]) : null, content: line.slice(m[0].length) };
}
export function renderExamList(lines, start, baseIndent) {
  const first = examListInfo(lines[start]);
  const ordered = first.ordered;
  const items = [];
  let i = start;
  while (i < lines.length) {
    const info = examListInfo(lines[i]);
    if (!info || info.indent !== baseIndent || info.ordered !== ordered) break;
    const content = [info.content];
    let nested = '';
    i += 1;
    while (i < lines.length) {
      const next = examListInfo(lines[i]);
      if (next && next.indent <= baseIndent) break;
      if (next && next.indent > baseIndent) {
        const child = renderExamList(lines, i, next.indent);
        nested += child.html; i = child.next; continue;
      }
      if (!lines[i].trim()) {
        let look = i + 1;
        while (look < lines.length && !lines[look].trim()) look += 1;
        const nextInfo = look < lines.length ? examListInfo(lines[look]) : null;
        if (look >= lines.length || (nextInfo && nextInfo.indent <= baseIndent) || !/^\s{2,}/.test(lines[look])) break;
        i = look; continue;
      }
      if (/^\s*```/.test(lines[i]) || /^#{1,6}\s/.test(lines[i]) || /^\s*>/.test(lines[i])) break;
      content.push(lines[i].trim()); i += 1;
    }
    const value = ordered && info.number !== null ? ` value="${info.number}"` : '';
    items.push(`<li${value}>${content.map(examInlineMarkdown).join('<br>')}${nested}</li>`);
  }
  const tag = ordered ? 'ol' : 'ul';
  const startAttr = ordered && first.number !== null && first.number !== 1 ? ` start="${first.number}"` : '';
  return { html: `<${tag}${startAttr}>${items.join('')}</${tag}>`, next: i };
}
export function renderExamMarkdown(markdown, namespace = 'exam') {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const safeNamespace = normalize(namespace).replace(/[^a-z0-9]+/g, '-') || 'exam';
  const html = [], headings = [];
  let headingIndex = 0, index = 0;
  const headingMatch = line => line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
  const isTable = line => /^\s*\|.*\|\s*$/.test(line);
  const isBlockStart = line => headingMatch(line) || isTable(line) || /^\s*```/.test(line) || /^\s*>/.test(line)
    || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line) || Boolean(examListInfo(line));
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index += 1; continue; }
    if (/^\s*```/.test(line)) {
      index += 1; const code = [];
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`); continue;
    }
    const heading = headingMatch(line);
    if (heading) {
      const label = examPlain(heading[2]);
      const level = Math.min(6, heading[1].length + 1);
      const id = `exam-${safeNamespace}-section-${++headingIndex}`;
      headings.push({ id, label, level: heading[1].length });
      html.push(`<h${level} id="${id}">${examInlineMarkdown(heading[2])}</h${level}>`);
      index += 1; continue;
    }
    if (isTable(line) && index + 1 < lines.length && examTableRule(lines[index + 1])) {
      const header = splitExamTableRow(line);
      const align = examTableAlign(lines[index + 1]);
      index += 2; const rows = [];
      while (index < lines.length && isTable(lines[index]) && !examTableRule(lines[index])) rows.push(splitExamTableRow(lines[index++]));
      const width = Math.max(header.length, ...rows.map(r => r.length), 1);
      // A body row wider than the markdown header row used to emit
      // `<th scope="col"></th>`, an empty header cell that axe reports as
      // `empty-table-header` (minor, WCAG 1.3.1) and that a screen reader
      // announces as a nameless column. Eight of the 106 papers do this
      // (17 cells), because their transcription has a shorter header row.
      //
      // The source document has no text for those columns, so inventing a
      // name ("Column 3") would put a claim in the accessibility tree that the
      // paper does not make. Instead the cell stops claiming to be a header:
      // an empty `<td>`. Rows keep their real headers, sighted users see the
      // same empty cell in the same place, and no nameless header is announced.
      const cell = (tag, value, col, scope) => {
        const text = examInlineMarkdown(value ?? '');
        const realTag = scope && !text.trim() ? 'td' : tag;
        const attrs = `${realTag === 'th' ? ' scope="col"' : ''} style="text-align:${align[col] || 'left'}"`;
        return `<${realTag}${attrs}>${text}</${realTag}>`;
      };
      html.push(`<div class="exam-table-scroll"><table class="exam-table"><thead><tr>${Array.from({ length: width }, (_, c) => cell('th', header[c], c, true)).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${Array.from({ length: width }, (_, c) => cell('td', row[c], c, false)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { html.push('<hr>'); index += 1; continue; }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ''));
      html.push(`<blockquote>${renderExamMarkdown(quote.join('\n'), `${safeNamespace}-quote-${index}`).html}</blockquote>`); continue;
    }
    const list = examListInfo(line);
    if (list) { const rendered = renderExamList(lines, index, list.indent); html.push(rendered.html); index = rendered.next; continue; }
    const paragraph = [line]; index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) paragraph.push(lines[index++]);
    html.push(`<p>${paragraph.map((part, i) => {
      const hard = /(?: {2,}|\\)$/.test(part);
      return examInlineMarkdown(part.trim()) + (i < paragraph.length - 1 ? (hard ? '<br>' : ' ') : '');
    }).join('')}</p>`);
  }
  return { html: html.join('\n'), headings };
}

export function examAnswerKeyHeading(line) {
  const title = examPlain(line).trim();
  return /^(?:answers?(?:\s+key)?|official\s+answers?|answer\s+key|solutions?|đáp\s*án|hướng\s*dẫn\s*chấm|marking\s*scheme)(?:\b|[\s/(:—-])/i.test(title);
}
export function examQuestionMarker(line) {
  const source = examPlain(line).replace(/^\|\s*/, '').replace(/\s*\|\s*$/, '');
  const mId = source.match(/^(?:Question|Câu|Q\.?)\s*#?\s*(\d{1,3})\s*(?:\(\s*Question\s*ID\s*:[^)]*\)\s*|[.):-]\s*|\s+(?=[A-Z“"'(]))(.*)$/i);
  if (mId && Number(mId[1]) <= 200) {
    const prompt = mId[2].trim();
    if (prompt && /^[\d\s._\\\-–—*|]+$/.test(prompt)) return null;
    return { number: Number(mId[1]), prompt };
  }
  const match = source.match(/^(?:(?:Question|Q\.?|Câu)\s*#?\s*)?(\d{1,3})\s*[.):](?!\d)\s*(.*)$/i);
  if (!match || Number(match[1]) > 200) return null;
  const prompt = match[2].trim();
  if (prompt && /^[\d\s._\\\-–—*|]+$/.test(prompt)) return null;
  return { number: Number(match[1]), prompt };
}
export function examNormalizeOptionHomoglyphs(text) {
  const map = { '\u0410': 'A', '\u0412': 'B', '\u0421': 'C', '\u0415': 'E', '\u041d': 'H', '\u041a': 'K', '\u041c': 'M', '\u041e': 'O', '\u0420': 'P', '\u0422': 'T', '\u0425': 'X' };
  return String(text ?? '').replace(/[\u0410\u0412\u0421\u0415\u041d\u041a\u041c\u041e\u0420\u0422\u0425](?=\s*[.):])/g, ch => map[ch] || ch);
}
export function parseExamChoiceSegments(value) {
  let source = examNormalizeOptionHomoglyphs(String(value ?? '').replace(/<br\s*\/?\s*>/gi, '\n'));
  if (/\b(?:TRUE|YES)\s*\([TY]\)\s*,?\s*(?:FALSE|NO)\s*\([FN]\)/i.test(source)) return { prompt: source.trim(), options: [] };
  source = source.replace(/^(\s*)A[, ]\s+(.+?)(?=\s+(?:\*\*)?B[.):])/, '$1A. $2');
  const marker = /(^|[\s|])(?:\*\*)?(?:\(([A-JTFYN])\)(?=\s+[^,;.)\s])|([A-JTFYN])[.):])(?:\*\*)?\s*/g;
  const matches = []; let match;
  while ((match = marker.exec(source))) matches.push({ index: match.index, end: marker.lastIndex, label: match[2] || match[3] });
  if (!matches.length) return { prompt: source.trim(), options: [] };
  // Drop a stray middle initial (e.g. "J." in "J. Smith") before option "A." and
  // a trailing Roman numeral section marker "I." after option "D.".
  const firstA = matches.findIndex(m => m.label === 'A');
  const filtered = firstA > 0 && matches.length - firstA >= 3 ? matches.slice(firstA) : matches;
  if (filtered.length === 5 && filtered.slice(0, 4).map(m => m.label).join('') === 'ABCD' && filtered[4].label === 'I') {
    filtered.pop();
  }
  const prompt = source.slice(0, filtered[0].index).replace(/[|\s]+$/, '').trim();
  const options = filtered.map((item, index) => ({
    label: item.label.toUpperCase(),
    text: examPlain(source.slice(item.end, filtered[index + 1]?.index ?? source.length).replace(/^[|\s]+|[|\s]+$/g, ''))
  })).filter(item => item.text);
  return { prompt, options };
}
export function parseExamOptionLine(line) {
  const source = String(line ?? '').trim();
  if (/^\s*\|.*\|\s*$/.test(source)) {
    if (examTableRule(source)) return [];
    return splitExamTableRow(source).flatMap(cell => parseExamChoiceSegments(cell).options);
  }
  return parseExamChoiceSegments(source).options;
}
export function examQuestionInstruction(line) {
  const text = examPlain(line);
  return text.length <= 600 && /\b(?:choose|select|complete|fill|match|identify|decide|write your answers|write answers|for questions|read the following|listen to|supply the correct|give the correct|one word only|true\s*\(?t\)?\s*(?:\/|or)\s*false)\b/i.test(text);
}
export function examMajorSkill(text) {
  const s = String(text ?? '');
  if (/\b(?:listening|nghe|you will hear|listen\s+(?:and|to|carefully|twice))\b/i.test(s)) return 'listening';
  if (/\b(?:phonetics|pronunciation)\b/i.test(s)) return 'phonetics';
  if (/\b(?:lexico|vocabulary|grammar|use of english|language in use|language functions)\b/i.test(s)) return 'lexico';
  if (/\b(?:reading|read the)\b/i.test(s)) return 'reading';
  if (/\b(?:writing|viết)\b/i.test(s)) return 'writing';
  if (/\b(?:speaking|nói)\b/i.test(s)) return 'speaking';
  return '';
}

// C6 — the content index the skill and question-type filters read (register row C6). The archive
// records no per-paper skill or question-type list, so one has to be derived from the questions the
// parser already produces; deriving it anywhere else would be a second opinion about what
// `examMajorSkill` and `examQuestionFromDraft` decided.
//
// `EXAM_RESPONSE_TYPES` is the set `examQuestionFromDraft` can assign. `profiles.js` declares the
// same five for the Chuyên Anh profile, and `tests/exam-filters.test.mjs` asserts the two agree,
// so a sixth response type cannot appear here without the profile being asked about it.
//
// An item whose section cannot be classified contributes `unknown`, and a paper with no usable
// questions at all indexes to `unknown` for both lists: C6 says missing metadata shows `unknown`
// and never a guess, so a filter for `listening` must not silently include a paper nobody
// classified.
export const EXAM_RESPONSE_TYPES = Object.freeze(['choice', 'multiple', 'true-false', 'text', 'essay']);
export const EXAM_CONTENT_SKILLS = Object.freeze(['listening', 'phonetics', 'lexico', 'reading',
  'writing', 'speaking', 'unknown']);

export function deriveExamContentIndex(questions) {
  const skills = new Set();
  const questionTypes = new Set();
  for (const question of (Array.isArray(questions) ? questions : [])) {
    if (!question || typeof question !== 'object') continue;
    skills.add(examMajorSkill(question.section) || 'unknown');
    const responseType = typeof question.responseType === 'string' ? question.responseType : '';
    questionTypes.add(EXAM_RESPONSE_TYPES.includes(responseType) ? responseType : 'unknown');
  }
  if (skills.size === 0) skills.add('unknown');
  if (questionTypes.size === 0) questionTypes.add('unknown');
  return { skills: [...skills].sort(), questionTypes: [...questionTypes].sort() };
}
export function examSectionLabel(line) {
  const text = examPlain(line);
  if (/_{2,}/.test(text)) return '';
  if (/^(?:[A-E]|\d{1,2}|[IVX]{1,5})[.):]\s+(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE(?:\s+FOCUS|\s+IN\s+USE|\s+FUNCTIONS|\s*[-:(]|$))\b/.test(text)) return text.slice(0, 180);
  if (/^I\.\s+(?:However|Moreover|Furthermore|Therefore|Nevertheless|Instead|Meanwhile|For example|For instance|In addition|In fact|As a result|Consequently),/i.test(text)) return '';
  const m = text.match(/^(?:(?:SECTION|PART|Section|Part)\b\s*[A-Z0-9IVX.:-]+|[IVX]{1,5}[.:])\s*.{0,320}$/);
  return m && !/^\d/.test(text) ? text.slice(0, 180) : '';
}
export function examIsInstructionOnly(prompt) {
  return !/[?_]/.test(prompt) && /^(?:choose|select|read|listen|write your answers|write answers|for questions|fill in|complete the|match|identify|use the|supply|give the correct|decide|look at|answer the questions)/i.test(prompt) && prompt.length > 30;
}
export function examAssetSegments(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const segments = []; let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const m = line.match(/^##\s+(.+)$/);
    if (m && /^(?:Đề thi|Nội dung|Đáp án|Hướng dẫn chấm|Transcript|Exam|Answer|Solutions|Marking)/i.test(m[1])) {
      const label = m[1];
      let kind = 'question';
      if (/^Transcript/i.test(label)) kind = 'transcript';
      else if (/thi nói/i.test(label) && /^(?:Đáp án|Hướng dẫn chấm)/i.test(label)) kind = 'speaking-answer';
      else if (/^Đề thi nói/i.test(label)) kind = 'speaking-question';
      else if (/^(?:Đáp án|Hướng dẫn chấm|Answer|Solutions|Marking)/i.test(label)) kind = 'answer';
      current = { kind, label, lines: [], start: i + 1 };
      segments.push(current); continue;
    }
    if (current) current.lines.push({ text: line, line: i + 1 });
  }
  if (!segments.length) segments.push({ kind: 'question', label: 'source', lines: lines.map((text, i) => ({ text, line: i + 1 })), start: 1 });
  return segments;
}
export function extractExamTranscript(markdown) {
  const chunks = [];
  for (const segment of examAssetSegments(markdown)) {
    if (segment.kind === 'transcript') {
      const text = segment.lines.filter(x => !/^\s*```/.test(x.text) && !/^#{1,6}\s+Trang\b/i.test(x.text)).map(x => examPlain(x.text)).filter(Boolean).join('\n');
      if (text) chunks.push(text);
    } else if (segment.kind === 'answer' || segment.kind === 'question') {
      const srcLines = segment.kind === 'answer' ? segment.lines : examInlineAnswerSplit(segment.lines).answerLines;
      let inScript = false;
      const buf = [];
      for (const item of srcLines) {
        if (/^\s*```/.test(item.text) || /^#{1,6}\s+Trang\b/i.test(item.text)) continue;
        const plain = examPlain(item.text);
        if (!inScript && /^(?:AUDIO\s*SCRIPT|TAPESCRIPT|TRANSCRIPT(?:\s*[-–:]|\s+Đề\b|\s*$))/i.test(plain)) {
          inScript = true; continue;
        }
        if (inScript && plain && !/TAILIEUDIEUKY/i.test(plain)) buf.push(plain);
      }
      if (buf.length >= 3) chunks.push(buf.join('\n'));
    }
  }
  return chunks.join('\n\n').trim();
}
export function examInlineAnswerSplit(segmentLines) {
  const headText = segmentLines.slice(0, 18).map(x => examPlain(x.text)).join('\n');
  if (/ĐÁP ÁN CHÍNH THỨC/i.test(headText) && !/ĐỀ CHÍNH THỨC/i.test(headText)) {
    for (let i = 20; i < segmentLines.length; i += 1) {
      const t = examPlain(segmentLines[i].text);
      if (/^SỞ GIÁO DỤC VÀ ĐÀO TẠO/i.test(t) || /^KỲ THI TUYỂN SINH/i.test(t)) {
        return { questionLines: segmentLines.slice(i), answerLines: segmentLines.slice(0, i), answerStart: segmentLines[0].line };
      }
    }
  }
  for (let i = 4; i < segmentLines.length; i += 1) {
    const raw = segmentLines[i].text;
    const text = examPlain(raw).replace(/^#{1,6}\s*/, '');
    if (/^(?:\(?\s*ĐÁP ÁN|TRÍCH NỘI DUNG ĐÁP ÁN|HƯỚNG DẪN CHẤM|ANSWER KEY|MARKING SCHEME)(?:\s|,|:|–|-|\)|$)/i.test(text)
      || /^KEY\s*(?:TO\b|[:–-]|$)/.test(text)
      || (/ĐÁP ÁN (?:THAM KHẢO|CHÍNH THỨC)/.test(text) && /^\s*\|/.test(raw))) {
      return { questionLines: segmentLines.slice(0, i), answerLines: segmentLines.slice(i), answerStart: segmentLines[i].line };
    }
    if (/^(?:[-=*\s]*(?:THE END(?:\s+OF\s+THE\s+TEST)?|HẾT)[-=*.\s]*)$/i.test(text) && i > segmentLines.length * 0.35) {
      const lookahead = segmentLines.slice(i + 1, Math.min(segmentLines.length, i + 45)).map(x => examPlain(x.text)).join('\n');
      const fullTail = segmentLines.slice(i + 1).map(x => examPlain(x.text)).join('\n');
      if (/each correct answer:/i.test(lookahead) || /\(Đáp án\b/i.test(lookahead) || /TRÍCH NỘI DUNG ĐÁP ÁN/i.test(lookahead)
        || (/SỞ GIÁO DỤC VÀ ĐÀO TẠO/i.test(lookahead) && /Lưu ý nên xem trong đề vì đáp án/i.test(fullTail))) {
        return { questionLines: segmentLines.slice(0, i), answerLines: segmentLines.slice(i + 1), answerStart: segmentLines[i + 1]?.line || null };
      }
    }
  }
  return { questionLines: segmentLines, answerLines: [], answerStart: null };
}
export function examFlowLines(segmentLines, mode = 'question') {
  const out = [];
  let multiCodeCols = false;
  let pendingHeaderNums = null;
  let pendingPlainNums = null;
  for (const item of segmentLines) {
    const raw = item.text;
    if (/^\s*```/.test(raw)) continue;
    if (!raw.trim()) continue;
    if (/^#{1,6}\s+Trang\b/i.test(raw)) continue;
    if (/TAILIEUDIEUKY|Biên tập và tổng hợp/i.test(raw) && raw.length < 220) continue;
    if (mode === 'answer') {
      const plain = examPlain(raw);
      if (/^(?:AUDIO\s*SCRIPT|TAPESCRIPT|TRANSCRIPT(?:\s*[-–:]|\s+Đề\b|\s*$))/i.test(plain)) break;
      if (!/^\s*\|/.test(raw)) {
        if (pendingPlainNums) {
          const ansTokens = plain.split(/\s+/).filter(Boolean);
          if (ansTokens.length === pendingPlainNums.length && ansTokens.every(tok => /^(?:[A-J]|TRUE|FALSE|T|F)$/i.test(tok))) {
            for (let c = 0; c < pendingPlainNums.length; c += 1) {
              out.push({ text: `${pendingPlainNums[c]}. ${ansTokens[c]}`, line: item.line });
            }
            pendingPlainNums = null;
            continue;
          }
          pendingPlainNums = null;
        }
        const numRow = plain.match(/^(?:Câu\s*)?(\d{1,3}(?:\s+\d{1,3}){2,})\s*$/i);
        if (numRow) {
          const nums = numRow[1].trim().split(/\s+/).map(Number);
          if (nums.every((n, idx) => n >= 1 && n <= 200 && (idx === 0 || n === nums[idx - 1] + 1))) {
            pendingPlainNums = nums;
            continue;
          }
        }
      } else {
        pendingPlainNums = null;
      }
      if (/^(?:Câu\s+)?(?:Mã\s*đề\s*)?\d{3}(?:\s+(?:Mã\s*đề\s*)?\d{3}){1,}\s*$/i.test(plain)) { multiCodeCols = true; continue; }
      if (multiCodeCols) {
        const cols = raw.replace(/\u00a0/g, ' ').trim().split(/\s{2,}/);
        if (cols.length >= 3 && /^\d{1,3}$/.test(cols[0])) { out.push({ text: `${cols[0]}. ${cols[1]}`, line: item.line }); continue; }
        const mGrid = plain.match(/^(\d{1,3})\s+([A-J])(?:\s+[A-J]){2,}\s*$/);
        if (mGrid) { out.push({ text: `${mGrid[1]}. ${mGrid[2]}`, line: item.line }); continue; }
        if (/^(?:PART|SECTION|[IVX]+\.)/i.test(plain)) multiCodeCols = false;
      }
      const spCols = raw.replace(/\u00a0/g, ' ').replace(/^\s*\d+[.,]\d+\s*point[^0-9]*?(?=\d{1,3}\s{2,})/i, '').trim().match(/^(\d{1,3})\s{2,}(\S.*)$/);
      if (spCols && Number(spCols[1]) <= 200 && !/\s{3,}\d{1,3}\s*[.):]/.test(spCols[2])) {
        out.push({ text: `${spCols[1]}. ${spCols[2].trim()}`, line: item.line });
        continue;
      }
    }
    if (/^\s*\|/.test(raw)) {
      if (examTableRule(raw)) continue;
      const rawCells = splitExamTableRow(raw);
      const nonEmpty = rawCells.filter(cell => cell.trim());
      if (!nonEmpty.length) continue;
      if (mode === 'answer' && rawCells.length >= 2) {
        const headerNums = rawCells.map(c => {
          const p = examPlain(c);
          const m = p.match(/^(?:Câu\s*|Question\s*|Q\.?\s*)?(\d{1,3})(?:\s*[.):-]\s*(?:Speaker|Section|Part|Item)?\s*\d*)?$/i);
          return m ? Number(m[1]) : null;
        });
        if (headerNums.every(n => n !== null)) {
          pendingHeaderNums = headerNums;
          continue;
        }
        if (pendingHeaderNums && pendingHeaderNums.length === rawCells.length) {
          for (let c = 0; c < rawCells.length; c += 1) {
            const val = examPlain(rawCells[c]);
            if (val) out.push({ text: `${pendingHeaderNums[c]}. ${val}`, line: item.line });
          }
          pendingHeaderNums = null;
          continue;
        }
        pendingHeaderNums = null;
      }
      if (mode === 'answer' && rawCells.length >= 3) {
        const c0 = examPlain(rawCells[0]), c1 = examPlain(rawCells[1]), c2 = examPlain(rawCells[2]);
        if (/^TỔNG\s*ĐIỂM/i.test(c0) || (/^Câu$/i.test(c0) && /^Ý$/i.test(c1))) continue;
        if (/^\d{1,3}$/.test(c1) && c2 && !/^\d+[.,]\d+$/.test(c2)) {
          out.push({ text: `${c1}. ${c2}`, line: item.line });
          continue;
        }
        if (rawCells.length >= 6 && /^\d{1,3}$/.test(c0) && c1 && /^\d{1,3}$/.test(c2) && c0 === c2) {
          out.push({ text: `${c0}. ${c1}`, line: item.line });
          continue;
        }
      }
      if (mode === 'question' && nonEmpty.length >= 3 && /^(?:\*\*)?\d{1,3}[.):]?(?:\*\*)?$/.test(nonEmpty[0].trim())) {
        const num = examPlain(nonEmpty[0]).replace(/\D+/g, '');
        const rest = nonEmpty.slice(1).join(' | ');
        if (parseExamChoiceSegments(rest).options.length >= 2) {
          out.push({ text: `${num}. ${rest}`, line: item.line, clozeBlank: true });
          continue;
        }
      }
      if (nonEmpty.length >= 2 && nonEmpty.length % 2 === 0 && nonEmpty.every((cell, i) => i % 2 === 0 ? /^\d{1,3}$/.test(examPlain(cell)) : true)) {
        for (let c = 0; c < nonEmpty.length; c += 2) out.push({ text: `${examPlain(nonEmpty[c])}. ${nonEmpty[c + 1]}`, line: item.line });
      } else {
        for (const cell of nonEmpty) {
          const parts = cell.split(/<br\s*\/?\s*>/gi).map(s => s.trim()).filter(Boolean);
          if (parts.length > 1 && parts.some(p => examQuestionMarker(p) || parseExamChoiceSegments(p).options.length)) {
            for (const p of parts) out.push({ text: p, line: item.line });
          } else {
            out.push({ text: cell, line: item.line });
          }
        }
      }
      continue;
    }
    out.push({ text: raw, line: item.line });
  }
  return out;
}
export function examContextFlags(section, instruction) {
  const secSkill = examMajorSkill(section);
  const text = `${section} ${instruction}`.toLowerCase();
  const subSec = String(section ?? '').split('·').pop().trim().toLowerCase();
  const compText = `${subSec} ${instruction}`.toLowerCase();
  const isSentenceTask = /\b(?:rewrite|second sentence|similar meaning|word given|brackets|correct form|mistake|blank|fill|complete the|finish the)\b/.test(compText);
  const hasExplicitAudioCue = /\b(?:you will hear|listen\s+(?:and|to|carefully|twice)|recording|phần\s*(?:thi\s*)?nghe)\b/i.test(compText);
  const listening = secSkill ? (secSkill === 'listening' || hasExplicitAudioCue)
    : /\b(?:you will hear|listen\s+(?:and|to|carefully|twice)|listening|audio|recording|phần\s*(?:thi\s*)?nghe)\b/i.test(text);
  return {
    listening,
    writing: !isSentenceTask && /\b(?:writing|essay|paragraph|composition|viết|bài viết)\b/.test(compText),
    speaking: secSkill === 'speaking' || /\b(?:speaking|thi nói)\b/.test(compText)
  };
}
// SEC-01 (stem leakage). An answer-key line in a question segment is not part of the question. Without this
// check it was copied into the stem (between the stem and its options) or onto the last option's text.
// Whole-line forms only: a stem that merely contains the word "answer" is not affected.
const EXAM_ANSWER_KEY_LINE = /^(?:(?:correct\s+)?answers?|keys?|đáp\s*án|dap\s*an|ans)\s*[:.\-–]?\s*\(?\s*[A-H]\s*\)?\.?$|^(?:→|->|=>|⇒)\s*\(?[A-H]\)?\.?$|^\(\s*[A-H]\s*\)$/i;
// A key at the end of a stem line, after the question text: "She ___ to school. Answer: B".
const EXAM_TRAILING_ANSWER_KEY = /\s+(?:(?:correct\s+)?answers?|keys?|đáp\s*án|dap\s*an|→|->|=>|⇒)\s*[:.\-–]?\s*[A-H]\s*\)?\.?$/i;
export function examIsAnswerKeyLine(text) {
  return EXAM_ANSWER_KEY_LINE.test(String(text ?? '').trim());
}

export function examQuestionFromDraft(draft, examId, occurrence) {
  let prompt = examPlain(draft.parts.join(' ')).replace(EXAM_TRAILING_ANSWER_KEY, '').trim();
  if (!prompt && draft.options.length >= 2) {
    prompt = draft.clozeContext ? `(${draft.number}) ${draft.clozeContext}` : `Blank (${draft.number}) — ${examPlain(draft.instruction || draft.section || 'Choose the best option')}`;
  }
  const rawLabels = draft.options.map(o => o.label);
  const options = rawLabels.length === 4 && ['A', 'B', 'C', 'D'].every(l => rawLabels.includes(l))
    ? [...draft.options].sort((a, b) => a.label.localeCompare(b.label))
    : draft.options;
  const flagsContext = examContextFlags(draft.section, draft.instruction);
  const labels = options.map(o => o.label);
  let responseType = 'text';
  if (draft.speakingSegment) {
    responseType = 'essay';
  } else if (options.length >= 2) {
    if (/\b(?:choose|select|pick)\s+(?:two|three|four|five|2|3|4|5)\s+(?:answers|options|choices|letters|statements|correct)\b|\bselect\s+all\b/i.test(`${draft.instruction} ${prompt}`)) responseType = 'multiple';
    else if ((labels.includes('T') && labels.includes('F')) || /true\s*\(?t\)?\s*(?:\/|or)\s*false/i.test(draft.instruction)) responseType = 'true-false';
    else responseType = 'choice';
  } else if (flagsContext.speaking || flagsContext.writing || /\b(?:write a paragraph|write an essay|write about|write a letter|in about \d{2,3}(?:-\d{2,3})? words)\b/i.test(prompt)) {
    responseType = 'essay';
  }
  const flags = [];
  if (flagsContext.listening) flags.push('listening-audio-unavailable');
  if (flagsContext.speaking || draft.speakingSegment) flags.push('speaking-rubric-required');
  if (responseType === 'essay') flags.push('writing-rubric-required');
  // A choice item with one option or with more than six options is not a real
  // four-option question: the transcription merged a table row or a matching
  // block into it. The options are kept exactly as stored (never capped, never
  // re-lettered) and the item is reported as ungradable rather than scored.
  // Only a choice-like item can have an incomplete or overflowing option set.
  // A word-formation gap transcribed with a stray bullet is a text item; its
  // stored answer is still usable, so it must not be rejected here (a text item
  // scored as unscorable would lose a real key).
  const choiceLike = responseType === 'choice' || responseType === 'multiple' || responseType === 'true-false';
  if (choiceLike && options.length === 1) flags.push('incomplete-options');
  if (choiceLike && options.length > 6) flags.push('option-overflow');
  if (responseType === 'choice' && options.length >= 2 && options.length < 4) {
    const sortedSet = [...new Set(labels)].sort().join('');
    if (['AC', 'AD', 'BC', 'BD', 'CD', 'ABD', 'ACD', 'BCD'].includes(sortedSet)) {
      flags.push('ocr-structural-defect');
    }
  }
  if (responseType === 'text' && (
    /^(?:bị động|chủ động|cấu trúc)\s*:|^[a-z\s+()]{2,20}:\s*[^\x00-\x7F]/i.test(prompt)
    || /^(?:despite|whose)\s*\+\s*(?:[A-Z]\s*\+)?$/i.test(prompt)
  )) {
    flags.push('ocr-structural-defect');
  }
  const identity = [examId, draft.section, draft.number, prompt, options.map(o => `${o.label}:${o.text}`).join('|')].join('\u001f');
  const id = `q-${draft.number}-${examStableHash(identity)}${occurrence > 1 ? `-d${occurrence}` : ''}`;
  return {
    id, number: draft.number, section: draft.section, prompt, instruction: draft.instruction,
    options: responseType === 'text' || responseType === 'essay' ? [] : options,
    responseType, sourceLine: draft.sourceLine, flags, extractionStatus: options.length === 1 ? 'ambiguous' : 'parsed'
  };
}
export function parseExamQuestions(markdown, examId = 'exam') {
  const segments = examAssetSegments(markdown);
  const questions = []; const identityCounts = new Map();
  for (const segment of segments) {
    if (segment.kind !== 'question' && segment.kind !== 'speaking-question') continue;
    const isSpeakingSeg = segment.kind === 'speaking-question';
    const split = isSpeakingSeg ? { questionLines: segment.lines } : examInlineAnswerSplit(segment.lines);
    const rawFlow = examFlowLines(split.questionLines, 'question');
    const flow = rawFlow.map(x => ({ ...x }));
    const isBareDecimalOpt = idx => {
      if (idx < 0 || idx >= flow.length) return null;
      const m = examQuestionMarker(flow[idx].text);
      if (!m || !m.prompt || parseExamChoiceSegments(m.prompt).options.length || /_{2,}/.test(m.prompt)
        || examSectionLabel(flow[idx].text) || examIsInstructionOnly(m.prompt)) return null;
      return m;
    };
    for (let fi = 0; fi + 1 < flow.length; fi += 1) {
      const stem = examQuestionMarker(flow[fi].text);
      if (!stem || !stem.prompt || parseExamChoiceSegments(stem.prompt).options.length) continue;
      // DOCX converter artifact 1: "1. <option A>   B. <option B>" under question N > 1
      if (stem.number > 1) {
        const inline1B = flow[fi + 1].text.match(/^\s*1\\?\.\s+(.+?)\s+((?:\*\*)?B[.):][\s\S]*)$/);
        if (inline1B) {
          flow[fi + 1] = { ...flow[fi + 1], text: `A. ${inline1B[1]}   ${inline1B[2]}` };
          continue;
        }
      }
      // DOCX converter artifact 2: 4 consecutive optionless numbered items under optionless stem
      if (fi + 4 >= flow.length) continue;
      const o1 = isBareDecimalOpt(fi + 1), o2 = isBareDecimalOpt(fi + 2), o3 = isBareDecimalOpt(fi + 3), o4 = isBareDecimalOpt(fi + 4);
      if (!o1 || !o2 || !o3 || !o4) continue;
      const base = o1.number;
      if (o2.number !== base + 1 || o3.number !== base + 2 || o4.number !== base + 3) continue;
      let confirmed = ((base - 1) % 4 === 0 && base !== stem.number + 1) || (stem.number > 4 && base < stem.number);
      if (!confirmed && stem.number === 1 && base === 1 && fi + 9 < flow.length) {
        const nextStem = examQuestionMarker(flow[fi + 5].text);
        const n1 = isBareDecimalOpt(fi + 6), n2 = isBareDecimalOpt(fi + 7), n3 = isBareDecimalOpt(fi + 8), n4 = isBareDecimalOpt(fi + 9);
        if (nextStem && nextStem.number === 2 && n1?.number === 5 && n2?.number === 6 && n3?.number === 7 && n4?.number === 8) confirmed = true;
      }
      if (confirmed) {
        const letters = ['A', 'B', 'C', 'D'];
        [o1, o2, o3, o4].forEach((opt, k) => { flow[fi + 1 + k] = { ...flow[fi + 1 + k], text: `${letters[k]}. ${opt.prompt}` }; });
        fi += 4;
      }
    }
    let section = isSpeakingSeg ? 'Speaking' : '', majorSection = '', instruction = '', instructionParts = [], draft = null;
    let recentProse = [];
    const flush = () => {
      if (!draft) return;
      const rawPrompt = examPlain(draft.parts.join(' '));
      if (!draft.options.length && !draft.clozeBlank && /^(?:[A-H]|[_\s.]+|Answers?:?|Your answers?:?|(?:Shared by Angels of\s+)?Otto Channel)$/i.test(rawPrompt)) { draft = null; return; }
      const basePrompt = rawPrompt || (draft.options.length >= 2 ? (draft.clozeContext ? `(${draft.number}) ${draft.clozeContext}` : `Blank (${draft.number}) — ${examPlain(draft.instruction || draft.section || 'Choose the best option')}`) : '');
      const baseId = [examId, draft.section, draft.number, basePrompt, draft.options.map(o => `${o.label}:${o.text}`).join('|')].join('\u001f');
      const count = (identityCounts.get(baseId) || 0) + 1; identityCounts.set(baseId, count);
      const q = examQuestionFromDraft(draft, examId, count);
      if (q.prompt) questions.push(q);
      draft = null;
    };
    const addOptions = values => {
      if (!draft) return;
      for (const option of values) {
        if (!option.text || draft.options.some(o => o.label === option.label)) continue;
        draft.options.push({ id: `choice-${option.label}`, label: option.label, text: option.text });
      }
    };
    for (const item of flow) {
      const line = item.text;
      const sectionLabel = isSpeakingSeg ? '' : examSectionLabel(line);
      const isMajorHeading = sectionLabel && /^(?:SECTION\s+[A-Z0-9IVX]+|[A-E][.):]|\d{1,2}[.):]|[IVX]{1,5}[.:])\s*(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE)\b/i.test(sectionLabel);
      if (isMajorHeading) { flush(); majorSection = sectionLabel; section = sectionLabel; instruction = ''; instructionParts = []; recentProse = []; continue; }
      const marker = examQuestionMarker(line);
      const earlyOptions = parseExamOptionLine(line);
      if (earlyOptions.length && draft && !marker && !sectionLabel) { addOptions(earlyOptions); continue; }
      if (sectionLabel && !marker) { flush(); if (examMajorSkill(sectionLabel)) majorSection = sectionLabel; section = majorSection && majorSection !== sectionLabel && !examMajorSkill(sectionLabel) ? `${majorSection} · ${sectionLabel}` : sectionLabel; instruction = ''; instructionParts = []; recentProse = []; continue; }
      if (examQuestionInstruction(line) && !marker) { instruction = examPlain(line).slice(0, 600); instructionParts = [instruction]; continue; }
      if (!marker) {
        const plain = examPlain(line);
        if (plain.length > 25 && !parseExamOptionLine(line).length) {
          recentProse.push(plain);
          if (recentProse.length > 8) recentProse.shift();
        }
        if (draft) {
          const opts = parseExamOptionLine(line);
          if (opts.length) addOptions(opts);
          else if (!draft.options.length && draft.parts.join(' ').length < 1800) {
            if (!/^\d{1,2}[.:]\d{2}\b/.test(plain) && !examIsAnswerKeyLine(plain)) {
              draft.parts = draft.parts.filter(p => !/^\(\s*Question\s*ID\s*:/i.test(p.trim()));
              draft.parts.push(line);
            }
          }
          // A continuation that ends in a key clause ("gone answer: b") is a key, not option text.
          else if (draft.options.length && /^[a-z(]/.test(plain) && plain.length < 160 && !examIsAnswerKeyLine(plain) && !EXAM_TRAILING_ANSWER_KEY.test(` ${plain}`)) draft.options[draft.options.length - 1].text += ' ' + plain;
        }
        else if (!draft && instruction && instructionParts.length < 3 && !/^\d{1,2}[.:]\d{2}\b/.test(plain)) { instructionParts.push(plain); instruction = instructionParts.join(' ').slice(0, 600); }
        continue;
      }
      if (marker.number === 0 || /^(?:example|ví dụ)\b/i.test(marker.prompt)) continue;
      if (examIsInstructionOnly(marker.prompt)) { instruction = marker.prompt.slice(0, 600); instructionParts = [instruction]; continue; }
      flush();
      const inline = parseExamChoiceSegments(marker.prompt);
      const prompt = inline.prompt || (inline.options.length && !item.clozeBlank ? instruction : inline.prompt);
      let clozeContext = '';
      if (item.clozeBlank && recentProse.length) {
        const needle = new RegExp(`\\(\\s*${marker.number}\\s*\\)`);
        const hit = recentProse.find(p => needle.test(p)) || recentProse[recentProse.length - 1];
        if (hit) clozeContext = hit.slice(0, 320);
      }
      draft = { number: marker.number, section, instruction, parts: prompt ? [prompt] : [], options: [], sourceLine: item.line, clozeBlank: Boolean(item.clozeBlank), clozeContext, speakingSegment: isSpeakingSeg };
      addOptions(inline.options);
    }
    flush();
  }
  const seen = new Set();
  return questions.filter(q => { if (seen.has(q.id)) return false; seen.add(q.id); return true; }).slice(0, EXAM_PAPER_QUESTION_LIMIT);
}

export function examCleanAnswerValue(raw) {
  return examPlain(raw)
    .replace(/^[.…_|\s]+|[.…_|\s]+$/g, '')
    .replace(/\s*\(cho\s+[^)]*điểm\)\s*$/i, '')
    .replace(/\s*(?:Part|Section)\s*\d+\s*:?\s*Gồm\s+\d+\s+câu.*$/i, '')
    .replace(/\s+(?:PART|SECTION|WRITING|READING|LISTENING|LEXICO)\s*\(\d+[.,]?\d*\s*(?:pts?|points?|điểm)\).*$/i, '')
    .replace(/\s+0[.,]\d+\s*(?:pts?|points?|đ|điểm)?$/i, '')
    .replace(/^Speaker\s*\d+\s*[:.-]?\s*([A-J])$/i, '$1')
    .trim();
}
export function examAnswerEntries(markdown) {
  const entries = [];
  for (const segment of examAssetSegments(markdown)) {
    let answerLines = [];
    if (segment.kind === 'answer') answerLines = segment.lines;
    else if (segment.kind === 'question') answerLines = examInlineAnswerSplit(segment.lines).answerLines;
    else continue;
    const flow = examFlowLines(answerLines, 'answer');
    let section = '', majorSection = '';
    let lastEntry = null;
    for (const item of flow) {
      let line = examPlain(item.text);
      if (!line) continue;
      if (/^(?:TỔNG\s*ĐIỂM|Page\s+\d+|Trang\s+\d+|Đề thi được tải|Để xem giải thích|Nhập question ID|\d+\.\s*Điền câu trả lời.*click Submit)/i.test(line)) continue;
      if (/_{3,}/.test(item.text) && !/(?:->||→)/.test(item.text)) continue;
      if (/\bA[.):]\s+\S+.*\bB[.):]\s+\S+.*\bC[.):]\s+\S+/.test(line)) { lastEntry = null; continue; }
      const preLabel = examSectionLabel(line);
      if (preLabel && !/^\d+\s*[.):]\s*(?!(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE)\b)/i.test(line)) {
        if (examMajorSkill(preLabel)) { majorSection = preLabel; section = preLabel; }
        else section = majorSection ? `${majorSection} · ${preLabel}` : preLabel;
        lastEntry = null; continue;
      }
      line = line.replace(/^(?:(?:[IVX]{1,5}\.\s*(?:&\s*[IVX]{1,5}\.\s*)?)|(?:\d+[.,]\d+\s*(?:point|pts?|điểm)\s*(?:\/\s*1?\s*(?:correct\s*answer|câu(?:\s*đúng)?))?)|(?:điểm\/câu|đúng))\s+/gi, '').trim();
      line = line.replace(/^(?:(?:[IVX]{1,5}\.\s*(?:&\s*[IVX]{1,5}\.\s*)?)|(?:\d+[.,]\d+)|(?:điểm\/câu|đúng))\s+/gi, '').trim();
      line = line.replace(/\s+(?:[IVX]{1,5}\.|đúng|điểm\/câu)\s*$/gi, '').trim();
      const inlinePartPrefix = line.match(/^((?:Part|Section)\s*\d+[.:]?)\s+(\d{1,3}\b.*)$/i);
      if (inlinePartPrefix) {
        const sub = inlinePartPrefix[1].trim();
        section = majorSection ? `${majorSection} · ${sub}` : sub;
        line = inlinePartPrefix[2].trim();
      }
      const label = examSectionLabel(line);
      if (label && !/^\d/.test(line) && !/^(?:[TF]|[A-J])\b/.test(line)) {
        if (examMajorSkill(label)) { majorSection = label; section = label; }
        else section = majorSection ? `${majorSection} · ${label}` : label;
        lastEntry = null; continue;
      }
      const paired = line.match(/^(\d{1,3})\s*(?:&|and)\s*(\d{1,3})\s*[.):\s]\s*(.+)$/i);
      if (paired) {
        const val = examCleanAnswerValue(paired[3].replace(/\bIN EITHER ORDER\b/gi, ''));
        if (val) {
          entries.push({ number: Number(paired[1]), section, value: val, sourceLine: item.line });
          entries.push({ number: Number(paired[2]), section, value: val, sourceLine: item.line });
          lastEntry = null; continue;
        }
      }
      const subMatches = [...line.matchAll(/(?:^|\s{2,})(\d{1,3})\.1\s+(.+?)(?=\s{2,}\d{1,3}\.1\s+|$)/g)];
      if (subMatches.length) {
        for (const sm of subMatches) {
          const val = examCleanAnswerValue(sm[2]);
          if (val) entries.push({ number: Number(sm[1]), section, value: val, sourceLine: item.line });
        }
        lastEntry = entries[entries.length - 1] || null; continue;
      }
      const errRow = line.match(/^(\d{1,2})\.\s+\d{1,3}\s+(.+?)\s{2,}(.+)$/);
      if (errRow) {
        entries.push({ number: Number(errRow[1]), section, value: `${examCleanAnswerValue(errRow[2])} -> ${examCleanAnswerValue(errRow[3])} / ${examCleanAnswerValue(errRow[3])}`, sourceLine: item.line });
        lastEntry = null; continue;
      }
      if (/^\d{1,2}[.):]\s+(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE)\b/i.test(line)) {
        majorSection = line.slice(0, 180); section = majorSection; lastEntry = null; continue;
      }
      const marker = /(?:^|[\s|]|(?<=[A-Za-z)]))(?:\b(?:Câu|Question|Q\.?)\s*)?(\d{1,3})\s*(?:[.):]|…+|\.{2,})(?!\d)\s*/gi;
      const matches = []; let m;
      while ((m = marker.exec(line))) matches.push({ number: Number(m[1]), start: m.index, end: marker.lastIndex });
      if (matches.length) {
        for (let i = 0; i < matches.length; i += 1) {
          const value = examCleanAnswerValue(line.slice(matches[i].end, matches[i + 1]?.start ?? line.length));
          if (!value || /^[_\s.…]+$/.test(value) || /^Nội dung đang được cập nhật/i.test(value)) { lastEntry = null; continue; }
          const e = { number: matches[i].number, section, value, sourceLine: item.line };
          entries.push(e);
          lastEntry = matches.length === 1 ? e : null;
        }
        continue;
      }
      const spaceLine = line.replace(/^\d{1,3}\s*-\s*\d{1,3}\s+/, '');
      const multiSpacePairs = [...spaceLine.matchAll(/(?:^|\s{2,})(\d{1,3})\s+([A-J]|TRUE|FALSE|T|F|[A-Za-z0-9('"][^\t|]{0,90}?)(?=\s{2,}\d{1,3}\s+|$)/gi)];
      if (multiSpacePairs.length >= 2 && multiSpacePairs.every(p => Number(p[1]) >= 1 && Number(p[1]) <= 150)) {
        for (const p of multiSpacePairs) {
          const val = examCleanAnswerValue(p[2]);
          if (val && !/^(?:point|points|pts|trang|page)\b/i.test(val)) entries.push({ number: Number(p[1]), section, value: val, sourceLine: item.line });
        }
        lastEntry = null; continue;
      }
      const singleSpace = spaceLine.match(/^(\d{1,3})\s+([A-J]|TRUE|FALSE|T|F|[A-Za-z('"][A-Za-z0-9\s/(),'’\-–—]{0,120})$/i);
      if (singleSpace && Number(singleSpace[1]) >= 1 && Number(singleSpace[1]) <= 150) {
        const val = examCleanAnswerValue(singleSpace[2]);
        if (val && !/^(?:point|points|pts|điểm|trang|page|correct)\b/i.test(val)) {
          const e = { number: Number(singleSpace[1]), section, value: val, sourceLine: item.line };
          entries.push(e); lastEntry = e; continue;
        }
      }
      if (lastEntry && lastEntry.value.length > 3 && !/^[A-J]$/.test(lastEntry.value) && line.length < 140 && !/^\(/.test(line) && !/cho.*điểm/i.test(line) && !/\b[A-D][.):]\s+\S+/.test(line)) {
        lastEntry.value = `${lastEntry.value} ${line}`.replace(/\s+/g, ' ').trim();
      } else {
        lastEntry = null;
      }
    }
  }
  const deduped = [];
  for (const e of entries) {
    if (/\b[A-D][.):]\s+\S+.*\b[B-D][.):]\s+\S+/.test(e.value)) continue;
    if (/^speaker(?:\s*\d+)?$/i.test(e.value)) continue;
    const prev = deduped[deduped.length - 1];
    if (prev && prev.number === e.number && prev.section === e.section && prev.value === e.value) continue;
    deduped.push(e);
  }
  // Reassemble 2-column answer tables flattened row-by-row (e.g. 1, 6, 2, 7, ..., 5, 10)
  // when a contiguous slice with the same section holds distinct numbers spanning a tight range.
  const ordered = [];
  let idx = 0;
  while (idx < deduped.length) {
    let end = idx + 1;
    while (end < deduped.length && deduped[end].section === deduped[idx].section) end += 1;
    const slice = deduped.slice(idx, end);
    const nums = slice.map(x => x.number);
    if (slice.length >= 4 && new Set(nums).size === slice.length && Math.max(...nums) - Math.min(...nums) < slice.length + 4) {
      slice.sort((a, b) => a.number - b.number);
      ordered.push(...slice);
    } else {
      // Check local interleaved 2-column windows inside mixed-number sections
      let k = 0;
      while (k < slice.length) {
        let matchedWin = null;
        for (let w = Math.min(30, slice.length - k); w >= 4; w -= 1) {
          const sub = slice.slice(k, k + w);
          const sNums = sub.map(x => x.number);
          if (new Set(sNums).size === w && Math.max(...sNums) - Math.min(...sNums) === w - 1) {
            const sorted = [...sub].sort((a, b) => a.number - b.number);
            if (sub.some((x, si) => x.number !== sorted[si].number)) { matchedWin = sorted; break; }
          }
        }
        if (matchedWin) { ordered.push(...matchedWin); k += matchedWin.length; }
        else { ordered.push(slice[k]); k += 1; }
      }
    }
    idx = end;
  }
  return ordered;
}
export function examExpandOptionalText(text) {
  const out = new Set();
  const clean = text.trim();
  if (!clean) return [];
  out.add(clean);
  if (/\([^)]+\)/.test(clean)) {
    out.add(clean.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim());
    out.add(clean.replace(/[()]/g, '').replace(/\s+/g, ' ').trim());
  }
  return [...out].filter(Boolean);
}
export const EXAM_JUNK_ANSWER = /^(?:question|answer|answers?)$|nhập\s+question\s+id|question\s+id\s+vào\s+ô\s+search|^nội dung đang được cập nhật/i;
export function examOptionTextKey(text) {
  return examNormalizeText(text, 'case-whitespace-punctuation');
}
// A stored answer line often repeats the option text (optionally with the letter
// in front) or truncates it; both are recoverable without inventing anything.
export function examOptionMatchesText(optionText, storedText) {
  const option = examOptionTextKey(optionText);
  const stored = examOptionTextKey(storedText);
  if (!option || !stored) return false;
  if (option === stored) return true;
  if (option.length >= 5 && stored.endsWith(option)) return true;
  return stored.length >= 6 && (option.startsWith(stored) || stored.startsWith(option));
}
export function examKeyCandidates(value, question) {
  const text = examCleanAnswerValue(value);
  if (!text || EXAM_JUNK_ANSWER.test(text)) {
    return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'junk-value' };
  }
  const choiceLike = question?.responseType === 'choice' || question?.responseType === 'true-false'
    || question?.responseType === 'multiple' || Boolean(question?.options?.length);
  const letterWithNote = text.match(/^([A-J])\s*\([^)]+\)$/);
  const effectiveText = letterWithNote ? letterWithNote[1] : text;
  const letters = effectiveText.match(/^[A-J](?:\s*[,;&/]\s*[A-J])*$/);
  if (letters && choiceLike) {
    const ids = [...new Set(effectiveText.match(/[A-J]/g).map(l => `choice-${l}`))];
    // A letter the question does not offer cannot key it: that was one of the
    // shapes behind the 161 unanswerable items (issue #75).
    const offered = new Set((question.options || []).map(option => option.id));
    if (offered.size && !ids.every(id => offered.has(id))) {
      return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'key-not-an-option' };
    }
    return { candidates: ids, acceptedAlternatives: [], normalization: ids.length > 1 || question?.responseType === 'multiple' ? 'choice-set' : 'choice-id' };
  }
  // Several letters for a single-answer item: the letters belong to different
  // items and the stored row does not say which, so no key can be derived.
  if (/^[A-J](?:\s+[A-J]){1,}$/.test(text) && question?.responseType !== 'multiple') {
    return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'multiple-letters-for-single-item' };
  }
  const tfMatch = text.match(/^(?:(true|t)(?:\s*\/\s*true)?|(false|f)(?:\s*\/\s*false)?)$/i);
  if (tfMatch) {
    const isTrue = Boolean(tfMatch[1]);
    if (question?.responseType === 'true-false' || !question?.options?.length) {
      return { candidates: [isTrue ? 'true' : 'false'], acceptedAlternatives: [], normalization: 'true-false' };
    }
    const tfOpt = (question.options || []).find(o => isTrue
      ? /^(?:t|true)$/i.test(o.label) || /^(?:true)$/i.test(o.text)
      : /^(?:f|false)$/i.test(o.label) || /^(?:false)$/i.test(o.text));
    if (tfOpt) return { candidates: [tfOpt.id], acceptedAlternatives: [], normalization: 'choice-id', recovered: 'tf-pair' };
  }
  if (choiceLike) {
    const lettered = text.match(/^([A-J])\s*[.):-]\s*(.+)$/);
    if (lettered) {
      const option = (question.options || []).find(o => o.label === lettered[1].toUpperCase());
      if (option && examOptionMatchesText(option.text, lettered[2])) {
        return { candidates: [option.id], acceptedAlternatives: [], normalization: 'choice-id', recovered: 'option-line' };
      }
      return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'letter-with-mismatched-text' };
    }
    const exact = (question.options || []).find(o => examOptionMatchesText(o.text, text));
    if (exact) {
      return { candidates: [exact.id], acceptedAlternatives: [], normalization: 'choice-id', recovered: 'option-text' };
    }
    return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'key-not-an-option' };
  }
  const rawParts = text.split(/\s*\/\s*|\s+or\s+|\s*;\s*/i).map(s => s.trim()).filter(Boolean);
  const expanded = [...new Set(rawParts.flatMap(examExpandOptionalText))];
  return {
    candidates: [expanded[0] || text],
    acceptedAlternatives: expanded.slice(1),
    normalization: (expanded[0] || text).split(/\s+/).length >= 4 ? 'case-whitespace-punctuation' : 'case-whitespace'
  };
}
export function examBuildRuns(items) {
  const runs = [];
  for (const item of items) {
    const prev = runs[runs.length - 1];
    if (!prev || item.number < prev.items[prev.items.length - 1].number) {
      runs.push({ section: item.section || '', items: [item] });
    } else if (item.number === prev.items[prev.items.length - 1].number && prev.items.length > 1) {
      runs.push({ section: item.section || '', items: [item] });
    } else {
      prev.items.push(item);
    }
  }
  return runs;
}
export function examEntryCompatibility(entryVal, question) {
  const text = examCleanAnswerValue(entryVal);
  if (!text || EXAM_JUNK_ANSWER.test(text)) return -4;
  const isSingleLetter = /^[A-J]$/.test(text);
  const isMultiLetter = /^[A-J](?:\s*[,;&/]\s*[A-J])+$/.test(text);
  const isTF = /^(?:true|false|t|f|yes|no|not given|ng)$/i.test(text);
  if (question.responseType === 'choice') {
    const letterNote = text.match(/^([A-J])\s*\([^)]+\)$/);
    if (letterNote) return question.options.some(o => o.label === letterNote[1]) ? 3 : 0;
    if (/^(?:t\s*\/\s*true|f\s*\/\s*false)$/i.test(text)) {
      return question.options.some(o => /^(?:t|f|true|false)$/i.test(o.label) || /^(?:true|false)$/i.test(o.text)) ? 3 : 0;
    }
    // An option letter that the question does not offer is not evidence for this
    // question at all (issue #76): it must not make the run look compatible.
    if (isSingleLetter) return question.options.some(o => o.label === text) ? 3 : 0;
    if (isMultiLetter) return 1;
    if (/^[A-J]\s*[.):-]\s*.+$/.test(text)) return question.options.some(o => o.label === text[0]) ? 2 : 0;
    return 0;
  }
  if (question.responseType === 'true-false') return (isTF || isSingleLetter) ? 3 : -1;
  if (question.responseType === 'multiple') return (isMultiLetter || isSingleLetter) ? 3 : -1;
  if (question.responseType === 'essay') return -3;
  if (isSingleLetter && /^[B-D]$/.test(text) && /\b(?:rewrite|similar meaning|second sentence|finish each)\b/i.test(`${question.instruction} ${question.prompt}`)) return -4;
  return 2;
}
export function examSectionAffinity(questionSection, answerSection) {
  const qSkill = examMajorSkill(questionSection);
  const aSkill = examMajorSkill(answerSection);
  if (qSkill && aSkill && qSkill !== aSkill) return -18;
  const qs = normalize(questionSection), as = normalize(answerSection);
  if (!qs || !as) return 0;
  if (qs.includes(as) || as.includes(qs)) return 8;
  const qt = new Set(qs.split(/\s+/).filter(token => token.length > 2 && token !== 'part' && token !== 'section'));
  const at = new Set(as.split(/\s+/).filter(token => token.length > 2 && token !== 'part' && token !== 'section'));
  let shared = 0;
  for (const token of qt) if (at.has(token)) shared += 1;
  if (qSkill && aSkill && qSkill === aSkill) shared += 2;
  const qPart = qs.match(/\b(?:part|section)\s*(\d+|[ivx]+)\b/);
  const aPart = as.match(/\b(?:part|section)\s*(\d+|[ivx]+)\b/);
  if (qPart && aPart) {
    if (qPart[1] === aPart[1]) shared += 2;
    else if (!qSkill || qSkill === aSkill) return -4;
  }
  return shared > 0 ? shared * 4 : 0;
}
export function examAlignQuestionEntries(questions, entries) {
  const result = new Map();
  if (!entries.length || !questions.length) return result;
  const nonEssay = questions.filter(q => q.responseType !== 'essay');
  const qRuns = examBuildRuns(nonEssay);
  const aRuns = examBuildRuns(entries);
  const qNumCounts = new Map();
  for (const q of nonEssay) qNumCounts.set(q.number, (qNumCounts.get(q.number) || 0) + 1);
  const pairAll = (qr, ar) => {
    for (const q of qr.items) {
      const compat = ar.items.filter(e => e.number === q.number && examEntryCompatibility(e.value, q) > 0);
      if (compat.length >= 1) { result.set(q.id, { entry: compat[0], all: compat }); continue; }
      const rawMatches = ar.items.filter(e => e.number === q.number && /^[A-J]$/.test(examCleanAnswerValue(e.value)));
      if (rawMatches.length >= 1 && q.responseType === 'choice') result.set(q.id, { entry: rawMatches[0], all: rawMatches });
    }
  };
  if (qRuns.length === 1 && aRuns.length === 1) {
    pairAll(qRuns[0], aRuns[0]);
    return result;
  }

  const runScore = (qr, ar) => {
    let score = 0, shared = 0;
    const aByNum = new Map();
    for (const e of ar.items) {
      if (!aByNum.has(e.number)) aByNum.set(e.number, []);
      aByNum.get(e.number).push(e);
    }
    for (const q of qr.items) {
      const candidates = aByNum.get(q.number);
      if (!candidates) continue;
      const compatible = candidates.map(e => examEntryCompatibility(e.value, q)).sort((a, b) => b - a)[0] || 0;
      // Only entries that can actually answer the question count as shared
      // evidence. A rewritten sentence cannot key a lettered choice item.
      if (compatible <= 0) continue;
      shared += 1;
      score += 4 + compatible;
    }
    if (!shared) return -Infinity;
    return score + examSectionAffinity(qr.section, ar.section);
  };

  const M = qRuns.length, K = aRuns.length;
  const rawScores = Array.from({ length: M }, (_, qi) => aRuns.map(ar => runScore(qRuns[qi], ar)));
  const scores = Array.from({ length: M }, (_, qi) => aRuns.map((_, ai) => {
    const s = rawScores[qi][ai];
    if (!Number.isFinite(s) || s <= 0) return -Infinity;
    const qPos = M > 1 ? qi / (M - 1) : 0.5;
    const aPos = K > 1 ? ai / (K - 1) : 0.5;
    return s - Math.abs(qPos - aPos) * 0.5;
  }));
  const dp = Array.from({ length: M + 1 }, () => new Float64Array(K + 1));
  const bt = Array.from({ length: M + 1 }, () => Array(K + 1).fill(null));
  for (let i = 1; i <= M; i += 1) {
    for (let j = 1; j <= K; j += 1) {
      dp[i][j] = dp[i - 1][j]; bt[i][j] = ['up'];
      if (dp[i][j - 1] > dp[i][j]) { dp[i][j] = dp[i][j - 1]; bt[i][j] = ['left']; }
      const s = scores[i - 1][j - 1];
      if (Number.isFinite(s) && s > 0) {
        const total = dp[i - 1][j - 1] + s;
        if (total > dp[i][j]) { dp[i][j] = total; bt[i][j] = ['diag', i - 1, j - 1]; }
      }
    }
  }
  let ci = M, cj = K;
  const rawPairs = [];
  const usedQ = new Set(), usedA = new Set();
  while (ci > 0 && cj > 0) {
    const step = bt[ci][cj];
    if (!step) break;
    if (step[0] === 'diag') { rawPairs.push([step[1], step[2]]); usedQ.add(step[1]); usedA.add(step[2]); ci -= 1; cj -= 1; }
    else if (step[0] === 'up') ci -= 1;
    else cj -= 1;
  }
  rawPairs.reverse();
  // Reject any pairing where an unused answer run in the same monotonic interval
  // (prevAi, nextAi) scores identically on the same question run (#76).
  const pairs = rawPairs.filter(([qi, ai], idxInPairs) => {
    const prevAi = idxInPairs > 0 ? rawPairs[idxInPairs - 1][1] : -1;
    const nextAi = idxInPairs + 1 < rawPairs.length ? rawPairs[idxInPairs + 1][1] : K;
    const chosenRaw = rawScores[qi][ai];
    const hasSlotTie = rawScores[qi].some((s, idx) => idx !== ai && idx > prevAi && idx < nextAi && !usedA.has(idx) && s >= chosenRaw);
    if (hasSlotTie) { usedQ.delete(qi); usedA.delete(ai); return false; }
    return true;
  });
  const usedNumsByA = new Map();
  const markPaired = (qi, ai) => {
    const nums = usedNumsByA.get(ai) || new Set();
    const arSub = { section: aRuns[ai].section, items: aRuns[ai].items.filter(e => !nums.has(e.number)) };
    pairAll(qRuns[qi], arSub);
    for (const q of qRuns[qi].items) {
      if (result.has(q.id)) nums.add(q.number);
    }
    usedNumsByA.set(ai, nums);
  };
  for (const [qi, ai] of pairs) markPaired(qi, ai);
  for (let qi = 0; qi < M; qi += 1) {
    if (usedQ.has(qi)) continue;
    let best = -Infinity, second = -Infinity, bestAi = -1;
    for (let ai = 0; ai < K; ai += 1) {
      const taken = usedNumsByA.get(ai);
      const arRem = taken ? { section: aRuns[ai].section, items: aRuns[ai].items.filter(e => !taken.has(e.number)) } : aRuns[ai];
      if (!arRem.items.length) continue;
      const s = runScore(qRuns[qi], arRem);
      if (!Number.isFinite(s) || s <= 0) continue;
      if (s > best) { second = best; best = s; bestAi = ai; }
      else if (s > second) second = s;
    }
    if (bestAi !== -1 && (!Number.isFinite(second) || best - second >= 4)) {
      usedQ.add(qi);
      markPaired(qi, bestAi);
    }
  }

  // Last-resort exact-number match when the question number is globally unique
  // and all matching answer entries agree on one compatible value.
  for (const q of nonEssay) {
    if (result.has(q.id)) continue;
    if ((qNumCounts.get(q.number) || 0) !== 1) continue;
    const m = entries.filter(e => e.number === q.number);
    if (!m.length) continue;
    const distinctVals = new Set(m.map(e => examCleanAnswerValue(e.value)));
    if (distinctVals.size !== 1) continue;
    if (examEntryCompatibility(m[0].value, q) <= 0) continue;
    result.set(q.id, { entry: m[0], all: m });
  }
  return result;
}
// An item can be open-ended without the protected parser typing it `essay`:
// the curated exemption is the authority (`2022/ha-noi/so` Q51 is a 250-word
// essay prompt whose wording the parser does not recognise). Every surface that
// offers essay-format input or advisory rubric feedback keys off this helper,
// so a curated open-ended item never loses the feedback it was promised.
export function examIsEssayItem(question, key = null) {
  if (question?.responseType === 'essay') return true;
  const record = key || question?.answerKey || null;
  // `essayLike` is what a verification record remembers about the curated
  // exemption once a learner correction has made the item scorable again.
  return record?.essayLike === true
    || record?.exemptionCategory === 'open_ended_writing_or_speaking'
    || record?.ungradeableReason === 'essay-open-ended-exempt';
}
export function examEssayRubricSpec(question) {
  const surface = `${question?.instruction || ''} ${question?.prompt || ''}`;
  const rangeMatch = surface.match(/\b(\d{2,3})\s*(?:-|–|to)\s*(\d{2,3})\s*words?\b/i);
  const singleMatch = surface.match(/\b(?:about|approximately|around|at least|no more than|minimum of)?\s*(\d{2,3})\s*words?\b/i);
  const isSpeaking = Boolean(question?.flags?.includes('speaking-rubric-required'));
  let minWords = isSpeaking ? 80 : 120, maxWords = isSpeaking ? 220 : 280;
  if (rangeMatch) { minWords = Math.max(40, Number(rangeMatch[1])); maxWords = Math.max(minWords + 20, Number(rangeMatch[2])); }
  else if (singleMatch && Number(singleMatch[1]) >= 60) { const target = Number(singleMatch[1]); minWords = Math.round(target * 0.8); maxWords = Math.round(target * 1.25); }
  const stop = new Set(['write','essay','paragraph','letter','composition','words','about','following','statement','question','topic','give','reasons','answer','include','relevant','examples','knowledge','experience','opinion','agree','disagree','extent','discuss','views','your','should','least','more','than','from','with','that','this','have','will','what','when','where','which','their','there','people','think','some','others','many','today','nowadays']);
  const keywords = [...new Set((surface.toLowerCase().match(/[a-z]{4,}/g) || []).filter(w => !stop.has(w)))].slice(0, 10);
  return {
    type: isSpeaking ? 'speaking-4-criteria-v1' : 'writing-4-criteria-v1',
    minWords, maxWords, topicKeywords: keywords,
    criteria: [
      { id: 'task_fulfillment', labelVi: 'Đáp ứng yêu cầu đề', labelEn: 'Task fulfillment', max: 0.30 },
      { id: 'organization_coherence', labelVi: 'Bố cục & mạch lạc', labelEn: 'Organization & coherence', max: 0.25 },
      { id: 'lexical_resource', labelVi: 'Vốn từ vựng', labelEn: 'Lexical resource', max: 0.25 },
      { id: 'grammatical_range_accuracy', labelVi: 'Ngữ pháp & câu', labelEn: 'Grammatical range & accuracy', max: 0.20 }
    ]
  };
}
// The rubric reports three separate things — a provisional score, how much the
// app trusts it, and whether a human should review it — because a surface-feature
// heuristic cannot certify an essay as "correct" (issue #78).
// Common English function words. Used only by the essay gibberish gate (see
// gradeExamEssayRubric). Any one of them in a 12+ word ASCII response means prose.
export const EXAM_PROSE_FUNCTION_WORDS = new Set(('a an the and or but if of to in on at by for with from as is are was were be been being '
  + 'it its this that these those i you he she we they me him her us them my your our their not no so do does did have has had '
  + 'will would can could should may might must there here what which who whom when where why how all any some each more most '
  + 'other than then also just about into over after before up down out very').split(' '));
export const EXAM_ESSAY_RUBRIC_THRESHOLDS = Object.freeze({
  correct: 0.6,
  partial: 0.25,
  // Below this share of the prompt's own topic words the response is treated as
  // not addressing the task. One hit is enough to keep a response assessable, so
  // a correct answer worded differently is never punished for paraphrase.
  templateRepeatRatio: 0.35,
  underLengthShare: 0.6
});
export function examRepeatedNgramRatio(tokens, size) {
  if (tokens.length < size * 2) return 0;
  const seen = new Map();
  let repeated = 0;
  for (let i = 0; i + size <= tokens.length; i += 1) {
    const key = tokens.slice(i, i + size).join(' ');
    const count = seen.get(key) || 0;
    if (count >= 1) repeated += 1;
    seen.set(key, count + 1);
  }
  return repeated / (tokens.length - size + 1);
}
export function gradeExamEssayRubric(question, responseText, keyRecord = null) {
  const spec = keyRecord?.rubric || examEssayRubricSpec(question);
  const raw = String(responseText ?? '').trim();
  const tokens = raw.match(/[A-Za-z]+(?:'[A-Za-z]+)*/g) || [];
  const wordCount = tokens.length;
  const zero = (verdict, reason) => ({
    earnedCredit: 0, wordCount, spec, verdict, reason,
    confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW, needsReview: true,
    criteriaScores: spec.criteria.map(c => ({ ...c, earned: 0 }))
  });
  if (wordCount === 0) return zero('empty', 'empty-response');
  const lowerTokens = tokens.map(t => t.toLowerCase());
  const uniqueRatio = new Set(lowerTokens).size / Math.max(1, wordCount);
  if (wordCount < 12 || uniqueRatio < 0.2) return zero('gibberish', 'not-prose');
  // Tightened (2026-12-03): real English prose almost always contains function words.
  // A 12+ word ASCII response with none of them is a word list, not prose. Long
  // responses whose words are almost all distinct are also not prose. Non-ASCII
  // responses (for example Vietnamese with diacritics) skip the function-word test.
  const proseFunctionWords = EXAM_PROSE_FUNCTION_WORDS;
  const asciiOnly = !/[^\x00-\x7F]/.test(raw);
  if (asciiOnly && !lowerTokens.some(t => proseFunctionWords.has(t))) return zero('gibberish', 'not-prose');
  if (wordCount >= 100 && uniqueRatio >= 0.95) return zero('gibberish', 'not-prose');

  const sentences = raw.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  const repeatRatio = examRepeatedNgramRatio(lowerTokens, 6);
  const uniqueSentenceRatio = sentences.length ? new Set(sentences.map(s => s.toLowerCase().replace(/\W+/g, ' ').trim())).size / sentences.length : 1;
  const templateLike = repeatRatio > EXAM_ESSAY_RUBRIC_THRESHOLDS.templateRepeatRatio
    || (sentences.length >= 3 && uniqueSentenceRatio < 0.6);

  // Topic relevance is judged on the prompt's own content words, matched on word
  // stems so inflected forms still count. Zero hits on a task that names real
  // topic words means the response is about something else.
  const kwList = (spec.topicKeywords || []).filter(kw => kw.length >= 4);
  const kwHits = kwList.length
    ? kwList.filter(kw => lowerTokens.some(token => token.startsWith(kw.slice(0, Math.min(5, kw.length))))).length
    : 0;
  const offTopic = kwList.length >= 3 && kwHits === 0;

  const lengthRatio = wordCount / Math.max(1, spec.minWords);
  const lengthScore = lengthRatio >= 0.85
    ? (wordCount <= spec.maxWords * 1.25 ? 1 : Math.max(0.5, 1 - (wordCount - spec.maxWords) / spec.maxWords))
    : Math.max(0, lengthRatio / 0.85);
  const keywordShare = kwList.length ? Math.min(1, kwHits / Math.min(4, kwList.length)) : 1;
  const taskScore = offTopic || templateLike
    ? 0
    : Math.min(0.30, Math.round(0.30 * (0.55 * lengthScore + 0.45 * keywordShare) * 100) / 100);

  const linkers = ['however','moreover','furthermore','therefore','consequently','addition','conclusion','instance','example','although','despite','whereas','while','firstly','secondly','finally','besides','nevertheless','because','since'];
  const linkerHits = linkers.filter(l => lowerTokens.includes(l)).length;
  const paraCount = raw.split(/\n\s*\n/).filter(Boolean).length;
  const orgRatio = Math.min(1, (Math.min(1, sentences.length / 5) * 0.5) + (Math.min(1, linkerHits / 3) * 0.35) + (paraCount >= 2 ? 0.15 : 0.05));
  const orgScore = templateLike ? 0 : Math.min(0.25, Math.round(0.25 * orgRatio * 100) / 100);

  const windowSize = Math.min(40, wordCount);
  let windowUnique = 0;
  for (let i = 0; i <= wordCount - windowSize; i += Math.max(1, Math.floor(windowSize / 2))) {
    windowUnique = Math.max(windowUnique, new Set(lowerTokens.slice(i, i + windowSize)).size / windowSize);
  }
  const longWords = lowerTokens.filter(t => t.length >= 7).length / wordCount;
  const lexRatio = Math.min(1, (Math.min(1, windowUnique / 0.68) * 0.65) + (Math.min(1, longWords / 0.18) * 0.35));
  const lexScore = templateLike ? 0 : Math.min(0.25, Math.round(0.25 * lexRatio * 100) / 100);

  const capSentences = sentences.filter(s => /^[A-Z"“'(]/.test(s)).length / Math.max(1, sentences.length);
  const subord = ['which','that','who','whose','where','when','although','though','unless','whether','provided','if','because','while','whereas'];
  const clauseHits = subord.filter(w => lowerTokens.includes(w)).length;
  const punctEnd = /[.!?]["”')]?$/.test(raw) ? 1 : 0.5;
  const gramRatio = Math.min(1, capSentences * 0.4 + Math.min(1, clauseHits / 3) * 0.4 + punctEnd * 0.2);
  const gramScore = Math.min(0.20, Math.round(0.20 * gramRatio * 100) / 100);

  const lenient = Math.min(1, Math.round((taskScore + orgScore + lexScore + gramScore) * 100) / 100);
  // Repeated/template text is not an answer: it is capped below the "partial"
  // band. A response whose topic cannot be verified is capped at the "partial"
  // band instead of being declared wrong, because a paraphrase that shares no
  // stem with the prompt is not proof of an off-topic answer.
  const earnedCredit = templateLike ? Math.min(0.2, Math.round(lenient * 0.25 * 100) / 100)
    : offTopic ? Math.min(0.25, Math.round(lenient * 0.3 * 100) / 100)
    : lenient;
  const verdict = templateLike ? 'template_not_assessable'
    : offTopic ? 'topic_not_verified'
    : wordCount < spec.minWords * EXAM_ESSAY_RUBRIC_THRESHOLDS.underLengthShare ? 'under_length'
    : 'assessable';
  return {
    earnedCredit, wordCount, spec, verdict,
    reason: verdict === 'topic_not_verified' ? 'topic-relevance-not-verified'
      : verdict === 'template_not_assessable' ? 'repeated-or-template-text'
      : verdict === 'under_length' ? 'below-required-length'
      : 'provisional-surface-rubric',
    topicKeywordHits: kwHits, topicKeywordCount: kwList.length,
    repeatedNgramRatio: Math.round(repeatRatio * 1000) / 1000,
    lengthRatio: Math.round(lengthRatio * 100) / 100,
    confidence: verdict === 'assessable' ? EXAM_CONFIDENCE_LEVELS.LOW : EXAM_CONFIDENCE_LEVELS.VERY_LOW,
    needsReview: true,
    criteriaScores: [
      { ...spec.criteria[0], earned: taskScore },
      { ...spec.criteria[1], earned: orgScore },
      { ...spec.criteria[2], earned: lexScore },
      { ...spec.criteria[3], earned: gramScore }
    ]
  };
}
export function examUnusableKeyRecord({ question, record, baseLimitations, stimulusFallback, verificationStatus, reason, rawValues = [], chosen = null, confidence = 'VERY_LOW' }) {
  const labels = {
    'key-not-an-option': 'The stored answer cannot be expressed as an option of this question (it is not one of the offered ids and does not match an option text).',
    'letter-with-mismatched-text': 'The stored answer names an option letter but the text after it does not match that option, so the answer cannot be trusted.',
    'multiple-letters-for-single-item': 'The stored answer row holds several letters but the item accepts one answer; the mapping between letters and items is not recoverable from the stored text.',
    'junk-value': 'The stored answer is hosting-platform boilerplate rather than an answer.',
    'no-source-answer': 'No answer entry in the stored transcription matches this item, and the app does not guess answers.',
    'stimulus-incomplete': 'The item depends on a picture/diagram/audio that the archive does not contain, so it cannot be answered from the material shown.',
    'option-overflow': 'The transcription merged more than six options into this item (typically a table row or a matching block), so the option set is not a real question and the item is not scored.',
    'incomplete-options': 'The transcription kept only one option for this item, so the question cannot be answered as a real choice item and is not scored.',
    'ocr-structural-defect': 'The stored OCR/transcription dropped option letters or truncated the question stem, so the item cannot be reliably answered as stored and is formally exempt from scoring.'
  };
  const detail = labels[reason] || labels['no-source-answer'];
  const verification = verificationStatus || (reason === 'stimulus-incomplete' ? EXAM_ANSWER_STATUSES.INCOMPLETE : EXAM_ANSWER_STATUSES.MISSING);
  const exempt = reason !== 'no-source-answer';
  const exemptionCategory = !exempt ? null
    : reason === 'stimulus-incomplete' ? 'missing_stimulus'
    : 'structural_transcription_defect';
  return {
    questionId: question.id, number: question.number,
    verificationStatus: verification,
    sourceStatus: reason === 'stimulus-incomplete' ? EXAM_SOURCE_STATUSES.INCOMPLETE : (reason === 'no-source-answer' ? EXAM_SOURCE_STATUSES.INSUFFICIENT : EXAM_SOURCE_STATUSES.INVALID),
    confidence: stimulusFallback === 'missing_diagram_or_figure' || stimulusFallback === 'listening_audio_and_transcript_missing' ? EXAM_CONFIDENCE_LEVELS.VERY_LOW : confidence,
    stimulusFallback,
    candidates: [], acceptedAlternatives: [], normalization: 'none',
    rawAnswer: chosen?.value || null,
    rejectedCandidates: rawValues.slice(0, 6),
    ungradeableReason: reason,
    scorable: false,
    exempt,
    exemptionCategory,
    reasoning: `${detail} The item is reported as ungraded instead of being scored against a guessed answer.`,
    sources: [{ kind: 'stored-answer-entry', url: record?.source || null, locator: chosen ? `answer section, source line ${chosen.sourceLine}` : `question context, source line ${question.sourceLine}` }],
    limitations: [...baseLimitations, detail],
    checkedAt: null
  };
}
