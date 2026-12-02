import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import {
  Printer,
  Plus,
  Trash2,
  FolderOpen,
  Save,
  Eye,
  EyeOff,
  CheckCircle2,
  Upload,
  FileText,
  BookMarked,
  ListChecks,
  HelpCircle,
  Table2,
  PenTool,
  Download,
  ClipboardPaste,
  Type,
  Copy,
  X,
  Search,
  Clock,
  Layers,
  Sparkles,
  Cloud,
  CloudOff,
  Lock,
  ArrowLeft,
  CheckSquare,
  Calculator
} from 'lucide-react';

// --- Section Types for Textbook Exercises ---
const SECTION_TYPES = [
  { id: 'short_qa', label: 'Short / Broad Q&A', icon: HelpCircle },
  { id: 'fill_blanks', label: 'Fill in the Blanks', icon: PenTool },
  { id: 'true_false', label: 'True / False', icon: CheckCircle2 },
  { id: 'matching', label: 'Match Column A & B', icon: Table2 },
  { id: 'mcq', label: 'Multiple Choice (MCQ)', icon: ListChecks },
  { id: 'word_meaning', label: 'Word Meanings / Sentences', icon: Type },
  { id: 'word_meaning_only', label: 'Word Meaning', icon: Type },
  { id: 'make_sentence', label: 'Make Sentence', icon: PenTool },
  { id: 'math_box', label: 'Math / Work Space', icon: FileText },
  { id: 'math_vertical', label: 'Vertical Math (Column)', icon: Calculator },
  { id: 'math_missing_digit', label: 'Missing Digit Math', icon: Calculator },
  { id: 'passage_cloze', label: 'Passage / Cloze', icon: BookMarked },
  { id: 'tick_sentence', label: 'Tick Correct Sentence', icon: CheckSquare },
  { id: 'inline_choice', label: 'Inline Tick Boxes', icon: CheckSquare },
  { id: 'passage_split_box', label: 'Passage (Split-Box)', icon: BookMarked }
];

// --- Starter Textbook Chapter (Works 100% Offline) ---
const DEFAULT_WORKSHEET = {
  id: 'default-sci-ch4',
  updatedAt: '2026-11-15T12:00:00.000Z',
  header: {
    title: 'HOMEWORK PRACTICE SHEET',
    studentName: 'Wafi',
    grade: 'Grade 3',
    subject: 'Science',
    chapter: 'Chapter 4: Water for Life (Book Exercise)'
  },
  sections: []
};

const STORAGE_KEY_BANK = 'wafi_hybrid_book_bank_v2';
const STORAGE_KEY_ACTIVE = 'wafi_hybrid_active_sheet_v2';

// --- Print and Layout Budget Constants (A4 Interior Height: 274.5mm) ---
export const TARGET_INTERIOR_MM = 271.5; // Leaves safe 3.0mm buffer inside 274.5mm container
export const A4_CONTENT_BUDGET_MM = 271.5;
export const PAGE_1_HEADER_MM = 34.5;
export const PX_TO_MM = 25.4 / 96;

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

/**
 * Parse text with **bold** and ++underline++ inline formatting into segments
 * Returns array of { text: string, bold?: boolean, underline?: boolean }
 */
export function parseFormattedText(text) {
  if (!text) return [];
  // Split on both **bold** and ++underline++ patterns
  const parts = text.split(/(\*\*[^*]+\*\*|\+\+[^+]+\+\+)/g);
  return parts
    .map(part => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return { text: part.slice(2, -2), bold: true };
      }
      if (part.startsWith('++') && part.endsWith('++')) {
        return { text: part.slice(2, -2), underline: true };
      }
      return { text: part };
    })
    .filter(p => p.text);
}

/**
 * Backward compatibility wrapper for parseBoldText
 * Returns array of { text: string, bold: boolean }
 */
export function parseBoldText(text) {
  return parseFormattedText(text).map(seg => ({
    text: seg.text,
    bold: seg.bold || false
  }));
}

/**
 * Estimate height of section-level reference note in mm
 * Returns 0 if referenceNote is empty or whitespace-only
 */
export function estimateReferenceNoteMm(referenceNote) {
  if (!referenceNote?.trim()) return 0;
  const refLen = referenceNote.length;
  const refWrappedLines = Math.max(1, Math.ceil(refLen / 76));
  return refWrappedLines * 5.2 + 5 + 3; // text + padding + margin
}

export function estimateItemHeightMm(sectionType, item) {
  const promptLen = (item.prompt || item.passage || '').length;
  const wrappedTextLines = Math.max(1, Math.ceil(promptLen / 76));

  switch (sectionType) {
    case 'fill_blanks':
      return wrappedTextLines * 8.2 + 3.8;
    case 'true_false':
      return wrappedTextLines * 5.0 + 4.2;
    case 'short_qa': {
      // Account for explicit \n newlines in prompt plus wrapped text
      const explicitLines = (item.prompt || '').split(/\r?\n/).length;
      const totalPromptLines = Math.max(1, Math.ceil(promptLen / 76)) + (explicitLines - 1);
      return totalPromptLines * 5.8 + (Number(item.lines) || 3) * 10.5 + 4.2;
    }
    case 'mcq':
      return wrappedTextLines * 5.8 + 13.5;
    case 'math_box':
      return wrappedTextLines * 5.4 + (Number(item.boxHeight) || 26) + 4;
    case 'math_vertical': {
      const numbers = (item.numbers || []).filter(n => n && n.trim());
      const maxRows = Math.max(1, numbers.length);
      return maxRows * 5.8 + 14;
    }
    case 'math_missing_digit': {
      const rows = (item.rows || []).filter(r => r && r.trim());
      const maxRows = Math.max(1, rows.length) + 2; // rows + result + answer
      return maxRows * 7.5 + 12;
    }
    case 'passage_cloze': {
      let totalHeight = wrappedTextLines * 7.4 + 6;
      // Add reference passage height if present
      if (item.referencePassage?.trim()) {
        const refLen = (item.referencePassage || '').length;
        const refWrappedLines = Math.max(1, Math.ceil(refLen / 76));
        const refBoxHeight = refWrappedLines * 5.2 + 5 + 3; // text + padding + margin below box
        totalHeight += refBoxHeight;
      }
      return totalHeight;
    }
    case 'matching':
      return 7.6 + (item && item.left ? 8.5 : 0);
    case 'word_meaning':
      return 7.6;
    case 'word_meaning_only':
      return 9.5;
    case 'make_sentence':
      return 10.5;
    case 'tick_sentence': {
      const sentenceALen = (item.sentenceA || '').length;
      const sentenceBLen = (item.sentenceB || '').length;
      const wrappedA = Math.ceil(sentenceALen / 76);
      const wrappedB = Math.ceil(sentenceBLen / 76);
      return (Math.max(1, wrappedA) + Math.max(1, wrappedB)) * 5.7 + 4.2;
    }
    case 'inline_choice': {
      const sentenceLen = (item.sentence || '').length;
      const wrappedLines = Math.max(1, Math.ceil(sentenceLen / 76));
      // Estimate inline boxes: ~11mm per box pair (2-row table)
      const boxCount = (item.sentence || '').match(/\[[^\]]+\]/g)?.length || 0;
      const inlineBoxHeight = boxCount > 0 ? 11.5 : 0;
      return wrappedLines * 5.7 + inlineBoxHeight + 3.5;
    }
    case 'passage_split_box': {
      // Passage with inline [option1 | option2] boxes (single-row horizontal)
      const passageLen = (item.passage || '').length;
      const wrappedLines = Math.max(1, Math.ceil(passageLen / 76));
      // Single-row boxes are ~4-5mm height, much shorter than 2-row vertical boxes
      const boxCount = (item.passage || '').match(/\[[^\]]+\]/g)?.length || 0;
      const inlineBoxHeight = boxCount > 0 ? 4.5 : 0;
      return wrappedLines * 7.8 + inlineBoxHeight + 2;
    }
    default:
      return wrappedTextLines * 5.5 + 5;
  }
}

export function formatLastModified(dateString) {
  if (!dateString) return 'Recently';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return 'Recently';
    return d.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return 'Recently';
  }
}

export function countWorksheetItems(sheet) {
  if (!sheet || !Array.isArray(sheet.sections)) return 0;
  return sheet.sections.reduce((total, sec) => total + (sec.items?.length || 0), 0);
}

/**
 * Shared CSS Grid renderer for math_missing_digit items
 * Uses true CSS Grid with fixed column widths to ensure pixel-perfect alignment
 * across all rendering contexts (live preview, print area, PDF, answer key)
 */
export function renderMissingDigitMathGrid(item, renderContext = 'html') {
  // Parse rows and resultRow, replace '_' with '□'
  const rows = (item.rows || []).map(r => String(r).trim()).filter(Boolean);
  const resultRow = String(item.resultRow || '').trim();
  
  // Compute maxCols for strict alignment
  const maxCols = Math.max(...rows.map(r => r.length), resultRow.length, 1);
  
  // Left-pad all rows to maxCols
  const paddedRows = rows.map(r => r.padStart(maxCols, ' '));
  const paddedResultRow = resultRow.padStart(maxCols, ' ');
  
  // Helper to render a single cell (20px × 20px box or digit)
  const renderCell = (char, cellIdx) => {
    if (char === '□' || char === '_') {
      return (
        <span 
          key={`cell-${cellIdx}`}
          style={{ 
            width: '20px', 
            height: '20px',
            border: '1.5px solid #475569', 
            borderRadius: '3px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#fff',
            flexShrink: 0
          }}
        >
          &nbsp;
        </span>
      );
    }
    if (char === ' ') {
      return (
        <span 
          key={`space-${cellIdx}`}
          style={{ 
            width: '20px', 
            height: '20px',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0
          }}
        >
          &nbsp;
        </span>
      );
    }
    // Digit
    return (
      <span 
        key={`digit-${cellIdx}`}
        style={{ 
          width: '20px', 
          height: '20px',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontWeight: 600,
          fontVariantNumeric: 'tabular-nums',
          flexShrink: 0,
          lineHeight: 1
        }}
      >
        {char}
      </span>
    );
  };

  return {
    maxCols,
    paddedRows,
    paddedResultRow,
    renderCell,
    operator: item.operator || '−'
  };
}

/**
 * Parse inline choice sentence into segments and option groups
 * Returns array of { type: 'text'|'options', content: string | Array<string> }
 * Example: "Jakarta is [Indonesia | Rep. Indonesia]" → 
 *   [{ type: 'text', content: 'Jakarta is ' }, { type: 'options', content: ['Indonesia', 'Rep. Indonesia'] }]
 */
export function parseInlineChoiceSentence(sentence) {
  if (!sentence) return [];
  const parts = sentence.split(/(\[[^\]]+\])/g);
  return parts.map(part => {
    if (part.startsWith('[') && part.endsWith(']')) {
      const optText = part.slice(1, -1);
      const options = optText.split('|').map(o => o.trim());
      return { type: 'options', content: options };
    }
    return { type: 'text', content: part };
  }).filter(p => p.content || p.type === 'options');
}

// Fallback heuristic pagination for instant SSR and initial render
export function paginateWorksheet(worksheet) {
  if (!worksheet || !Array.isArray(worksheet.sections)) return [];
  
  // If sections are empty, return a single blank page so header is still displayed
  if (worksheet.sections.length === 0) {
    return [{ pageNumber: 1, sections: [] }];
  }
  
  const pages = [];
  let currentPage = { pageNumber: 1, sections: [] };
  let remainingMm = A4_CONTENT_BUDGET_MM - PAGE_1_HEADER_MM;

  const pushNewPage = () => {
    if (currentPage.sections.length > 0) {
      pages.push(currentPage);
    }
    currentPage = { pageNumber: pages.length + 1, sections: [] };
    remainingMm = A4_CONTENT_BUDGET_MM;
  };

  for (const section of worksheet.sections) {
    const sectionHeaderMm =
      section.type === 'matching' || section.type === 'word_meaning' || section.type === 'word_meaning_only' || section.type === 'make_sentence' ? 15.5 : 9.0;
    const refNoteMm = estimateReferenceNoteMm(section.referenceNote);
    const totalHeaderMm = sectionHeaderMm + refNoteMm;

    if (!section.items || section.items.length === 0) {
      if (remainingMm < totalHeaderMm) pushNewPage();
      currentPage.sections.push({
        ...section,
        startIndex: 0,
        isContinuation: false,
        items: []
      });
      remainingMm -= totalHeaderMm + 4 + (Number(section.bottomSpace) || 0) * PX_TO_MM;
      continue;
    }

    if (section.type === 'matching' || section.type === 'word_meaning' || section.type === 'word_meaning_only' || section.type === 'make_sentence') {
      const totalMatchingMm =
        totalHeaderMm +
        section.items.reduce((sum, it) => sum + estimateItemHeightMm(section.type, it), 0) +
        4 +
        (Number(section.bottomSpace) || 0) * PX_TO_MM;
      if (remainingMm < totalMatchingMm && currentPage.sections.length > 0) {
        pushNewPage();
      }
    }

    let itemIdx = 0;
    let isContinuation = false;

    // For math_vertical, process items in row chunks
    if (section.type === 'math_vertical') {
      const cols = Number(section.columnsPerRow) || 3;
      const ROW_GAP_MM = 14 * PX_TO_MM; // 14px row gap = ~3.7mm
      const FIRST_ROW_MARGIN_MM = 8 * PX_TO_MM; // 8px top margin = ~2.1mm
      
      while (itemIdx < section.items.length) {
        const headerCost = isContinuation ? 10 : totalHeaderMm;
        
        // Estimate first row height using max (not average) of item heights
        const firstRowEndIdx = Math.min(itemIdx + cols, section.items.length);
        const firstRowItems = section.items.slice(itemIdx, firstRowEndIdx);
        const estimatedRowHeightMm = Math.max(...firstRowItems.map(it => estimateItemHeightMm(section.type, it)));
        const firstRowTopMarginMm = !isContinuation ? FIRST_ROW_MARGIN_MM : 0;
        const firstRowMm = estimatedRowHeightMm + firstRowTopMarginMm;
        
        if (remainingMm < headerCost + firstRowMm && currentPage.sections.length > 0) {
          pushNewPage();
          isContinuation = false;
        }

        remainingMm -= headerCost;
        
        const pageItems = [];
        const startIndex = itemIdx;
        let pageUsedSecMm = headerCost;
        let pageRowsCount = 0;

        // Add complete rows
        while (itemIdx < section.items.length) {
          const rowEndIdx = Math.min(itemIdx + cols, section.items.length);
          const rowItems = section.items.slice(itemIdx, rowEndIdx);
          
          // Estimate row height using max (not average) of item heights
          const rowHeightEst = Math.max(...rowItems.map(it => estimateItemHeightMm(section.type, it)));
          const rowGapMm = pageRowsCount === 0 ? FIRST_ROW_MARGIN_MM : ROW_GAP_MM;
          const rowMm = rowGapMm + rowHeightEst;

          if (remainingMm - pageUsedSecMm < rowMm && pageItems.length > 0) {
            break;
          }

          for (const item of rowItems) {
            pageItems.push(item);
          }
          pageUsedSecMm += rowMm;
          pageRowsCount += 1;
          itemIdx += cols;
        }

        currentPage.sections.push({
          ...section,
          startIndex,
          isContinuation,
          items: pageItems
        });

        pageUsedSecMm += 4; // SEC_GAP_MM
        pageUsedSecMm += (Number(section.bottomSpace) || 0) * PX_TO_MM;
        remainingMm -= pageUsedSecMm;

        if (itemIdx < section.items.length) {
          pushNewPage();
          isContinuation = true;
        }
      }
      continue; // Skip to next section
    }

    // For math_missing_digit, process items in row chunks (3-column grid)
    if (section.type === 'math_missing_digit') {
      const cols = Number(section.columnsPerRow) || 3;
      const ROW_GAP_MM = 14 * PX_TO_MM; // 14px row gap = ~3.7mm
      const FIRST_ROW_MARGIN_MM = 8 * PX_TO_MM; // 8px top margin = ~2.1mm
      
      while (itemIdx < section.items.length) {
        const headerCost = isContinuation ? 10 : totalHeaderMm;
        
        // Estimate first row height
        const firstRowEndIdx = Math.min(itemIdx + cols, section.items.length);
        const firstRowItems = section.items.slice(itemIdx, firstRowEndIdx);
        const estimatedRowHeightMm = Math.max(...firstRowItems.map(it => estimateItemHeightMm(section.type, it)));
        const firstRowTopMarginMm = !isContinuation ? FIRST_ROW_MARGIN_MM : 0;
        const firstRowMm = estimatedRowHeightMm + firstRowTopMarginMm;
        
        if (remainingMm < headerCost + firstRowMm && currentPage.sections.length > 0) {
          pushNewPage();
          isContinuation = false;
        }

        remainingMm -= headerCost;
        
        const pageItems = [];
        const startIndex = itemIdx;
        let pageUsedSecMm = headerCost;
        let pageRowsCount = 0;

        // Add complete rows
        while (itemIdx < section.items.length) {
          const rowEndIdx = Math.min(itemIdx + cols, section.items.length);
          const rowItems = section.items.slice(itemIdx, rowEndIdx);
          
          // Estimate row height
          const rowHeightEst = Math.max(...rowItems.map(it => estimateItemHeightMm(section.type, it)));
          const rowGapMm = pageRowsCount === 0 ? FIRST_ROW_MARGIN_MM : ROW_GAP_MM;
          const rowMm = rowGapMm + rowHeightEst;

          if (remainingMm - pageUsedSecMm < rowMm && pageItems.length > 0) {
            break;
          }

          for (const item of rowItems) {
            pageItems.push(item);
          }
          pageUsedSecMm += rowMm;
          pageRowsCount += 1;
          itemIdx += cols;
        }

        currentPage.sections.push({
          ...section,
          startIndex,
          isContinuation,
          items: pageItems
        });

        pageUsedSecMm += 4; // SEC_GAP_MM
        remainingMm -= pageUsedSecMm;

        if (itemIdx < section.items.length) {
          pushNewPage();
          isContinuation = true;
        }
      }
      continue; // Skip to next section
    }

    // Non-atomic, non-math_vertical sections: item-by-item
    while (itemIdx < section.items.length) {
      const firstItemMm = estimateItemHeightMm(section.type, section.items[itemIdx]);
      const minNeededMm = (isContinuation ? 10 : totalHeaderMm) + firstItemMm;

      if (remainingMm < minNeededMm && currentPage.sections.length > 0) {
        pushNewPage();
      }

      const headerCost = isContinuation ? 10 : totalHeaderMm;
      remainingMm -= headerCost;

      const pageItems = [];
      const startIndex = itemIdx;

      while (itemIdx < section.items.length) {
        const itemMm = estimateItemHeightMm(section.type, section.items[itemIdx]);
        if (remainingMm < itemMm && pageItems.length > 0) {
          break;
        }
        pageItems.push(section.items[itemIdx]);
        remainingMm -= itemMm;
        itemIdx += 1;
      }

      currentPage.sections.push({
        ...section,
        startIndex,
        isContinuation,
        items: pageItems
      });

      remainingMm -= 4;
      remainingMm -= (Number(section.bottomSpace) || 0) * PX_TO_MM;
      isContinuation = true;
    }
  }

  if (currentPage.sections.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  return pages;
}

// True Height Measurement & Greedy Slicing against TARGET_INTERIOR_MM (271.5mm)
export function measureAndPaginate(container, sheet, showHeader = true) {
  if (!container || !sheet || !Array.isArray(sheet.sections)) {
    return paginateWorksheet(sheet);
  }

  // If sections are empty, return a single page with header so it displays
  if (sheet.sections.length === 0) {
    return [{ pageNumber: 1, sections: [] }];
  }

  const pages = [];
  let currentPage = { pageNumber: 1, sections: [] };
  let currentUsedMm = 0;

  // 1. Header measurement (Page 1)
  if (showHeader) {
    const headerEl = container.querySelector('[data-measure-role="header"]');
    if (headerEl) {
      const rectH = headerEl.getBoundingClientRect().height * PX_TO_MM;
      const style = window.getComputedStyle(headerEl);
      const mt = (parseFloat(style.marginTop) || 0) * PX_TO_MM;
      const mb = (parseFloat(style.marginBottom) || 0) * PX_TO_MM;
      currentUsedMm += mt + rectH + mb;
    }
  }

  const pushNewPage = () => {
    currentPage.predictedHeightMm = currentUsedMm;
    pages.push(currentPage);
    currentPage = { pageNumber: pages.length + 1, sections: [] };
    currentUsedMm = 0;
  };

  const SEC_GAP_MM = 18 * PX_TO_MM; // margin-bottom: 18px

  sheet.sections.forEach((sec, secIdx) => {
    const secHeaderEl = container.querySelector(`[data-measure-section-header="${secIdx}"]`);
    const contHeaderEl = container.querySelector(`[data-measure-section-cont-header="${secIdx}"]`);

    const getHeaderFootprintMm = (el) => {
      if (!el) return 10.5;
      const rectH = el.getBoundingClientRect().height * PX_TO_MM;
      const style = window.getComputedStyle(el);
      const mt = (parseFloat(style.marginTop) || 0) * PX_TO_MM;
      const mb = (parseFloat(style.marginBottom) || 0) * PX_TO_MM;
      return mt + rectH + mb;
    };

    const normalHeaderMm = getHeaderFootprintMm(secHeaderEl);
    const contHeaderMm = getHeaderFootprintMm(contHeaderEl);

    // Empty section
    if (!sec.items || sec.items.length === 0) {
      const sectionTotalMm = normalHeaderMm + SEC_GAP_MM + (Number(sec.bottomSpace) || 0) * PX_TO_MM;
      if (currentUsedMm + sectionTotalMm > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
        pushNewPage();
      }
      currentPage.sections.push({
        ...sec,
        startIndex: 0,
        isContinuation: false,
        items: []
      });
      currentUsedMm += sectionTotalMm;
      return;
    }

    // Atomic sections (matching, word_meaning, word_meaning_only, make_sentence): keep intact on one page unless taller than full page
    if (sec.type === 'matching' || sec.type === 'word_meaning' || sec.type === 'word_meaning_only' || sec.type === 'make_sentence') {
      const atomicEl = container.querySelector(`[data-measure-atomic="${secIdx}"]`);
      let atomicMm = 0;
      if (atomicEl) {
        const rectH = atomicEl.getBoundingClientRect().height * PX_TO_MM;
        const style = window.getComputedStyle(atomicEl);
        const mt = (parseFloat(style.marginTop) || 0) * PX_TO_MM;
        const mb = (parseFloat(style.marginBottom) || 0) * PX_TO_MM;
        atomicMm = mt + rectH + mb;
      }
      const sectionTotalMm = normalHeaderMm + atomicMm + SEC_GAP_MM + (Number(sec.bottomSpace) || 0) * PX_TO_MM;

      if (currentUsedMm + sectionTotalMm > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
        pushNewPage();
      }

      currentPage.sections.push({
        ...sec,
        startIndex: 0,
        isContinuation: false,
        items: [...sec.items]
      });
      currentUsedMm += sectionTotalMm;
      return;
    }

    // Non-atomic sections: item-by-item measurement with margin collapsing
    let itemIdx = 0;
    let isContinuation = false;

    // For math_vertical, process items in row chunks
    if (sec.type === 'math_vertical') {
      const cols = Number(sec.columnsPerRow) || 3;
      const ROW_GAP_MM = 14 * PX_TO_MM; // 14px row gap = ~3.7mm
      const FIRST_ROW_MARGIN_MM = 8 * PX_TO_MM; // 8px top margin = ~2.1mm

      while (itemIdx < sec.items.length) {
        const headerCostMm = isContinuation ? contHeaderMm : normalHeaderMm;

        // Measure first row height
        const firstRowEndIdx = Math.min(itemIdx + cols, sec.items.length);
        let firstRowHeightMm = 0;
        for (let i = itemIdx; i < firstRowEndIdx; i++) {
          const itemEl = container.querySelector(`[data-measure-item="${secIdx}-${i}"]`);
          const rectH = itemEl ? itemEl.getBoundingClientRect().height * PX_TO_MM : 20;
          firstRowHeightMm = Math.max(firstRowHeightMm, rectH);
        }
        
        const firstRowTopMarginMm = !isContinuation ? FIRST_ROW_MARGIN_MM : 0;
        const minNeededMm = headerCostMm + firstRowTopMarginMm + firstRowHeightMm;

        if (currentUsedMm + minNeededMm > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
          pushNewPage();
          isContinuation = false;
        }

        const activeHeaderCostMm = isContinuation ? contHeaderMm : normalHeaderMm;
        let pageUsedSecMm = activeHeaderCostMm;
        const pageItems = [];
        const startIndex = itemIdx;
        let pageRowsCount = 0;

        // Add complete rows to page
        while (itemIdx < sec.items.length) {
          const rowEndIdx = Math.min(itemIdx + cols, sec.items.length);
          
          // Measure the current row
          let rowHeightMm = 0;
          for (let i = itemIdx; i < rowEndIdx; i++) {
            const itemEl = container.querySelector(`[data-measure-item="${secIdx}-${i}"]`);
            const rectH = itemEl ? itemEl.getBoundingClientRect().height * PX_TO_MM : 20;
            rowHeightMm = Math.max(rowHeightMm, rectH);
          }
          
          // Add gap: first row has top margin, subsequent rows have gap
          const rowGapMm = pageRowsCount === 0 ? FIRST_ROW_MARGIN_MM : ROW_GAP_MM;
          const rowTotalMm = rowGapMm + rowHeightMm;

          // Check if row fits on current page
          if (currentUsedMm + pageUsedSecMm + rowTotalMm > TARGET_INTERIOR_MM && pageItems.length > 0) {
            break;
          }

          // Add row items to page
          for (let i = itemIdx; i < rowEndIdx; i++) {
            pageItems.push(sec.items[i]);
          }
          pageUsedSecMm += rowTotalMm;
          pageRowsCount += 1;
          itemIdx += cols;
        }

        currentPage.sections.push({
          ...sec,
          startIndex,
          isContinuation,
          items: pageItems
        });

        pageUsedSecMm += SEC_GAP_MM;
        pageUsedSecMm += (Number(sec.bottomSpace) || 0) * PX_TO_MM;
        currentUsedMm += pageUsedSecMm;

        if (itemIdx < sec.items.length) {
          pushNewPage();
          isContinuation = true;
        }
      }
      return; // Skip to next section
    }

    // For math_missing_digit, process items in row chunks (3-column grid)
    if (sec.type === 'math_missing_digit') {
      const cols = Number(sec.columnsPerRow) || 3;
      const ROW_GAP_MM = 14 * PX_TO_MM; // 14px row gap = ~3.7mm
      const FIRST_ROW_MARGIN_MM = 8 * PX_TO_MM; // 8px top margin = ~2.1mm

      while (itemIdx < sec.items.length) {
        const headerCostMm = isContinuation ? contHeaderMm : normalHeaderMm;

        // Measure first row height
        const firstRowEndIdx = Math.min(itemIdx + cols, sec.items.length);
        let firstRowHeightMm = 0;
        for (let i = itemIdx; i < firstRowEndIdx; i++) {
          const itemEl = container.querySelector(`[data-measure-item="${secIdx}-${i}"]`);
          const rectH = itemEl ? itemEl.getBoundingClientRect().height * PX_TO_MM : 20;
          firstRowHeightMm = Math.max(firstRowHeightMm, rectH);
        }
        
        const firstRowTopMarginMm = !isContinuation ? FIRST_ROW_MARGIN_MM : 0;
        const minNeededMm = headerCostMm + firstRowTopMarginMm + firstRowHeightMm;

        if (currentUsedMm + minNeededMm > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
          pushNewPage();
          isContinuation = false;
        }

        const activeHeaderCostMm = isContinuation ? contHeaderMm : normalHeaderMm;
        let pageUsedSecMm = activeHeaderCostMm;
        const pageItems = [];
        const startIndex = itemIdx;
        let pageRowsCount = 0;

        // Add complete rows to page
        while (itemIdx < sec.items.length) {
          const rowEndIdx = Math.min(itemIdx + cols, sec.items.length);
          
          // Measure the current row
          let rowHeightMm = 0;
          for (let i = itemIdx; i < rowEndIdx; i++) {
            const itemEl = container.querySelector(`[data-measure-item="${secIdx}-${i}"]`);
            const rectH = itemEl ? itemEl.getBoundingClientRect().height * PX_TO_MM : 20;
            rowHeightMm = Math.max(rowHeightMm, rectH);
          }
          
          // Add gap: first row has top margin, subsequent rows have gap
          const rowGapMm = pageRowsCount === 0 ? FIRST_ROW_MARGIN_MM : ROW_GAP_MM;
          const rowTotalMm = rowGapMm + rowHeightMm;

          // Check if row fits on current page
          if (currentUsedMm + pageUsedSecMm + rowTotalMm > TARGET_INTERIOR_MM && pageItems.length > 0) {
            break;
          }

          // Add row items to page
          for (let i = itemIdx; i < rowEndIdx; i++) {
            pageItems.push(sec.items[i]);
          }
          pageUsedSecMm += rowTotalMm;
          pageRowsCount += 1;
          itemIdx += cols;
        }

        currentPage.sections.push({
          ...sec,
          startIndex,
          isContinuation,
          items: pageItems
        });

        pageUsedSecMm += SEC_GAP_MM;
        pageUsedSecMm += (Number(sec.bottomSpace) || 0) * PX_TO_MM;
        currentUsedMm += pageUsedSecMm;

        if (itemIdx < sec.items.length) {
          pushNewPage();
          isContinuation = true;
        }
      }
      return; // Skip to next section
    }
    while (itemIdx < sec.items.length) {
      const headerCostMm = isContinuation ? contHeaderMm : normalHeaderMm;

      const firstItemEl = container.querySelector(`[data-measure-item="${secIdx}-${itemIdx}"]`);
      const firstItemRectH = firstItemEl ? firstItemEl.getBoundingClientRect().height * PX_TO_MM : 20;

      const minNeededMm = headerCostMm + firstItemRectH;

      if (currentUsedMm + minNeededMm > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
        pushNewPage();
      }

      const activeHeaderCostMm = isContinuation ? contHeaderMm : normalHeaderMm;
      let pageUsedSecMm = activeHeaderCostMm;
      const pageItems = [];
      const startIndex = itemIdx;
      let prevItemMbPx = 0;

      while (itemIdx < sec.items.length) {
        const itemEl = container.querySelector(`[data-measure-item="${secIdx}-${itemIdx}"]`);
        const rectH = itemEl ? itemEl.getBoundingClientRect().height * PX_TO_MM : 20;
        const style = itemEl ? window.getComputedStyle(itemEl) : null;
        const mtPx = style ? (parseFloat(style.marginTop) || 0) : 0;
        const mbPx = style ? (parseFloat(style.marginBottom) || 0) : 0;

        const collapsedGapPx = pageItems.length === 0 ? mtPx : Math.max(prevItemMbPx, mtPx);
        const itemDeltaMm = (collapsedGapPx * PX_TO_MM) + rectH;

        if (currentUsedMm + pageUsedSecMm + itemDeltaMm > TARGET_INTERIOR_MM && pageItems.length > 0) {
          break;
        }

        pageItems.push(sec.items[itemIdx]);
        pageUsedSecMm += itemDeltaMm;
        prevItemMbPx = mbPx;
        itemIdx++;
      }

      currentPage.sections.push({
        ...sec,
        startIndex,
        isContinuation,
        items: pageItems
      });

      pageUsedSecMm += SEC_GAP_MM;
      pageUsedSecMm += (Number(sec.bottomSpace) || 0) * PX_TO_MM;
      currentUsedMm += pageUsedSecMm;

      if (itemIdx < sec.items.length) {
        pushNewPage();
        isContinuation = true;
      }
    }
  });

  if (currentPage.sections.length > 0 || pages.length === 0) {
    currentPage.predictedHeightMm = currentUsedMm;
    pages.push(currentPage);
  }

  return pages;
}

// --- Question + Answer Solved Item Resolution Helper for all 9 Section Types ---
export function resolveSolvedItem(section, item, idx) {
  if (!section || !item) {
    return {
      type: 'unknown',
      itemIndex: idx,
      question: '',
      answer: '',
      displayAnswer: '',
      explanation: ''
    };
  }

  const type = section.type;
  const explanation = (item.explanation && String(item.explanation).trim()) || '';

  switch (type) {
    case 'short_qa':
    case 'math_box': {
      const question = item.prompt || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(No answer provided)';
      return {
        type,
        itemIndex: idx,
        question,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'fill_blanks': {
      const rawPrompt = item.prompt || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answerSegments = rawAns
        ? rawAns.split(/[,/|]/).map((s) => s.trim()).filter(Boolean)
        : [];

      let blankCounter = 0;
      const parts = rawPrompt.split(/(_+)/g).map((part) => {
        if (/^_+$/.test(part)) {
          let fillText = '';
          if (answerSegments.length > 0) {
            fillText = answerSegments[blankCounter] !== undefined
              ? answerSegments[blankCounter]
              : (answerSegments.length === 1 ? answerSegments[0] : part);
          }
          blankCounter++;
          return {
            text: fillText || part,
            isAnswer: Boolean(fillText),
            isBlank: !fillText,
            originalBlank: part
          };
        }
        return {
          text: part,
          isAnswer: false,
          isBlank: false
        };
      });

      const fullSentence = parts.map((p) => p.text).join('');
      return {
        type,
        itemIndex: idx,
        question: rawPrompt,
        answer: rawAns || '(No answer provided)',
        parts,
        fullSentence,
        displayAnswer: fullSentence,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'true_false': {
      const question = item.prompt || '';
      const rawAns = item.answer && String(item.answer).trim();
      const ansVal = rawAns || 'True';
      return {
        type,
        itemIndex: idx,
        question,
        answer: ansVal,
        displayAnswer: `[ ${ansVal} ]`,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'matching': {
      const left = item.left || '';
      const right = item.right || '';
      const rawAns = item.answer && String(item.answer).trim();

      let matchedRightText = '';
      if (rawAns && section.items) {
        const letterMatch = rawAns.match(/(?:->|-|:|\s|^)\s*([a-zA-Z])(?:\.|\)|$|\s)/) || rawAns.match(/[a-zA-Z]/);
        if (letterMatch) {
          const letter = letterMatch[1].toLowerCase();
          const targetIdx = letter.charCodeAt(0) - 97;
          const found = section.items.find((it) =>
            new RegExp(`^\\s*${letter}[.)\\-\\s]`, 'i').test(it.right || '')
          ) || section.items[targetIdx];
          if (found && found.right) {
            matchedRightText = found.right.trim();
          }
        }
      }

      let displayAnswer = '';
      if (rawAns) {
        if (matchedRightText) {
          displayAnswer = `${rawAns} (${matchedRightText})`;
        } else {
          displayAnswer = rawAns;
        }
      } else {
        displayAnswer = `${left} → ${right}`;
      }

      return {
        type,
        itemIndex: idx,
        question: left,
        referenceRight: right,
        answer: rawAns || `${left} → ${right}`,
        matchedRightText,
        displayAnswer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'mcq': {
      const question = item.prompt || '';
      const options = item.options || [];
      const rawAns = item.answer && String(item.answer).trim();

      let resolvedIdx = -1;
      if (rawAns) {
        const letterMatch = rawAns.match(/^\(?\s*([a-zA-Z])\s*[\).:]?$/) || rawAns.match(/\b([a-zA-Z])\b/);
        if (letterMatch) {
          const charCode = letterMatch[1].toLowerCase().charCodeAt(0) - 97;
          if (charCode >= 0 && charCode < options.length) {
            resolvedIdx = charCode;
          }
        }
        if (resolvedIdx === -1) {
          const numMatch = rawAns.match(/^(\d+)$/);
          if (numMatch) {
            const num = parseInt(numMatch[1], 10) - 1;
            if (num >= 0 && num < options.length) {
              resolvedIdx = num;
            }
          }
        }
        if (resolvedIdx === -1 && options.length > 0) {
          const directIdx = options.findIndex((opt) => opt.trim().toLowerCase() === rawAns.toLowerCase());
          if (directIdx !== -1) {
            resolvedIdx = directIdx;
          } else {
            const fuzzyIdx = options.findIndex((opt) =>
              opt.toLowerCase().includes(rawAns.toLowerCase()) || rawAns.toLowerCase().includes(opt.toLowerCase())
            );
            if (fuzzyIdx !== -1) resolvedIdx = fuzzyIdx;
          }
        }
      }

      let displayAnswer = '';
      let correctOptionText = '';
      let correctOptionLetter = '';

      if (resolvedIdx >= 0 && resolvedIdx < options.length) {
        correctOptionLetter = String.fromCharCode(97 + resolvedIdx);
        correctOptionText = options[resolvedIdx];
        displayAnswer = `✓ (${correctOptionLetter}) ${correctOptionText}`;
      } else {
        displayAnswer = rawAns || '(No answer provided)';
      }

      return {
        type,
        itemIndex: idx,
        question,
        options,
        answer: rawAns || '(No answer provided)',
        resolvedIdx,
        correctOptionLetter,
        correctOptionText,
        displayAnswer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'word_meaning': {
      const word = item.word || '';
      const meaning = item.meaning || item.answer || 'N/A';
      const sentence = item.sentence && item.sentence.trim() ? item.sentence.trim() : '';

      return {
        type,
        itemIndex: idx,
        question: word,
        word,
        meaning,
        sentence,
        answer: meaning + (sentence ? ` (Sentence: ${sentence})` : ''),
        displayAnswer: sentence ? `${meaning} | Sentence: ${sentence}` : meaning,
        isProvided: Boolean(item.meaning || item.answer),
        explanation
      };
    }

    case 'word_meaning_only': {
      const word = item.word || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(No answer provided)';

      return {
        type,
        itemIndex: idx,
        question: word,
        word,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'make_sentence': {
      const word = item.word || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(No answer provided)';

      return {
        type,
        itemIndex: idx,
        question: word,
        word,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'passage_cloze': {
      const passage = item.passage || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(No answer provided)';

      return {
        type,
        itemIndex: idx,
        question: passage,
        passage,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'tick_sentence': {
      const sentenceA = item.sentenceA || '';
      const sentenceB = item.sentenceB || '';
      const rawAns = item.answer && String(item.answer).trim().toUpperCase();
      const isB = rawAns === 'B' || rawAns === '2';
      const correctChoice = isB ? 'B' : 'A';
      const correctSentence = isB ? sentenceB : sentenceA;

      return {
        type,
        itemIndex: idx,
        questionA: sentenceA,
        questionB: sentenceB,
        question: `A. ${sentenceA} | B. ${sentenceB}`,
        answer: correctChoice,
        correctChoice,
        correctSentence,
        displayAnswer: `✓ [${correctChoice}] ${correctSentence}`,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'math_vertical': {
      const numbers = (item.numbers || []).map(s => s.trim()).filter(Boolean);
      const operator = item.operator || '';
      const question = numbers.join(operator ? ` ${operator} ` : ' , ');
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(No answer provided)';

      return {
        type,
        itemIndex: idx,
        numbers,
        operator,
        question,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'math_missing_digit': {
      const rows = (item.rows || []).map(r => String(r).trim()).filter(Boolean);
      const resultRow = String(item.resultRow || '').trim();
      const rawAnswer = item.answer && String(item.answer).trim();
      const operator = item.operator || '−';

      return {
        type,
        itemIndex: idx,
        rows,
        resultRow,
        operator,
        answer: rawAnswer || '',
        displayAnswer: rawAnswer || '',
        isProvided: Boolean(rawAnswer),
        explanation
      };
    }

    case 'inline_choice': {
      const sentence = item.sentence || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(Not provided)';

      return {
        type,
        itemIndex: idx,
        question: sentence,
        sentence,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    case 'passage_split_box': {
      const passage = item.passage || '';
      const rawAns = item.answer && String(item.answer).trim();
      const answer = rawAns || '(Not provided)';

      return {
        type,
        itemIndex: idx,
        question: passage,
        passage,
        answer,
        displayAnswer: answer,
        isProvided: Boolean(rawAns),
        explanation
      };
    }

    default: {
      const rawAns = item.answer && String(item.answer).trim();
      return {
        type,
        itemIndex: idx,
        question: item.prompt || '',
        answer: rawAns || '(No answer provided)',
        displayAnswer: rawAns || '(No answer provided)',
        isProvided: Boolean(rawAns),
        explanation
      };
    }
  }
}

// Estimate height for solved Answer Key items in mm
export function estimateSolvedItemHeightMm(section, item, idx) {
  const solved = resolveSolvedItem(section, item, idx);
  let baseHeight = 10.0;
  switch (section.type) {
    case 'short_qa':
    case 'math_box': {
      const qLines = Math.max(1, Math.ceil(((solved.question || '').length + 4) / 85));
      const aLines = Math.max(1, Math.ceil(((solved.answer || '').length + 8) / 80));
      baseHeight = qLines * 4.6 + aLines * 4.4 + 4.5;
      break;
    }
    case 'fill_blanks': {
      const lines = Math.max(1, Math.ceil(((solved.fullSentence || '').length + 4) / 85));
      baseHeight = lines * 5.0 + 3.0;
      break;
    }
    case 'true_false': {
      const lines = Math.max(1, Math.ceil(((solved.question || '').length + 18) / 80));
      baseHeight = lines * 4.8 + 2.5;
      break;
    }
    case 'matching': {
      const lines = Math.max(1, Math.ceil(((solved.question || '').length + (solved.displayAnswer || '').length + 8) / 80));
      baseHeight = lines * 4.8 + 2.5;
      break;
    }
    case 'mcq': {
      const qLines = Math.max(1, Math.ceil(((solved.question || '').length + 4) / 85));
      const optRows = Math.ceil(((solved.options || []).length || 2) / 2);
      baseHeight = qLines * 4.6 + optRows * 4.8 + 3.5;
      break;
    }
    case 'word_meaning': {
      const mainLines = Math.max(1, Math.ceil(((solved.word || '').length + (solved.meaning || '').length + 6) / 80));
      const sLines = solved.sentence ? Math.max(1, Math.ceil(((solved.sentence || '').length + 12) / 80)) : 0;
      baseHeight = mainLines * 4.6 + (sLines ? sLines * 4.2 + 2 : 0) + 4.0;
      break;
    }
    case 'word_meaning_only': {
      const mainLines = Math.max(1, Math.ceil(((solved.word || '').length + (solved.answer || '').length + 6) / 80));
      baseHeight = mainLines * 4.6 + 4.0;
      break;
    }
    case 'make_sentence': {
      const mainLines = Math.max(1, Math.ceil(((solved.word || '').length + (solved.answer || '').length + 6) / 80));
      baseHeight = mainLines * 4.6 + 4.0;
      break;
    }
    case 'passage_cloze': {
      const pLines = Math.max(1, Math.ceil((solved.passage || '').length / 85));
      const aLines = Math.max(1, Math.ceil(((solved.answer || '').length + 10) / 80));
      baseHeight = pLines * 4.5 + aLines * 4.4 + 6.0;
      break;
    }
    case 'tick_sentence': {
      const aLines = Math.max(1, Math.ceil(((solved.questionA || '').length + 8) / 80));
      const bLines = Math.max(1, Math.ceil(((solved.questionB || '').length + 8) / 80));
      baseHeight = 4.5 + aLines * 4.4 + bLines * 4.4 + 4.0;
      break;
    }
    case 'inline_choice': {
      const sentenceLen = (solved.sentence || '').length;
      const answerLen = (solved.answer || '').length;
      const sentenceLines = Math.max(1, Math.ceil(sentenceLen / 85));
      const answerLines = Math.max(1, Math.ceil(answerLen / 80));
      baseHeight = sentenceLines * 4.6 + answerLines * 4.4 + 4.5;
      break;
    }
    case 'passage_split_box': {
      const passageLen = (solved.passage || '').length;
      const answerLen = (solved.answer || '').length;
      const passageLines = Math.max(1, Math.ceil(passageLen / 85));
      const answerLines = Math.max(1, Math.ceil(answerLen / 80));
      baseHeight = passageLines * 4.6 + answerLines * 4.4 + 4.5;
      break;
    }
    case 'math_vertical': {
      const numbers = solved.numbers || [];
      const maxRows = Math.max(1, numbers.length);
      const answerLen = (solved.answer || '').length;
      baseHeight = maxRows * 5.2 + answerLen * 0.4 + 10.0;
      break;
    }
    case 'math_missing_digit': {
      const rows = (solved.rows || []).length;
      const hasAnswer = solved.answer && solved.answer.length > 0;
      baseHeight = (rows + 2) * 6.5 + (hasAnswer ? 3.0 : 0) + 2.0;
      break;
    }
    default: {
      baseHeight = 10.0;
      break;
    }
  }

  const explanationHeight = solved.explanation
    ? Math.max(1, Math.ceil((solved.explanation.length + 12) / 78)) * 4.4 + 2.2
    : 0;

  return baseHeight + explanationHeight;
}

// Independent Multi-Page Answer Key Pagination
export function paginateAnswerKey(worksheet, container = null) {
  if (!worksheet || !Array.isArray(worksheet.sections)) return [];

  const pages = [];
  let currentPage = { pageNumber: 1, sections: [] };

  const getHeaderHeight = (isFirstPage) => {
    if (container && typeof window !== 'undefined') {
      const el = container.querySelector(
        isFirstPage ? '[data-ak-measure-header="page1"]' : '[data-ak-measure-header="cont"]'
      );
      if (el) {
        const rectH = el.getBoundingClientRect().height * PX_TO_MM;
        const style = window.getComputedStyle(el);
        const mb = (parseFloat(style.marginBottom) || 0) * PX_TO_MM;
        if (rectH > 0) return rectH + mb;
      }
    }
    return isFirstPage ? 24 : 16;
  };

  let currentUsedMm = getHeaderHeight(true);

  const pushNewPage = () => {
    pages.push(currentPage);
    currentPage = { pageNumber: pages.length + 1, sections: [] };
    currentUsedMm = getHeaderHeight(false);
  };

  worksheet.sections.forEach((sec, secIdx) => {
    const getSecHeaderHeight = (isCont) => {
      if (container && typeof window !== 'undefined') {
        const el = container.querySelector(
          isCont
            ? `[data-ak-measure-sec-cont="${secIdx}"]`
            : `[data-ak-measure-sec-header="${secIdx}"]`
        );
        if (el) {
          const rectH = el.getBoundingClientRect().height * PX_TO_MM;
          const style = window.getComputedStyle(el);
          const mb = (parseFloat(style.marginBottom) || 0) * PX_TO_MM;
          if (rectH > 0) return rectH + mb;
        }
      }
      return isCont ? 7.5 : 8.5;
    };

    const getItemHeight = (item, itemIdx) => {
      if (container && typeof window !== 'undefined') {
        const el = container.querySelector(`[data-ak-measure-item="${secIdx}-${itemIdx}"]`);
        if (el) {
          const rectH = el.getBoundingClientRect().height * PX_TO_MM;
          const style = window.getComputedStyle(el);
          const mb = (parseFloat(style.marginBottom) || 0) * PX_TO_MM;
          if (rectH > 0) return rectH + mb;
        }
      }
      return estimateSolvedItemHeightMm(sec, item, itemIdx);
    };

    const normalSecHeaderMm = getSecHeaderHeight(false);
    const contSecHeaderMm = getSecHeaderHeight(true);
    const SEC_GAP_MM = 4.5;

    if (!sec.items || sec.items.length === 0) {
      if (currentUsedMm + normalSecHeaderMm + SEC_GAP_MM > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
        pushNewPage();
      }
      currentPage.sections.push({
        ...sec,
        startIndex: 0,
        isContinuation: false,
        items: []
      });
      currentUsedMm += normalSecHeaderMm + SEC_GAP_MM;
      return;
    }

    let itemIdx = 0;
    let isContinuation = false;

    while (itemIdx < sec.items.length) {
      const activeHeaderMm = isContinuation ? contSecHeaderMm : normalSecHeaderMm;
      const firstItemMm = getItemHeight(sec.items[itemIdx], itemIdx);

      if (currentUsedMm + activeHeaderMm + firstItemMm > TARGET_INTERIOR_MM && currentPage.sections.length > 0) {
        pushNewPage();
      }

      const pageHeaderCost = isContinuation ? contSecHeaderMm : normalSecHeaderMm;
      currentUsedMm += pageHeaderCost;

      const pageItems = [];
      const startIndex = itemIdx;

      while (itemIdx < sec.items.length) {
        const itemMm = getItemHeight(sec.items[itemIdx], itemIdx);
        if (currentUsedMm + itemMm > TARGET_INTERIOR_MM && pageItems.length > 0) {
          break;
        }
        pageItems.push(sec.items[itemIdx]);
        currentUsedMm += itemMm;
        itemIdx++;
      }

      currentPage.sections.push({
        ...sec,
        startIndex,
        isContinuation,
        items: pageItems
      });

      currentUsedMm += SEC_GAP_MM;
      isContinuation = true;
    }
  });

  if (currentPage.sections.length > 0 || pages.length === 0) {
    pages.push(currentPage);
  }

  return pages;
}

// Pure React Component for rendering solved Question + Answer cards
export function SolvedItemCard({ section, item, idx, startIndex = 0 }) {
  const solved = resolveSolvedItem(section, item, idx);
  const itemNumber = startIndex + idx + 1;

  const renderContent = () => {
    switch (section.type) {
      case 'short_qa': {
        return (
          <div className="text-xs text-slate-900">
            <div className="flex items-baseline gap-1.5 font-semibold text-slate-800 mb-0.5" style={{ whiteSpace: 'pre-line' }}>
              <span className="font-bold shrink-0">{itemNumber}.</span>
              <span>{solved.question}</span>
            </div>
            <div className="pl-4 text-indigo-950 font-medium bg-slate-50 border-l-2 border-indigo-500 py-1 px-2 rounded-r">
              <span className="font-bold text-indigo-700 mr-1.5">Ans:</span>
              <span>{solved.answer}</span>
            </div>
          </div>
        );
      }

      case 'math_box': {
        return (
          <div className="text-xs text-slate-900">
            <div className="flex items-baseline gap-1.5 font-semibold text-slate-800 mb-0.5">
              <span className="font-bold shrink-0">{itemNumber}.</span>
              <span>{solved.question}</span>
            </div>
            <div className="pl-4 text-indigo-950 font-medium bg-slate-50 border-l-2 border-indigo-500 py-1 px-2 rounded-r">
              <span className="font-bold text-indigo-700 mr-1.5">Ans:</span>
              <span>{solved.answer}</span>
            </div>
          </div>
        );
      }

      case 'fill_blanks': {
        return (
          <div className="text-xs text-slate-900 leading-relaxed">
            <span className="font-bold mr-1.5 shrink-0">{itemNumber}.</span>
            {solved.parts.map((part, pIdx) =>
              part.isAnswer ? (
                <span key={pIdx} className="font-bold underline decoration-indigo-600 decoration-2 px-0.5 text-indigo-950">
                  {part.text}
                </span>
              ) : part.isBlank ? (
                <span key={pIdx} className="inline-block border-b-2 border-slate-900 mx-1 min-w-[36px]">
                  &nbsp;
                </span>
              ) : (
                <span key={pIdx}>{part.text}</span>
              )
            )}
          </div>
        );
      }

      case 'true_false': {
        return (
          <div className="flex items-baseline justify-between gap-2 text-xs">
            <div className="flex items-baseline gap-1.5">
              <span className="font-bold shrink-0">{itemNumber}.</span>
              <span className="text-slate-800">{solved.question}</span>
            </div>
            <span className="font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-900 border border-slate-300 shrink-0">
              {solved.displayAnswer}
            </span>
          </div>
        );
      }

      case 'matching': {
        return (
          <div className="text-xs text-slate-900 flex items-baseline gap-2">
            <span className="font-bold shrink-0">{itemNumber}.</span>
            <span className="font-semibold text-slate-800">{solved.question}</span>
            <span className="text-slate-400">→</span>
            <span className="font-bold text-indigo-900">{solved.displayAnswer}</span>
          </div>
        );
      }

      case 'mcq': {
        return (
          <div className="text-xs text-slate-900">
            <div className="flex items-baseline gap-1.5 font-semibold text-slate-800 mb-1">
              <span className="font-bold shrink-0">{itemNumber}.</span>
              <span>{solved.question}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 pl-4">
              {(solved.options || []).map((opt, oIdx) => {
                const isCorrect = oIdx === solved.resolvedIdx;
                const letter = String.fromCharCode(97 + oIdx);
                return (
                  <div
                    key={oIdx}
                    className={`flex items-center gap-1.5 py-0.5 px-2 rounded ${
                      isCorrect
                        ? 'bg-emerald-50 text-emerald-950 font-bold border border-emerald-300'
                        : 'text-slate-600'
                    }`}
                  >
                    <span className="font-bold">{isCorrect ? '✓' : `(${letter})`}</span>
                    <span>{isCorrect ? `(${letter}) ${opt}` : opt}</span>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }

      case 'word_meaning': {
        return (
          <div className="text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded p-2">
            <div className="flex items-baseline gap-2 mb-1">
              <span className="font-bold text-slate-900 shrink-0">{itemNumber}. {solved.word}:</span>
              <span className="font-medium text-slate-800">{solved.meaning}</span>
            </div>
            {solved.sentence && (
              <div className="pl-4 text-slate-600 italic">
                <span className="font-semibold not-italic text-slate-700">Sentence: </span>
                {solved.sentence}
              </div>
            )}
          </div>
        );
      }

      case 'word_meaning_only': {
        return (
          <div className="text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded p-2">
            <div className="flex items-baseline gap-2">
              <span className="font-bold text-slate-900 shrink-0">{itemNumber}. {solved.word}:</span>
              <span className="font-medium text-slate-800">{solved.answer}</span>
            </div>
          </div>
        );
      }

      case 'make_sentence': {
        return (
          <div className="text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded p-2">
            <div className="flex items-baseline gap-2">
              <span className="font-bold text-slate-900 shrink-0">{itemNumber}. {solved.word}:</span>
              <span className="font-medium text-slate-800">{solved.answer}</span>
            </div>
          </div>
        );
      }

      case 'passage_cloze': {
        return (
          <div className="text-xs text-slate-900">
            <div className="mb-1 text-justify leading-relaxed text-slate-800 bg-slate-50 p-2.5 rounded border border-slate-200">
              {solved.passage}
            </div>
            <div className="pl-2 font-medium text-indigo-950">
              <span className="font-bold text-indigo-700 mr-1.5">Answer:</span>
              <span className="font-bold underline decoration-indigo-500">{solved.answer}</span>
            </div>
          </div>
        );
      }

      case 'tick_sentence': {
        return (
          <div className="text-xs text-slate-900">
            <div className="font-bold text-slate-800 mb-1">{itemNumber}. Select the correct sentence:</div>
            <div className="space-y-1 pl-4">
              <div
                className={`flex items-center gap-2 py-0.5 px-2 rounded ${
                  solved.correctChoice === 'A'
                    ? 'bg-emerald-50 text-emerald-950 font-bold border border-emerald-300'
                    : 'text-slate-600'
                }`}
              >
                <span className="font-bold">{solved.correctChoice === 'A' ? '✓ [A]' : '[ ] A'}</span>
                <span>{solved.questionA}</span>
              </div>
              <div
                className={`flex items-center gap-2 py-0.5 px-2 rounded ${
                  solved.correctChoice === 'B'
                    ? 'bg-emerald-50 text-emerald-950 font-bold border border-emerald-300'
                    : 'text-slate-600'
                }`}
              >
                <span className="font-bold">{solved.correctChoice === 'B' ? '✓ [B]' : '[ ] B'}</span>
                <span>{solved.questionB}</span>
              </div>
            </div>
          </div>
        );
      }

      case 'inline_choice': {
        return (
          <div className="text-xs text-slate-900">
            <div className="font-bold text-slate-800 mb-1">{itemNumber}. Select the correct option(s):</div>
            <div className="bg-slate-50 border border-slate-200 rounded p-2.5 mb-2 text-justify leading-relaxed text-slate-700">
              {solved.sentence}
            </div>
            <div className="pl-2 font-medium text-indigo-950">
              <span className="font-bold text-indigo-700 mr-1.5">Answer:</span>
              <span className="font-bold underline decoration-indigo-500">{solved.answer}</span>
            </div>
          </div>
        );
      }

      case 'math_vertical': {
        const cleanNumbers = (solved.numbers || []).map(num => String(num).replace(/[+\-−×*÷/]/g, '').trim());
        return (
          <div className="text-xs text-slate-900">
            <div className="font-bold text-slate-800 mb-2">{itemNumber}. Vertical Math:</div>
            <div className="pl-4">
              <div className="font-mono text-xs" style={{ fontVariantNumeric: 'tabular-nums', letterSpacing: '0.45em', lineHeight: '1.8', fontFamily: "'Courier Prime', 'JetBrains Mono', 'Consolas', monospace", fontSize: '17px', fontWeight: 700 }}>
                {cleanNumbers.map((num, nIdx, arr) => (
                  <div key={nIdx} className="text-right" style={{ paddingBottom: nIdx === arr.length - 1 ? '4px' : '0' }}>
                    {nIdx === arr.length - 1 && solved.operator && (
                      <span className="inline-block mr-2" style={{ fontSize: '17px', fontWeight: 700 }}>{solved.operator}</span>
                    )}
                    <span>{num}</span>
                  </div>
                ))}
                <div className="border-t border-slate-900"></div>
                <div className="text-right font-bold text-indigo-950">{solved.answer}</div>
              </div>
            </div>
          </div>
        );
      }

      case 'math_missing_digit': {
        const { maxCols, paddedRows, paddedResultRow, renderCell, operator } = renderMissingDigitMathGrid(solved);

        return (
          <div className="text-xs text-slate-900">
            <div className="font-bold text-slate-800 mb-2">{itemNumber}. Missing Digit Math:</div>
            <div 
              className="pl-4"
              style={{
                display: 'grid',
                gridTemplateColumns: `20px repeat(${maxCols}, 20px)`,
                columnGap: '2px',
                rowGap: '4px',
                alignItems: 'center',
                justifyItems: 'center',
                fontVariantNumeric: 'tabular-nums',
                fontFamily: "'Courier Prime', 'JetBrains Mono', 'Consolas', monospace",
                fontSize: '14px',
                fontWeight: 700,
                lineHeight: 1
              }}
            >
              {/* Operand rows */}
              {paddedRows.map((row, rIdx) => (
                <React.Fragment key={`row-${rIdx}`}>
                  {/* Column 1: operator (only on last row) */}
                  {rIdx === paddedRows.length - 1 && operator && (
                    <span style={{ 
                      fontSize: '15px', 
                      fontWeight: 700,
                      textAlign: 'center'
                    }}>
                      {operator}
                    </span>
                  )}
                  {rIdx !== paddedRows.length - 1 && (
                    <span />
                  )}
                  {/* Columns 2..maxCols+1: digits/boxes */}
                  {row.split('').map((char, cellIdx) => renderCell(char, cellIdx))}
                </React.Fragment>
              ))}
              {/* Horizontal line spanning all columns */}
              <div 
                style={{
                  gridColumn: '1 / -1',
                  width: '100%',
                  height: 0,
                  borderTop: '1.5px solid #0f172a',
                  margin: '2px 0'
                }}
              />
              {/* Result row */}
              <span /> {/* Empty operator column */}
              {paddedResultRow.split('').map((char, cellIdx) => renderCell(char, cellIdx))}
              {/* Solution if provided */}
              {solved.answer && (
                <>
                  <div 
                    style={{
                      gridColumn: '1 / -1',
                      width: '100%',
                      height: 0,
                      borderTop: '1.5px solid #0f172a',
                      margin: '2px 0'
                    }}
                  />
                  <span style={{ gridColumn: '1 / -1', textAlign: 'right', color: '#059669', fontWeight: 700, letterSpacing: '2px', marginTop: '4px' }}>
                    {solved.answer}
                  </span>
                </>
              )}
            </div>
          </div>
        );
      }

      default: {
        return (
          <div className="text-xs text-slate-900">
            <div className="flex items-baseline gap-1.5 font-semibold text-slate-800 mb-0.5">
              <span className="font-bold shrink-0">{itemNumber}.</span>
              <span>{solved.question}</span>
            </div>
            <div className="pl-4 text-indigo-950 font-medium bg-slate-50 border-l-2 border-indigo-500 py-1 px-2 rounded-r">
              <span className="font-bold text-indigo-700 mr-1.5">Ans:</span>
              <span>{solved.answer}</span>
            </div>
          </div>
        );
      }
    }
  };

  return (
    <div>
      {renderContent()}
      {Boolean(solved.explanation) && (
        <div
          style={{
            marginTop: '4px',
            padding: '4px 8px',
            backgroundColor: '#fffbeb',
            borderLeft: '2.5px solid #d97706',
            borderRadius: '3px',
            fontSize: '12px',
            lineHeight: 1.4,
            color: '#475569'
          }}
        >
          <strong>Note:</strong> {solved.explanation}
        </div>
      )}
    </div>
  );
}

// Exact shared print and preview typography & layout stylesheet (Scoped to worksheet containers)
export function getWorksheetPrintCss(fontStack, options = false) {
  const isStandalone = typeof options === 'boolean' ? options : Boolean(options?.standalone);

  const standaloneHeader = isStandalone
    ? `
    @page { size: A4 portrait; margin: 6mm 6mm 4mm 6mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #020617;
      font-family: ${fontStack};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  `
    : '';

  return `
    ${standaloneHeader}
    .a4-sheet,
    .worksheet-measure-harness,
    .worksheet-measure-container {
      box-sizing: border-box;
      color: #020617;
      font-family: ${fontStack};
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .a4-sheet *,
    .worksheet-measure-harness *,
    .worksheet-measure-container * {
      box-sizing: border-box;
    }
    .a4-sheet h1, .a4-sheet h2, .a4-sheet h3, .a4-sheet h4, .a4-sheet h5, .a4-sheet h6, .a4-sheet p,
    .worksheet-measure-harness h1, .worksheet-measure-harness h2, .worksheet-measure-harness h3, .worksheet-measure-harness h4, .worksheet-measure-harness h5, .worksheet-measure-harness h6, .worksheet-measure-harness p,
    .worksheet-measure-container h1, .worksheet-measure-container h2, .worksheet-measure-container h3, .worksheet-measure-container h4, .worksheet-measure-container h5, .worksheet-measure-container h6, .worksheet-measure-container p {
      margin: 0;
      padding: 0;
    }
    .a4-sheet {
      width: 198mm;
      height: 286.5mm;
      min-height: 286.5mm;
      position: relative;
      padding: 5mm 3mm 7mm 15mm;
      margin: 0 auto;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      page-break-after: always;
      break-after: page;
    }
    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .a4-sheet > div:first-child {
      overflow: hidden;
    }
    .a4-sheet > div:first-child > .border-2,
    .worksheet-measure-harness [data-measure-role="header"],
    .worksheet-measure-container [data-measure-role="header"] {
      border: 2px solid #0f172a;
      padding: 14px 16px;
      margin-bottom: 18px;
    }
    .a4-sheet .text-center,
    .worksheet-measure-harness .text-center,
    .worksheet-measure-container .text-center {
      text-align: center;
    }
    .a4-sheet .border-b.border-slate-400,
    .worksheet-measure-harness .border-b.border-slate-400,
    .worksheet-measure-container .border-b.border-slate-400 {
      border-bottom: 1px solid #94a3b8;
      padding-bottom: 8px;
      margin-bottom: 10px;
    }
    .a4-sheet .sheet-header-title,
    .worksheet-measure-harness .sheet-header-title,
    .worksheet-measure-container .sheet-header-title {
      margin: 0;
      font-size: 10.5pt;
      font-weight: 600;
      letter-spacing: 0.15em;
      text-transform: uppercase;
      color: #475569;
      text-align: center;
      line-height: 1.25;
    }
    .a4-sheet .sheet-header-chapter,
    .worksheet-measure-harness .sheet-header-chapter,
    .worksheet-measure-container .sheet-header-chapter {
      margin: 3px 0 0 0;
      font-size: 17.5pt;
      font-weight: 700;
      letter-spacing: 0.01em;
      color: #0f172a;
      text-align: center;
      line-height: 1.25;
    }
    .a4-sheet h2,
    .worksheet-measure-harness h2,
    .worksheet-measure-container h2 {
      font-size: 18px;
      font-weight: 700;
    }
    .a4-sheet h3,
    .worksheet-measure-harness h3,
    .worksheet-measure-container h3 {
      font-size: 15px;
      font-weight: 700;
    }
    .a4-sheet h4,
    .worksheet-measure-harness h4,
    .worksheet-measure-container h4 {
      font-size: 16px;
      font-weight: 700;
    }
    .a4-sheet .grid-cols-3,
    .worksheet-measure-harness .grid-cols-3,
    .worksheet-measure-container .grid-cols-3 {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 16px;
      font-size: 15.5px;
    }
    .a4-sheet .grid-cols-3 > div,
    .worksheet-measure-harness .grid-cols-3 > div,
    .worksheet-measure-container .grid-cols-3 > div {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .a4-sheet .font-bold,
    .worksheet-measure-harness .font-bold,
    .worksheet-measure-container .font-bold {
      font-weight: 700;
    }
    .a4-sheet .font-semibold,
    .worksheet-measure-harness .font-semibold,
    .worksheet-measure-container .font-semibold {
      font-weight: 600;
    }
    .a4-sheet .font-medium,
    .worksheet-measure-harness .font-medium,
    .worksheet-measure-container .font-medium {
      font-weight: 500;
    }
    .a4-sheet .italic,
    .worksheet-measure-harness .italic,
    .worksheet-measure-container .italic {
      font-style: italic;
    }
    .a4-sheet .border-dotted,
    .worksheet-measure-harness .border-dotted,
    .worksheet-measure-container .border-dotted {
      flex: 1;
      border-bottom: 1px dotted #475569;
      padding: 0 4px;
    }
    .a4-sheet .border-dotted.font-bold,
    .worksheet-measure-harness .border-dotted.font-bold,
    .worksheet-measure-container .border-dotted.font-bold {
      font-weight: 700;
    }
    .a4-sheet section,
    .worksheet-measure-harness section,
    .worksheet-measure-container section {
      margin-bottom: 18px;
    }
    .a4-sheet section > .border-b,
    .worksheet-measure-harness section > .border-b,
    .worksheet-measure-container section > .border-b {
      border-bottom: none !important;
      margin-bottom: 8px;
      padding-bottom: 0;
    }
    .a4-sheet section > .border-b h4,
    .worksheet-measure-harness section > .border-b h4,
    .worksheet-measure-container section > .border-b h4 {
      font-size: 16px;
      margin: 0;
      padding: 0;
      padding-bottom: 3px;
      border-bottom: 1px solid #94a3b8;
      line-height: 1.2;
      font-weight: 700;
    }
    .a4-sheet ol,
    .worksheet-measure-harness ol,
    .worksheet-measure-container ol {
      list-style: none;
      margin: 0;
      padding: 0 0 0 4px;
    }
    .a4-sheet li,
    .worksheet-measure-harness li,
    .worksheet-measure-container li {
      margin-bottom: 8px;
      font-size: 16px;
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .a4-sheet li > div:first-child,
    .a4-sheet li.flex,
    .worksheet-measure-harness li > div:first-child,
    .worksheet-measure-harness li.flex,
    .worksheet-measure-container li > div:first-child,
    .worksheet-measure-container li.flex {
      display: flex;
      align-items: baseline;
      gap: 10px;
    }
    .a4-sheet li.justify-between,
    .worksheet-measure-harness li.justify-between,
    .worksheet-measure-container li.justify-between {
      justify-content: space-between;
      gap: 16px;
    }
    .a4-sheet .flex-1,
    .worksheet-measure-harness .flex-1,
    .worksheet-measure-container .flex-1 {
      flex: 1;
    }
    .a4-sheet .shrink-0,
    .worksheet-measure-harness .shrink-0,
    .worksheet-measure-container .shrink-0 {
      flex-shrink: 0;
    }
    .a4-sheet .w-5,
    .worksheet-measure-harness .w-5,
    .worksheet-measure-container .w-5 {
      width: 20px;
      display: inline-block;
    }
    .a4-sheet .pl-7,
    .worksheet-measure-harness .pl-7,
    .worksheet-measure-container .pl-7 {
      padding-left: 30px;
    }
    .a4-sheet .fill-blanks-item,
    .a4-sheet li.fill-blanks-item,
    .worksheet-measure-harness .fill-blanks-item,
    .worksheet-measure-harness li.fill-blanks-item,
    .worksheet-measure-container .fill-blanks-item,
    .worksheet-measure-container li.fill-blanks-item {
      line-height: 1.95;
      margin-bottom: 12px !important;
    }
    .a4-sheet .fill-blanks-item span,
    .worksheet-measure-harness .fill-blanks-item span,
    .worksheet-measure-container .fill-blanks-item span {
      line-height: 1.95;
    }
    .a4-sheet .leading-\\[2\\.6\\],
    .worksheet-measure-harness .leading-\\[2\\.6\\],
    .worksheet-measure-container .leading-\\[2\\.6\\] {
      line-height: 1.95 !important;
    }
    .a4-sheet .mb-4,
    .worksheet-measure-harness .mb-4,
    .worksheet-measure-container .mb-4 {
      margin-bottom: 16px !important;
    }
    .a4-sheet span[aria-label="blank writing space"],
    .worksheet-measure-harness span[aria-label="blank writing space"],
    .worksheet-measure-container span[aria-label="blank writing space"] {
      display: inline-block;
      min-width: 90px;
      border-bottom: 1.5px solid #0f172a;
      margin: 0 6px;
      vertical-align: baseline;
    }
    .a4-sheet span[aria-label="Write True or False"],
    .worksheet-measure-harness span[aria-label="Write True or False"],
    .worksheet-measure-container span[aria-label="Write True or False"] {
      display: inline-block;
      width: 135px;
      border-bottom: 1.5px solid #0f172a;
      flex-shrink: 0;
    }
    .a4-sheet .h-\\[11mm\\],
    .worksheet-measure-harness .h-\\[11mm\\],
    .worksheet-measure-container .h-\\[11mm\\] {
      height: 9.5mm;
      border-bottom: 1px solid #64748b;
      width: 100%;
      margin-bottom: 10px;
      padding-bottom: 8px;
    }
    .a4-sheet table,
    .worksheet-measure-harness table,
    .worksheet-measure-container table {
      width: 100%;
      border-collapse: collapse;
      font-size: 15.5px;
    }
    .a4-sheet th,
    .a4-sheet td,
    .worksheet-measure-harness th,
    .worksheet-measure-harness td,
    .worksheet-measure-container th,
    .worksheet-measure-container td {
      border: 1px solid #1e293b;
      padding: 6px 10px;
      text-align: left;
    }
    .a4-sheet thead tr,
    .worksheet-measure-harness thead tr,
    .worksheet-measure-container thead tr {
      background: #f1f5f9;
    }
    .a4-sheet .grid-cols-2,
    .worksheet-measure-harness .grid-cols-2,
    .worksheet-measure-container .grid-cols-2 {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 6px 24px;
      margin-top: 6px;
      font-size: 15px;
    }
    .a4-sheet .grid-cols-2 > div,
    .worksheet-measure-harness .grid-cols-2 > div,
    .worksheet-measure-container .grid-cols-2 > div {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .a4-sheet .matching-col-header,
    .worksheet-measure-harness .matching-col-header,
    .worksheet-measure-container .matching-col-header {
      border-bottom: 1.5px solid #1e293b !important;
    }
    .a4-sheet .border-r-0,
    .worksheet-measure-harness .border-r-0,
    .worksheet-measure-container .border-r-0 {
      border-right: 0 !important;
    }
    .a4-sheet .border-l-0,
    .worksheet-measure-harness .border-l-0,
    .worksheet-measure-container .border-l-0 {
      border-left: 0 !important;
    }
    .a4-sheet .border-t-0,
    .worksheet-measure-harness .border-t-0,
    .worksheet-measure-container .border-t-0 {
      border-top: 0 !important;
    }
    .a4-sheet .rounded-l-none,
    .worksheet-measure-harness .rounded-l-none,
    .worksheet-measure-container .rounded-l-none {
      border-radius: 0 !important;
    }
    .a4-sheet .rounded-r-none,
    .worksheet-measure-harness .rounded-r-none,
    .worksheet-measure-container .rounded-r-none {
      border-radius: 0 !important;
    }
    .a4-sheet .rounded-full,
    .worksheet-measure-harness .rounded-full,
    .worksheet-measure-container .rounded-full {
      display: inline-block;
      width: 13px;
      height: 13px;
      border-radius: 9999px;
      border: 1px solid #0f172a;
      flex-shrink: 0;
    }
    .a4-sheet .ml-7,
    .worksheet-measure-harness .ml-7,
    .worksheet-measure-container .ml-7 {
      margin-left: 30px;
      margin-top: 6px;
      border: 1px solid #94a3b8;
      position: relative;
    }
    .a4-sheet .ml-7 span,
    .worksheet-measure-harness .ml-7 span,
    .worksheet-measure-container .ml-7 span {
      position: absolute;
      top: 4px;
      right: 8px;
      font-size: 10px;
      text-transform: uppercase;
      color: #94a3b8;
    }
    .a4-sheet .flex,
    .worksheet-measure-harness .flex,
    .worksheet-measure-container .flex {
      display: flex;
    }
    .a4-sheet .flex-col,
    .worksheet-measure-harness .flex-col,
    .worksheet-measure-container .flex-col {
      flex-direction: column;
    }
    .a4-sheet .items-baseline,
    .worksheet-measure-harness .items-baseline,
    .worksheet-measure-container .items-baseline {
      align-items: baseline;
    }
    .a4-sheet .items-center,
    .worksheet-measure-harness .items-center,
    .worksheet-measure-container .items-center {
      align-items: center;
    }
    .a4-sheet .gap-1\\.5,
    .worksheet-measure-harness .gap-1\\.5,
    .worksheet-measure-container .gap-1\\.5 {
      gap: 6px;
    }
    .a4-sheet .gap-2,
    .worksheet-measure-harness .gap-2,
    .worksheet-measure-container .gap-2 {
      gap: 8px;
    }
    .a4-sheet .gap-3,
    .worksheet-measure-harness .gap-3,
    .worksheet-measure-container .gap-3 {
      gap: 12px;
    }
    .a4-sheet .pt-0\\.5,
    .worksheet-measure-harness .pt-0\\.5,
    .worksheet-measure-container .pt-0\\.5 {
      padding-top: 2px;
    }
    .a4-sheet .text-sm,
    .worksheet-measure-harness .text-sm,
    .worksheet-measure-container .text-sm {
      font-size: 15.5px;
      line-height: 1.45;
    }
    .a4-sheet .text-xs,
    .worksheet-measure-harness .text-xs,
    .worksheet-measure-container .text-xs {
      font-size: 12px;
      line-height: 1.3333;
    }
    .a4-sheet .text-justify,
    .worksheet-measure-harness .text-justify,
    .worksheet-measure-container .text-justify {
      text-align: justify;
    }
    .a4-sheet .text-slate-600,
    .worksheet-measure-harness .text-slate-600,
    .worksheet-measure-container .text-slate-600 {
      color: #475569;
    }
    .a4-sheet .text-slate-800,
    .worksheet-measure-harness .text-slate-800,
    .worksheet-measure-container .text-slate-800 {
      color: #1e293b;
    }
    .a4-sheet .mb-1,
    .worksheet-measure-harness .mb-1,
    .worksheet-measure-container .mb-1 {
      margin-bottom: 4px;
    }
    .a4-sheet .mb-1\\.5,
    .worksheet-measure-harness .mb-1\\.5,
    .worksheet-measure-container .mb-1\\.5 {
      margin-bottom: 6px;
    }
    .a4-sheet .mb-2,
    .worksheet-measure-harness .mb-2,
    .worksheet-measure-container .mb-2 {
      margin-bottom: 8px;
    }
    .a4-sheet .p-2,
    .worksheet-measure-harness .p-2,
    .worksheet-measure-container .p-2 {
      padding: 8px;
    }
    .a4-sheet .px-1,
    .worksheet-measure-harness .px-1,
    .worksheet-measure-container .px-1 {
      padding-left: 4px;
      padding-right: 4px;
    }
    .a4-sheet .mx-0\\.5,
    .worksheet-measure-harness .mx-0\\.5,
    .worksheet-measure-container .mx-0\\.5 {
      margin-left: 2px;
      margin-right: 2px;
    }
    .a4-sheet .mx-1,
    .worksheet-measure-harness .mx-1,
    .worksheet-measure-container .mx-1 {
      margin-left: 4px;
      margin-right: 4px;
    }
    .a4-sheet .rounded,
    .worksheet-measure-harness .rounded,
    .worksheet-measure-container .rounded {
      border-radius: 4px;
    }
    .a4-sheet .border,
    .worksheet-measure-harness .border,
    .worksheet-measure-container .border {
      border: 1px solid #d1d5db;
    }
    .a4-sheet .border-slate-300,
    .worksheet-measure-harness .border-slate-300,
    .worksheet-measure-container .border-slate-300 {
      border-color: #cbd5e1;
    }
    .a4-sheet .border-2.border-slate-900.rounded,
    .worksheet-measure-harness .border-2.border-slate-900.rounded,
    .worksheet-measure-container .border-2.border-slate-900.rounded {
      display: inline-block;
      width: 16px;
      height: 16px;
      border-radius: 4px;
      border: 2px solid #0f172a;
    }
    .a4-sheet .leading-\\[2\\.3\\],
    .worksheet-measure-harness .leading-\\[2\\.3\\],
    .worksheet-measure-container .leading-\\[2\\.3\\] {
      line-height: 2.3;
    }
    .a4-sheet .leading-\\[2\\.65\\],
    .worksheet-measure-harness .leading-\\[2\\.65\\],
    .worksheet-measure-container .leading-\\[2\\.65\\] {
      line-height: 2.65;
    }
    .a4-sheet span[style*="width"],
    .worksheet-measure-harness span[style*="width"],
    .worksheet-measure-container span[style*="width"] {
      display: inline-block;
    }
    .a4-sheet .align-baseline,
    .worksheet-measure-harness .align-baseline,
    .worksheet-measure-container .align-baseline {
      vertical-align: baseline;
    }
    .a4-sheet .inline-block.h-3\\.5.w-3\\.5.rounded-full.border.border-slate-900.shrink-0,
    .worksheet-measure-harness .inline-block.h-3\\.5.w-3\\.5.rounded-full.border.border-slate-900.shrink-0,
    .worksheet-measure-container .inline-block.h-3\\.5.w-3\\.5.rounded-full.border.border-slate-900.shrink-0 {
      width: 13px;
      height: 13px;
      border: 1px solid #0f172a;
    }
    .a4-sheet .space-y-1 > * + *,
    .worksheet-measure-harness .space-y-1 > * + *,
    .worksheet-measure-container .space-y-1 > * + * {
      margin-top: 4px;
    }
    .a4-sheet .space-y-2 > * + *,
    .worksheet-measure-harness .space-y-2 > * + *,
    .worksheet-measure-container .space-y-2 > * + * {
      margin-top: 8px;
    }
    .a4-sheet .space-y-3 > * + *,
    .worksheet-measure-harness .space-y-3 > * + *,
    .worksheet-measure-container .space-y-3 > * + * {
      margin-top: 12px;
    }
    .a4-sheet .space-y-4 > * + *,
    .worksheet-measure-harness .space-y-4 > * + *,
    .worksheet-measure-container .space-y-4 > * + * {
      margin-top: 16px;
    }
    .a4-sheet .text-right,
    .worksheet-measure-harness .text-right,
    .worksheet-measure-container .text-right {
      position: absolute;
      bottom: 1.5mm;
      left: 12mm;
      right: 4mm;
      text-align: right;
      font-size: 11px;
      color: #64748b;
      line-height: 1;
    }
    .a4-sheet .vertical-math-grid,
    .worksheet-measure-harness .vertical-math-grid,
    .worksheet-measure-container .vertical-math-grid {
      display: grid;
      grid-template-columns: repeat(var(--cols-per-row, 3), minmax(0, 1fr));
      gap: 18px 24px;
      margin-top: 8px;
    }
    .a4-sheet .vertical-math-item,
    .worksheet-measure-harness .vertical-math-item,
    .worksheet-measure-container .vertical-math-item {
      break-inside: avoid;
      page-break-inside: avoid;
    }
    .a4-sheet .vertical-math-number,
    .worksheet-measure-harness .vertical-math-number,
    .worksheet-measure-container .vertical-math-number {
      display: block;
      text-align: right;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.45em;
      font-size: 21px;
      font-weight: 700;
      line-height: 1.8;
      font-family: 'Courier Prime', 'JetBrains Mono', 'Consolas', monospace;
    }
    .a4-sheet .vertical-math-operator,
    .worksheet-measure-harness .vertical-math-operator,
    .worksheet-measure-container .vertical-math-operator {
      display: inline-block;
      padding-right: 10px;
      margin-right: 4px;
      text-align: left;
      font-size: 20px;
      font-weight: 700;
    }
    .a4-sheet .vertical-math-answer-box,
    .worksheet-measure-harness .vertical-math-answer-box,
    .worksheet-measure-container .vertical-math-answer-box {
      border-top: 1.5px solid #0f172a;
      border-bottom: 1.5px solid #0f172a;
      text-align: right;
      padding: 9mm 2px 1px 2px;
      min-height: 10.5mm;
      font-variant-numeric: tabular-nums;
      letter-spacing: 0.45em;
      font-size: 21px;
      font-weight: 700;
      line-height: 1.65;
      font-family: 'Courier Prime', 'JetBrains Mono', 'Consolas', monospace;
    }
    .a4-sheet.answer-key-page,
    .worksheet-measure-harness .answer-key-page,
    .worksheet-measure-container .answer-key-page {
      width: 198mm;
      padding: 5mm 4mm 7mm 12mm;
      margin: 0 auto;
    }
    .worksheet-measure-container,
    .worksheet-measure-harness {
      position: fixed;
      left: -99999px;
      top: 0;
      width: 182mm;
      visibility: hidden;
      pointer-events: none;
      box-sizing: border-box;
    }
  `;
}

/**
 * WafiWorksheetBuilder Component
 * 
 * Props (optional, for Firestore integration):
 * - isAdmin: boolean - whether user is an admin (default: true for backward compatibility)
 * - isOnline: boolean - whether Firestore is available
 * - worksheets: array - shared worksheets from Firestore
 * - onBack: function - callback to navigate back
 * - onSaveToFirestore: async function to save worksheet to Firestore
 * - onDeleteFromFirestore: async function to delete worksheet from Firestore
 * - onSaveActiveLocally: function to save active worksheet to localStorage
 * - showHeader: boolean - whether Page 1 header box is shown (default: true)
 */
export function WafiWorksheetBuilder({
  isAdmin = true,
  isOnline = true,
  isLoading = false,
  worksheets: firestoreWorksheets = [],
  onBack = null,
  onSaveToFirestore = null,
  onDeleteFromFirestore = null,
  onSaveActiveLocally = null,
  showHeader = true,
  ...otherProps
} = {}) {
  // Active worksheet state (persisted locally for 100% offline use)
  const [worksheet, setWorksheet] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem(STORAGE_KEY_ACTIVE);
        if (saved) {
          const parsed = JSON.parse(saved);
          return {
            ...parsed,
            id: parsed.id || `sheet-${Date.now()}`,
            updatedAt: parsed.updatedAt || new Date().toISOString()
          };
        }
      }
      return { ...DEFAULT_WORKSHEET, updatedAt: new Date().toISOString() };
    } catch {
      return { ...DEFAULT_WORKSHEET, updatedAt: new Date().toISOString() };
    }
  });

  // Saved chapter question bank (from Firestore for shared, or localStorage for local)
  const [savedChapters, setSavedChapters] = useState(() => {
    // Prefer Firestore worksheets if available, otherwise fall back to localStorage
    if (firestoreWorksheets && firestoreWorksheets.length > 0) {
      return firestoreWorksheets;
    }

    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem(STORAGE_KEY_BANK);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed.map((item, idx) => ({
              ...item,
              id: item.id || `sheet-${Date.now()}-${idx}`,
              updatedAt: item.updatedAt || new Date().toISOString()
            }));
          }
        }
      }
      return [{ ...DEFAULT_WORKSHEET, updatedAt: new Date().toISOString() }];
    } catch {
      return [{ ...DEFAULT_WORKSHEET, updatedAt: new Date().toISOString() }];
    }
  });

  // Sync Firestore worksheets to state when they update
  useEffect(() => {
    if (firestoreWorksheets && firestoreWorksheets.length > 0) {
      setSavedChapters(firestoreWorksheets);
    }
  }, [firestoreWorksheets]);

  // Active saved worksheet tracking
  const [editingSavedId, setEditingSavedId] = useState(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const saved = localStorage.getItem(STORAGE_KEY_ACTIVE);
        if (saved) {
          const parsed = JSON.parse(saved);
          return parsed.id || null;
        }
      }
      return DEFAULT_WORKSHEET.id;
    } catch {
      return DEFAULT_WORKSHEET.id;
    }
  });

  // Saved sheets modal / drawer & search & delete confirmation state
  const [isSavedDrawerOpen, setIsSavedDrawerOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);

  // Studio navigation
  const [activeTab, setActiveTab] = useState(() => worksheet.sections[0]?.id || '');
  const [mobileView, setMobileView] = useState('studio');
  const [showAnswerKey, setShowAnswerKey] = useState(false);
  const [paperFontStyle, setPaperFontStyle] = useState('serif');
  const [toast, setToast] = useState(null);
  const [showHeaderSettings, setShowHeaderSettings] = useState(true);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Offline Bulk Paste modal state
  const [bulkModalSectionId, setBulkModalSectionId] = useState(null);
  const [bulkText, setBulkText] = useState('');

  // Add Section Popover state
  const [isAddSectionOpen, setIsAddSectionOpen] = useState(false);

  const importFileRef = useRef(null);
  const backupFileInputRef = useRef(null);
  const printAreaRef = useRef(null);
  const measureContainerRef = useRef(null);
  const answerKeySheetRef = useRef(null);
  const answerKeyMeasureRef = useRef(null);
  const addSectionMenuRef = useRef(null);

  const fontStack =
    paperFontStyle === 'serif'
      ? "'Crimson Pro', 'Hind Siliguri', Georgia, 'Times New Roman', serif"
      : "'Plus Jakarta Sans', 'Hind Siliguri', Arial, sans-serif";

  const resolvedShowHeader = showHeader ?? (worksheet?.showHeader !== false);

  // Identify whether active worksheet matches a saved entry
  const activeSavedSheet = useMemo(
    () => savedChapters.find((s) => s.id === editingSavedId),
    [savedChapters, editingSavedId]
  );

  // Filter saved worksheets by search query
  const filteredSavedWorksheets = useMemo(() => {
    if (!searchQuery.trim()) return savedChapters;
    const q = searchQuery.toLowerCase();
    return savedChapters.filter((sheet) => {
      const chapter = (sheet.header?.chapter || '').toLowerCase();
      const subject = (sheet.header?.subject || '').toLowerCase();
      const student = (sheet.header?.studentName || '').toLowerCase();
      const grade = (sheet.header?.grade || '').toLowerCase();
      return chapter.includes(q) || subject.includes(q) || student.includes(q) || grade.includes(q);
    });
  }, [savedChapters, searchQuery]);

  // Sync changes to localStorage automatically
  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(STORAGE_KEY_ACTIVE, JSON.stringify(worksheet));
      }
    } catch {
      // Ignore storage quota issues
    }

    // If Firestore callback is available and user is admin, also save to cloud (debounced)
    if (onSaveActiveLocally && typeof onSaveActiveLocally === 'function') {
      onSaveActiveLocally(worksheet);
    }
  }, [worksheet, onSaveActiveLocally]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        localStorage.setItem(STORAGE_KEY_BANK, JSON.stringify(savedChapters));
      }
    } catch {
      // Ignore storage quota issues
    }
  }, [savedChapters]);

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3200);
  };

  // Close modals on Escape key
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (isSavedDrawerOpen) {
          setIsSavedDrawerOpen(false);
          setDeleteConfirmId(null);
        }
        if (bulkModalSectionId) setBulkModalSectionId(null);
        if (isAddSectionOpen) setIsAddSectionOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isSavedDrawerOpen, bulkModalSectionId, isAddSectionOpen]);

  // Handle outside click for Add Section popover
  useEffect(() => {
    const handleMouseDown = (e) => {
      if (addSectionMenuRef.current && !addSectionMenuRef.current.contains(e.target)) {
        setIsAddSectionOpen(false);
      }
    };

    if (isAddSectionOpen) {
      document.addEventListener('mousedown', handleMouseDown);
      return () => document.removeEventListener('mousedown', handleMouseDown);
    }
  }, [isAddSectionOpen]);

  // --- Add a new Section ---
  const addSection = (typeId) => {
    const sectionConfig = SECTION_TYPES.find((t) => t.id === typeId);
    const newSectionId = `sec-${Date.now()}`;
    const nextLetter = String.fromCharCode(65 + worksheet.sections.length);
    
    let defaultTitle;
    if (typeId === 'inline_choice') {
      defaultTitle = `${nextLetter}. Tick (✓) the correct boxes to complete the sentences.`;
    } else if (typeId === 'passage_split_box') {
      defaultTitle = `${nextLetter}. Fill in the split boxes with the correct option.`;
    } else {
      defaultTitle = `${nextLetter}. ${sectionConfig ? sectionConfig.label : 'New Section'}`;
    }
    
    const newSection = {
      id: newSectionId,
      type: typeId,
      title: defaultTitle,
      referenceNote: '',
      items: [],
      bottomSpace: 0
    };
    setWorksheet((prev) => ({
      ...prev,
      sections: [...prev.sections, newSection]
    }));
    setActiveTab(newSectionId);
    showToast(`Added ${sectionConfig?.label || 'section'}`);
  };

  // --- Delete a Section ---
  const deleteSection = (sectionId) => {
    setWorksheet((prev) => {
      const filtered = prev.sections.filter((s) => s.id !== sectionId);
      if (activeTab === sectionId) {
        setActiveTab(filtered.length > 0 ? filtered[0]?.id : '');
      }
      return { ...prev, sections: filtered };
    });
    showToast('Section removed');
  };

  // --- Sandbox-Safe Standalone Self-Styled A4 Print Handler ---
  const handlePrintWorksheet = () => {
    if (typeof window === 'undefined') return;
    const printContainer = printAreaRef.current;
    if (!printContainer) {
      window.print();
      return;
    }

    const printWindow = window.open('', '_blank', 'width=920,height=1150');
    if (!printWindow) {
      window.print();
      return;
    }

    const doc = printWindow.document;
    doc.open();
    doc.close();

    doc.title = worksheet.header.chapter || 'Wafi Homework Sheet';

    const fontLink = doc.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href =
      'https://fonts.googleapis.com/css2?family=Crimson+Pro:ital,wght@0,400;0,600;0,700;1,400&family=Hind+Siliguri:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap';
    doc.head.appendChild(fontLink);

    const styleEl = doc.createElement('style');
    styleEl.textContent = getWorksheetPrintCss(fontStack, { standalone: true });
    doc.head.appendChild(styleEl);

    const clonedNode = doc.importNode(printContainer, true);
    doc.body.appendChild(clonedNode);

    setTimeout(() => {
      printWindow.focus();
      printWindow.print();
    }, 350);
  };

  // --- Direct One-Click A4 PDF Download (Pure Canvas + jsPDF — Never White Page) ---
  const handleDownloadPdf = async () => {
    if (isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    showToast('Generating crisp A4 PDF...');

    try {
      if (typeof window === 'undefined') {
        throw new Error('PDF download requires a browser environment.');
      }

      // Load standalone jsPDF if not already available
      if (!window.jspdf?.jsPDF) {
        await new Promise((resolve, reject) => {
          const script = document.createElement('script');
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
          script.onload = resolve;
          script.onerror = () => reject(new Error('Failed to load jsPDF'));
          document.head.appendChild(script);
        });
      }

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready;
      }

      const { jsPDF } = window.jspdf;
      const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });

      // High-DPI A4 Canvas (210mm x 297mm @ ~150 DPI -> 1240 x 1754 px)
      const DPI_SCALE = 1240 / 210; // ~5.90476 px per mm
      const PAGE_W = 210;
      const PAGE_H = 297;
      const MARGIN_LEFT = 25;
      const MARGIN_RIGHT = 10;
      const CONTENT_W = PAGE_W - MARGIN_LEFT - MARGIN_RIGHT;

      const fontStack =
        paperFontStyle === 'serif'
          ? "'Crimson Pro', 'Hind Siliguri', Georgia, 'Times New Roman', serif"
          : "'Plus Jakarta Sans', 'Hind Siliguri', Arial, sans-serif";

      const createPageCanvas = () => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(PAGE_W * DPI_SCALE);
        canvas.height = Math.round(PAGE_H * DPI_SCALE);
        const ctx = canvas.getContext('2d');
        ctx.scale(DPI_SCALE, DPI_SCALE);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, PAGE_W, PAGE_H);
        ctx.fillStyle = '#020617';
        ctx.strokeStyle = '#0f172a';
        ctx.textBaseline = 'alphabetic';
        return { canvas, ctx };
      };

      const wrapTextLines = (ctx, text, maxWidth) => {
        const words = String(text || '').split(/\s+/);
        const lines = [];
        let current = '';
        for (const word of words) {
          const test = current ? `${current} ${word}` : word;
          if (ctx.measureText(test).width > maxWidth && current) {
            lines.push(current);
            current = word;
          } else {
            current = test;
          }
        }
        if (current) lines.push(current);
        return lines.length ? lines : [''];
      };

      paginatedPages.forEach((page, pIdx) => {
        if (pIdx > 0) pdf.addPage();
        const { canvas, ctx } = createPageCanvas();
        let y = 13;

        // --- Page 1 Header Box ---
        if (page.pageNumber === 1) {
          const boxTop = y;
          const boxHeight = 31;
          ctx.lineWidth = 0.55;
          ctx.strokeStyle = '#0f172a';
          ctx.strokeRect(MARGIN_LEFT, boxTop, CONTENT_W, boxHeight);

          ctx.textAlign = 'center';
          ctx.fillStyle = '#475569';
          ctx.font = `600 3.7px ${fontStack}`;
          if ('letterSpacing' in ctx) ctx.letterSpacing = '0.6px';
          ctx.fillText(
            (worksheet.header.title || 'HOMEWORK PRACTICE SHEET').toUpperCase(),
            MARGIN_LEFT + CONTENT_W / 2,
            boxTop + 6.3
          );
          if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';

          ctx.font = `700 6.1px ${fontStack}`;
          ctx.fillStyle = '#0f172a';
          ctx.fillText(worksheet.header.chapter || '', MARGIN_LEFT + CONTENT_W / 2, boxTop + 13.8);

          // Divider inside header box
          ctx.beginPath();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 0.25;
          ctx.moveTo(MARGIN_LEFT + 4, boxTop + 16.8);
          ctx.lineTo(MARGIN_LEFT + CONTENT_W - 4, boxTop + 16.8);
          ctx.stroke();

          // Name | Class | Subject row
          ctx.textAlign = 'left';
          const colW = (CONTENT_W - 12) / 3;
          const metaFields = [
            { label: 'Name:', value: worksheet.header.studentName || '' },
            { label: 'Class:', value: worksheet.header.grade || '' },
            { label: 'Subject:', value: worksheet.header.subject || '' }
          ];

          metaFields.forEach((f, idx) => {
            const xStart = MARGIN_LEFT + 4 + idx * (colW + 2);
            const rowY = boxTop + 24.5;
            ctx.font = `700 3.8px ${fontStack}`;
            ctx.fillStyle = '#020617';
            ctx.fillText(f.label, xStart, rowY);
            const labelW = ctx.measureText(f.label).width + 1.8;

            const isSubject = idx === 2 || f.label === 'Subject:';
            ctx.font = `${isSubject ? '700' : idx === 0 ? '600' : '400'} 3.8px ${fontStack}`;
            ctx.fillStyle = isSubject ? '#020617' : idx === 0 ? '#0f172a' : '#1e293b';
            ctx.fillText(f.value, xStart + labelW + 1, rowY);

            ctx.save();
            ctx.setLineDash([0.6, 0.6]);
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 0.25;
            ctx.beginPath();
            ctx.moveTo(xStart + labelW, rowY + 1.1);
            ctx.lineTo(xStart + colW, rowY + 1.1);
            ctx.stroke();
            ctx.restore();
          });

          y = boxTop + boxHeight + 7;
        } else {
          y = 16;
        }

        // --- Sections on Page ---
        page.sections.forEach((section) => {
          ctx.textAlign = 'left';
          ctx.fillStyle = '#020617';
          ctx.font = `700 4.2px ${fontStack}`;
          ctx.fillText(section.title, MARGIN_LEFT, y);
          if (section.isContinuation) {
            const titleW = ctx.measureText(section.title).width;
            ctx.font = `italic 400 3.4px ${fontStack}`;
            ctx.fillStyle = '#475569';
            ctx.fillText(' (continued)', MARGIN_LEFT + titleW + 1, y);
          }

          ctx.beginPath();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 0.25;
          ctx.moveTo(MARGIN_LEFT, y + 1.2);
          ctx.lineTo(MARGIN_LEFT + CONTENT_W, y + 1.2);
          ctx.stroke();
          y += 5.2;

          // Render reference note if present
          if (section.referenceNote?.trim()) {
            const refBoxPadding = 2.0;
            const refBoxLineHeight = 5.2;
            const refBoxStartY = y + 2.0; // Gap after title
            let refLineY = refBoxStartY + refBoxPadding;
            let refLineStart = MARGIN_LEFT + refBoxPadding;
            let refLineYEnd = refLineY;

            // Parse and render reference note with bold and underline formatting
            const refParts = parseFormattedText(section.referenceNote);

            refParts.forEach((segment) => {
              const textLines = segment.text.split(/\n/);
              textLines.forEach((textLine, lineIdx) => {
                if (lineIdx > 0) {
                  refLineY += refBoxLineHeight;
                  refLineStart = MARGIN_LEFT + refBoxPadding;
                }

                const words = textLine.split(/(\s+)/);
                words.forEach((w) => {
                  if (!w) return;
                  ctx.font = segment.bold ? `600 3.5px ${fontStack}` : `400 3.5px ${fontStack}`;
                  const wW = ctx.measureText(w).width;

                  if (refLineStart + wW > MARGIN_LEFT + CONTENT_W - refBoxPadding && w.trim()) {
                    refLineY += refBoxLineHeight;
                    refLineStart = MARGIN_LEFT + refBoxPadding;
                  }

                  ctx.fillStyle = '#020617';
                  ctx.fillText(w, refLineStart, refLineY);

                  // Draw underline if needed
                  if (segment.underline) {
                    ctx.strokeStyle = '#020617';
                    ctx.lineWidth = 0.4;
                    ctx.beginPath();
                    ctx.moveTo(refLineStart, refLineY + 0.6);
                    ctx.lineTo(refLineStart + wW, refLineY + 0.6);
                    ctx.stroke();
                  }

                  refLineStart += wW;
                });
              });
              refLineYEnd = refLineY;
            });

            // Draw reference box border and background
            const refBoxHeight = refLineYEnd - refBoxStartY + refBoxPadding;
            ctx.fillStyle = '#f1f5f9';
            ctx.fillRect(MARGIN_LEFT, refBoxStartY, CONTENT_W, refBoxHeight);
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 0.4;
            ctx.strokeRect(MARGIN_LEFT, refBoxStartY, CONTENT_W, refBoxHeight);

            // Move y down and add gap
            y = refBoxStartY + refBoxHeight + 3;
          }

          // 1. FILL IN THE BLANKS
          if (section.type === 'fill_blanks') {
            section.items.forEach((item, idx) => {
              const numStr = `${section.startIndex + idx + 1}.`;
              ctx.fillStyle = '#020617';
              ctx.font = `700 4.0px ${fontStack}`;
              ctx.fillText(numStr, MARGIN_LEFT + 1, y);

              const textStartX = MARGIN_LEFT + 7.5;
              const maxLineX = MARGIN_LEFT + CONTENT_W;
              let cursorX = textStartX;

              const tokens = (item.prompt || '').split(/(_+)/g);

              tokens.forEach((tok) => {
                if (/^_+$/.test(tok)) {
                  const underscoreCount = tok.length;
                  const blankWidth = Math.min(
                    CONTENT_W - 8,
                    Math.max(24, Math.round(underscoreCount * 3.7 * 10) / 10)
                  );
                  if (cursorX + blankWidth > maxLineX) {
                    y += 10.5;
                    cursorX = textStartX;
                  }
                  ctx.beginPath();
                  ctx.strokeStyle = '#0f172a';
                  ctx.lineWidth = 0.35;
                  ctx.moveTo(cursorX + 1, y + 0.8);
                  ctx.lineTo(cursorX + blankWidth - 1, y + 0.8);
                  ctx.stroke();
                  cursorX += blankWidth;
                } else if (tok) {
                  // Parse formatted text (++underline++ and **bold**)
                  const formattedSegments = parseFormattedText(tok);
                  
                  formattedSegments.forEach((segment) => {
                    const words = segment.text.split(/(\s+)/);
                    words.forEach((w) => {
                      if (!w) return;
                      
                      // Apply formatting: bold and/or underline
                      const isBold = segment.bold;
                      const isUnderline = segment.underline;
                      
                      // Set font weight
                      ctx.font = `${isBold ? 700 : 400} 4.0px ${fontStack}`;
                      
                      const wWidth = ctx.measureText(w).width;
                      if (cursorX + wWidth > maxLineX && w.trim()) {
                        y += 10.5;
                        cursorX = textStartX;
                      }
                      if (!(cursorX === textStartX && !w.trim())) {
                        ctx.fillStyle = '#020617';
                        ctx.fillText(w, cursorX, y);
                        
                        // Draw underline if needed
                        if (isUnderline) {
                          ctx.strokeStyle = '#020617';
                          ctx.lineWidth = 0.4;
                          ctx.beginPath();
                          ctx.moveTo(cursorX, y + 1.2);
                          ctx.lineTo(cursorX + wWidth, y + 1.2);
                          ctx.stroke();
                        }
                        
                        cursorX += wWidth;
                      }
                    });
                  });
                }
              });

              y += 15.0;
            });
          }

          // 2. TRUE / FALSE (Written Blank Space)
          if (section.type === 'true_false') {
            const blankW = 36;
            const textMaxW = CONTENT_W - blankW - 12;
            section.items.forEach((item, idx) => {
              const numStr = `${section.startIndex + idx + 1}.`;
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.fillText(numStr, MARGIN_LEFT + 1, y);

              ctx.font = `400 3.9px ${fontStack}`;
              const lines = wrapTextLines(ctx, item.prompt, textMaxW);
              lines.forEach((line, lIdx) => {
                ctx.fillText(line, MARGIN_LEFT + 7.5, y + lIdx * 5.2);
              });

              const lastLineY = y + (lines.length - 1) * 5.2;
              ctx.beginPath();
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.35;
              ctx.moveTo(MARGIN_LEFT + CONTENT_W - blankW, lastLineY + 0.8);
              ctx.lineTo(MARGIN_LEFT + CONTENT_W, lastLineY + 0.8);
              ctx.stroke();

              y = lastLineY + 10.2;
            });
          }

          // 3. MATCH COLUMN A & B
          if (section.type === 'matching') {
            const boxW = (CONTENT_W - 16) / 2; // Two boxes with ~16 unit center gap
            const gapW = 16; // Center gap for drawing lines
            const itemRowH = 8.5; // Row height per item

            if (!section.isContinuation) {
              // Header row with light slate background
              const headerH = 7;
              ctx.fillStyle = '#f1f5f9';
              ctx.fillRect(MARGIN_LEFT, y - 4.2, boxW, headerH);
              ctx.fillRect(MARGIN_LEFT + boxW + gapW, y - 4.2, boxW, headerH);

              // Header borders - crisp 0.35mm
              ctx.strokeStyle = '#334155';
              ctx.lineWidth = 0.35;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, boxW, headerH);
              ctx.strokeRect(MARGIN_LEFT + boxW + gapW, y - 4.2, boxW, headerH);

              // Header text - bold, centered
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.textAlign = 'center';
              ctx.fillText('Column A', MARGIN_LEFT + boxW / 2, y + 0.8);
              ctx.fillText('Column B', MARGIN_LEFT + boxW + gapW + boxW / 2, y + 0.8);
              ctx.textAlign = 'left';

              // Header bottom border (divider between header and items)
              ctx.beginPath();
              ctx.strokeStyle = '#64748b';
              ctx.lineWidth = 0.25;
              ctx.moveTo(MARGIN_LEFT, y + 2.8);
              ctx.lineTo(MARGIN_LEFT + boxW, y + 2.8);
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(MARGIN_LEFT + boxW + gapW, y + 2.8);
              ctx.lineTo(MARGIN_LEFT + boxW + gapW + boxW, y + 2.8);
              ctx.stroke();

              y += 7;
            }

            // Item rows
            section.items.forEach((item, itemIdx) => {
              const itemY = y - 4.2;
              
              // Left box with border
              ctx.strokeStyle = '#334155';
              ctx.lineWidth = 0.35;
              ctx.strokeRect(MARGIN_LEFT, itemY, boxW, itemRowH);
              ctx.fillStyle = '#020617';
              ctx.font = `400 3.9px ${fontStack}`;
              ctx.textAlign = 'center';
              ctx.fillText(item.left || '', MARGIN_LEFT + boxW / 2, y + 0.6);

              // Right box with border
              ctx.strokeStyle = '#334155';
              ctx.lineWidth = 0.35;
              ctx.strokeRect(MARGIN_LEFT + boxW + gapW, itemY, boxW, itemRowH);
              ctx.fillStyle = '#020617';
              ctx.font = `400 3.9px ${fontStack}`;
              ctx.fillText(item.right || '', MARGIN_LEFT + boxW + gapW + boxW / 2, y + 0.6);
              ctx.textAlign = 'left';

              // Horizontal divider between items (if not the last item)
              if (itemIdx < section.items.length - 1) {
                ctx.beginPath();
                ctx.strokeStyle = '#64748b';
                ctx.lineWidth = 0.25;
                ctx.moveTo(MARGIN_LEFT, itemY + itemRowH);
                ctx.lineTo(MARGIN_LEFT + boxW, itemY + itemRowH);
                ctx.stroke();
                ctx.beginPath();
                ctx.moveTo(MARGIN_LEFT + boxW + gapW, itemY + itemRowH);
                ctx.lineTo(MARGIN_LEFT + boxW + gapW + boxW, itemY + itemRowH);
                ctx.stroke();
              }

              y += itemRowH;
            });
            y += 2;
          }

          // 4. WORD MEANINGS / SENTENCES
          if (section.type === 'word_meaning') {
            const c1 = CONTENT_W * 0.24;
            const c2 = CONTENT_W * 0.32;
            const c3 = CONTENT_W * 0.44;
            if (!section.isContinuation) {
              ctx.fillStyle = '#f1f5f9';
              ctx.fillRect(MARGIN_LEFT, y - 4.2, CONTENT_W, 7);
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, c1, 7);
              ctx.strokeRect(MARGIN_LEFT + c1, y - 4.2, c2, 7);
              ctx.strokeRect(MARGIN_LEFT + c1 + c2, y - 4.2, c3, 7);

              ctx.fillStyle = '#020617';
              ctx.font = `700 3.8px ${fontStack}`;
              ctx.fillText('Word', MARGIN_LEFT + 2.5, y + 0.5);
              ctx.fillText('Meaning', MARGIN_LEFT + c1 + 2.5, y + 0.5);
              ctx.fillText('Make Sentence', MARGIN_LEFT + c1 + c2 + 2.5, y + 0.5);
              y += 7;
            }

            section.items.forEach((item, idx) => {
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, c1, 8.5);
              ctx.strokeRect(MARGIN_LEFT + c1, y - 4.2, c2, 8.5);
              ctx.strokeRect(MARGIN_LEFT + c1 + c2, y - 4.2, c3, 8.5);

              ctx.fillStyle = '#020617';
              ctx.font = `600 3.8px ${fontStack}`;
              ctx.fillText(`${section.startIndex + idx + 1}. ${item.word || ''}`, MARGIN_LEFT + 2.5, y + 1.2);
              ctx.font = `400 3.8px ${fontStack}`;
              ctx.fillStyle = '#475569';
              ctx.fillText(item.meaning || '', MARGIN_LEFT + c1 + 2.5, y + 1.2);
              y += 8.5;
            });
            y += 2;
          }

          // 4A. WORD MEANING ONLY
          if (section.type === 'word_meaning_only') {
            const c1 = CONTENT_W * 0.38;
            const c2 = CONTENT_W * 0.62;
            if (!section.isContinuation) {
              ctx.fillStyle = '#f1f5f9';
              ctx.fillRect(MARGIN_LEFT, y - 4.2, CONTENT_W, 7);
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, c1, 7);
              ctx.strokeRect(MARGIN_LEFT + c1, y - 4.2, c2, 7);

              ctx.fillStyle = '#020617';
              ctx.font = `700 3.8px ${fontStack}`;
              ctx.fillText(section.col1Header || 'Word', MARGIN_LEFT + 2.5, y + 0.5);
              ctx.fillText(section.col2Header || 'Meaning', MARGIN_LEFT + c1 + 2.5, y + 0.5);
              y += 7;
            }

            section.items.forEach((item, idx) => {
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, c1, 9.5);
              ctx.strokeRect(MARGIN_LEFT + c1, y - 4.2, c2, 9.5);

              ctx.fillStyle = '#020617';
              ctx.font = `600 3.8px ${fontStack}`;
              ctx.fillText(`${section.startIndex + idx + 1}. ${item.word || ''}`, MARGIN_LEFT + 2.5, y + 1.2);
              y += 9.5;
            });
            y += 2;
          }

          // 4B. MAKE SENTENCE
          if (section.type === 'make_sentence') {
            const c1 = CONTENT_W * 0.28;
            const c2 = CONTENT_W * 0.72;
            if (!section.isContinuation) {
              ctx.fillStyle = '#f1f5f9';
              ctx.fillRect(MARGIN_LEFT, y - 4.2, CONTENT_W, 7);
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, c1, 7);
              ctx.strokeRect(MARGIN_LEFT + c1, y - 4.2, c2, 7);

              ctx.fillStyle = '#020617';
              ctx.font = `700 3.8px ${fontStack}`;
              ctx.fillText(section.col1Header || 'Word', MARGIN_LEFT + 2.5, y + 0.5);
              ctx.fillText(section.col2Header || 'Make Sentence', MARGIN_LEFT + c1 + 2.5, y + 0.5);
              y += 7;
            }

            section.items.forEach((item, idx) => {
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT, y - 4.2, c1, 10.5);
              ctx.strokeRect(MARGIN_LEFT + c1, y - 4.2, c2, 10.5);

              ctx.fillStyle = '#020617';
              ctx.font = `600 3.8px ${fontStack}`;
              ctx.fillText(`${section.startIndex + idx + 1}. ${item.word || ''}`, MARGIN_LEFT + 2.5, y + 1.2);
              y += 10.5;
            });
            y += 2;
          }

          // 5. SHORT / BROAD Q&A (11mm line height)
          if (section.type === 'short_qa') {
            section.items.forEach((item, idx) => {
              const ansLabel = section.answerLabel !== undefined ? section.answerLabel : 'Ans:';
              const numStr = `${section.startIndex + idx + 1}.`;
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.fillText(numStr, MARGIN_LEFT + 1, y);

              ctx.font = `500 3.9px ${fontStack}`;
              // Split prompt on explicit \n, then wrap each line
              const promptLines = String(item.prompt || '').split(/\r?\n/).flatMap(rawLine => wrapTextLines(ctx, rawLine, CONTENT_W - 8));
              promptLines.forEach((line, lIdx) => {
                ctx.fillText(line, MARGIN_LEFT + 7.5, y + lIdx * 5.2);
              });
              y += promptLines.length * 5.2 + 1;

              const lineCount = item.lines ?? 3;
              for (let l = 0; l < lineCount; l += 1) {
                // On first line, if ansLabel is non-empty, draw it
                if (l === 0 && ansLabel) {
                  ctx.fillStyle = '#0f172a';
                  ctx.font = `700 3.8px ${fontStack}`;
                  ctx.fillText(ansLabel, MARGIN_LEFT + 7.5, y - 1.2);
                }
                y += 11;
                ctx.beginPath();
                ctx.strokeStyle = '#64748b';
                ctx.lineWidth = 0.25;
                ctx.moveTo(MARGIN_LEFT + 7.5, y);
                ctx.lineTo(MARGIN_LEFT + CONTENT_W, y);
                ctx.stroke();
              }
              y += 6.5;
            });
          }

          // 6. MULTIPLE CHOICE (MCQ)
          if (section.type === 'mcq') {
            section.items.forEach((item, idx) => {
              const numStr = `${section.startIndex + idx + 1}.`;
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.fillText(numStr, MARGIN_LEFT + 1, y);

              ctx.font = `500 3.9px ${fontStack}`;
              const lines = wrapTextLines(ctx, item.prompt, CONTENT_W - 8);
              lines.forEach((line, lIdx) => {
                ctx.fillText(line, MARGIN_LEFT + 7.5, y + lIdx * 5.2);
              });
              y += lines.length * 5.2 + 1.5;

              const opts = item.options || [];
              const colWidth = (CONTENT_W - 8) / 2;
              opts.forEach((opt, oIdx) => {
                const col = oIdx % 2;
                const row = Math.floor(oIdx / 2);
                const ox = MARGIN_LEFT + 7.5 + col * colWidth;
                const oy = y + row * 5.8;

                ctx.beginPath();
                ctx.strokeStyle = '#0f172a';
                ctx.lineWidth = 0.3;
                ctx.arc(ox + 1.8, oy - 1.2, 1.7, 0, Math.PI * 2);
                ctx.stroke();

                ctx.font = `400 3.7px ${fontStack}`;
                ctx.fillText(`(${String.fromCharCode(97 + oIdx)}) ${opt}`, ox + 5, oy);
              });
              y += Math.ceil(opts.length / 2) * 5.8 + 4;
            });
          }

          // 7. MATH / WORK BOX
          if (section.type === 'math_box') {
            section.items.forEach((item, idx) => {
              const numStr = `${section.startIndex + idx + 1}.`;
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.fillText(numStr, MARGIN_LEFT + 1, y);

              ctx.font = `500 3.9px ${fontStack}`;
              const lines = wrapTextLines(ctx, item.prompt, CONTENT_W - 8);
              lines.forEach((line, lIdx) => {
                ctx.fillText(line, MARGIN_LEFT + 7.5, y + lIdx * 5.2);
              });
              y += lines.length * 5.2 + 1.5;

              const boxH = Number(item.boxHeight) || 26;
              ctx.strokeStyle = '#94a3b8';
              ctx.lineWidth = 0.3;
              ctx.strokeRect(MARGIN_LEFT + 7.5, y, CONTENT_W - 7.5, boxH);
              ctx.fillStyle = '#94a3b8';
              ctx.font = `400 2.6px ${fontStack}`;
              ctx.textAlign = 'right';
              ctx.fillText('WORK / ANSWER', MARGIN_LEFT + CONTENT_W - 2, y + 3.5);
              ctx.textAlign = 'left';
              y += boxH + 5.5;
            });
          }

          // 8. PASSAGE / CLOZE
          if (section.type === 'passage_cloze') {
            section.items.forEach((item) => {
              const passage = item.passage || '';
              const referencePassage = item.referencePassage || '';
              const hasBrackets = /\(\s*[^/]+\s*\/\s*[^)]+\s*\)/g.test(passage);
              const hasBlanks = /_+/.test(passage);
              const maxWidth = MARGIN_LEFT + CONTENT_W;
              
              // Render reference passage in a box if present
              if (referencePassage.trim()) {
                const refBoxPadding = 2.0;
                const refBoxLineHeight = 5.2;
                const refBoxStartY = y;
                
                // Parse and render reference passage with bold and underline formatting
                const refParts = parseFormattedText(referencePassage);
                let refLineStart = MARGIN_LEFT + refBoxPadding;
                let refLineY = y + refBoxPadding;
                let refLineYEnd = refLineY;
                
                refParts.forEach((segment) => {
                  const textLines = segment.text.split(/\n/);
                  textLines.forEach((textLine, lineIdx) => {
                    if (lineIdx > 0) {
                      refLineY += refBoxLineHeight;
                      refLineStart = MARGIN_LEFT + refBoxPadding;
                    }
                    
                    const words = textLine.split(/(\s+)/);
                    words.forEach((w) => {
                      if (!w) return;
                      ctx.font = segment.bold ? `600 3.5px ${fontStack}` : `400 3.5px ${fontStack}`;
                      const wW = ctx.measureText(w).width;
                      if (refLineStart + wW > maxWidth - refBoxPadding && w.trim()) {
                        refLineY += refBoxLineHeight;
                        refLineStart = MARGIN_LEFT + refBoxPadding;
                      }
                      ctx.fillStyle = '#020617';
                      ctx.fillText(w, refLineStart, refLineY);

                      // Draw underline if needed
                      if (segment.underline) {
                        ctx.strokeStyle = '#020617';
                        ctx.lineWidth = 0.4;
                        ctx.beginPath();
                        ctx.moveTo(refLineStart, refLineY + 0.6);
                        ctx.lineTo(refLineStart + wW, refLineY + 0.6);
                        ctx.stroke();
                      }

                      refLineStart += wW;
                    });
                  });
                  refLineYEnd = refLineY;
                });
                
                // Draw reference box border and background
                const refBoxHeight = refLineYEnd - refBoxStartY + refBoxPadding;
                ctx.fillStyle = '#f1f5f9';
                ctx.fillRect(MARGIN_LEFT, refBoxStartY, CONTENT_W, refBoxHeight);
                ctx.strokeStyle = '#cbd5e1';
                ctx.lineWidth = 0.4;
                ctx.strokeRect(MARGIN_LEFT, refBoxStartY, CONTENT_W, refBoxHeight);
                
                // Move y down and add gap
                y = refBoxStartY + refBoxHeight + 3;
              }
              
              ctx.font = `400 3.8px ${fontStack}`;
              ctx.fillStyle = '#020617';
              ctx.textAlign = 'left';

              if (hasBrackets) {
                // Render with bracket choices and inline formatting (bold/underline)
                // First split on bracket regex to get structural parts
                const bracketRegex = /(\(\s*[^/]+\s*\/\s*[^)]+\s*\))/g;
                const bracketParts = passage.split(bracketRegex);
                let lineStart = MARGIN_LEFT;
                let lineY = y;

                bracketParts.forEach((part) => {
                  if (!part) return;

                  if (/^\(\s*[^/]+\s*\/\s*[^)]+\s*\)$/.test(part)) {
                    // Bracket choice
                    const brackW = ctx.measureText(part).width + 3;
                    if (lineStart + brackW > maxWidth) {
                      lineY += 5.8;
                      lineStart = MARGIN_LEFT;
                    }
                    ctx.strokeStyle = '#0f172a';
                    ctx.lineWidth = 0.3;
                    ctx.strokeRect(lineStart, lineY - 3, brackW, 4.5);
                    ctx.fillStyle = '#020617';
                    ctx.font = `600 3.7px ${fontStack}`;
                    ctx.fillText(part, lineStart + 1.5, lineY);
                    lineStart += brackW + 1;
                  } else {
                    // Regular text with potential formatting
                    const formattedSegments = parseFormattedText(part);
                    formattedSegments.forEach((seg) => {
                      const words = seg.text.split(/(\s+)/);
                      words.forEach((w) => {
                        if (!w) return;
                        const fontWeight = seg.bold ? '600' : '400';
                        ctx.font = `${fontWeight} 3.8px ${fontStack}`;
                        const wW = ctx.measureText(w).width;
                        if (lineStart + wW > maxWidth && w.trim()) {
                          lineY += 5.8;
                          lineStart = MARGIN_LEFT;
                        }
                        ctx.fillStyle = '#020617';
                        ctx.fillText(w, lineStart, lineY);

                        // Draw underline if needed
                        if (seg.underline) {
                          ctx.strokeStyle = '#020617';
                          ctx.lineWidth = 0.4;
                          ctx.beginPath();
                          ctx.moveTo(lineStart, lineY + 0.6);
                          ctx.lineTo(lineStart + wW, lineY + 0.6);
                          ctx.stroke();
                        }

                        lineStart += wW;
                      });
                    });
                  }
                });
                y = lineY + 5.8;
              } else if (hasBlanks) {
                // Render with underline blanks and inline formatting (bold/underline)
                const blankRegex = /(_+)/g;
                const blankParts = passage.split(blankRegex);
                let lineStart = MARGIN_LEFT;
                let lineY = y;

                blankParts.forEach((part) => {
                  if (!part) return;

                  if (/^_+$/.test(part)) {
                    // Blank line
                    const blankW = Math.max(20, part.length * 3.5);
                    if (lineStart + blankW > maxWidth) {
                      lineY += 5.8;
                      lineStart = MARGIN_LEFT;
                    }
                    ctx.strokeStyle = '#0f172a';
                    ctx.lineWidth = 0.35;
                    ctx.beginPath();
                    ctx.moveTo(lineStart + 1, lineY + 0.5);
                    ctx.lineTo(lineStart + blankW - 1, lineY + 0.5);
                    ctx.stroke();
                    lineStart += blankW + 1;
                  } else {
                    // Regular text with potential formatting
                    const formattedSegments = parseFormattedText(part);
                    formattedSegments.forEach((seg) => {
                      const words = seg.text.split(/(\s+)/);
                      words.forEach((w) => {
                        if (!w) return;
                        const fontWeight = seg.bold ? '600' : '400';
                        ctx.font = `${fontWeight} 3.8px ${fontStack}`;
                        const wW = ctx.measureText(w).width;
                        if (lineStart + wW > maxWidth && w.trim()) {
                          lineY += 5.8;
                          lineStart = MARGIN_LEFT;
                        }
                        ctx.fillStyle = '#020617';
                        ctx.fillText(w, lineStart, lineY);

                        // Draw underline if needed
                        if (seg.underline) {
                          ctx.strokeStyle = '#020617';
                          ctx.lineWidth = 0.4;
                          ctx.beginPath();
                          ctx.moveTo(lineStart, lineY + 0.6);
                          ctx.lineTo(lineStart + wW, lineY + 0.6);
                          ctx.stroke();
                        }

                        lineStart += wW;
                      });
                    });
                  }
                });
                y = lineY + 5.8;
              } else {
                // Plain text with potential inline formatting (bold/underline)
                const formattedSegments = parseFormattedText(passage);
                let lineStart = MARGIN_LEFT;
                let lineY = y;

                formattedSegments.forEach((seg) => {
                  const words = seg.text.split(/(\s+)/);
                  words.forEach((w) => {
                    if (!w) return;
                    const fontWeight = seg.bold ? '600' : '400';
                    ctx.font = `${fontWeight} 3.8px ${fontStack}`;
                    const wW = ctx.measureText(w).width;
                    if (lineStart + wW > maxWidth && w.trim()) {
                      lineY += 5.8;
                      lineStart = MARGIN_LEFT;
                    }
                    ctx.fillStyle = '#020617';
                    ctx.fillText(w, lineStart, lineY);

                    // Draw underline if needed
                    if (seg.underline) {
                      ctx.strokeStyle = '#020617';
                      ctx.lineWidth = 0.4;
                      ctx.beginPath();
                      ctx.moveTo(lineStart, lineY + 0.6);
                      ctx.lineTo(lineStart + wW, lineY + 0.6);
                      ctx.stroke();
                    }

                    lineStart += wW;
                  });
                });
                y = lineY + 5.8;
              }
              y += 3;
            });
          }

          // 8.5. MATH / VERTICAL (COLUMN)
          if (section.type === 'math_vertical') {
            const colsPerRow = Number(section.columnsPerRow) || 3;
            const colWidth = (CONTENT_W - 8) / colsPerRow;
            const rowGap = 7.2; // 7.2mm row gap for larger digits
            const firstRowMargin = 8 * PX_TO_MM; // 8px top margin for first row
            
            let rowItemCount = 0;
            let currentRowY = y;

            section.items.forEach((item, itemIdx) => {
              const isFirstInRow = itemIdx % colsPerRow === 0;
              const colIdx = itemIdx % colsPerRow;
              
              if (isFirstInRow) {
                currentRowY = y + rowItemCount * (5.6 + rowGap) + (rowItemCount === 0 ? firstRowMargin : 0);
              }

              const itemX = MARGIN_LEFT + 2 + colIdx * colWidth;
              const itemY = currentRowY;
              const numbers = (item.numbers || []).filter(n => n && n.trim());
              const cleanNumbers = numbers.map(num => String(num).replace(/[+\-−×*÷/]/g, '').trim());

              // Item number
              ctx.fillStyle = '#020617';
              ctx.font = `600 3.5px ${fontStack}`;
              ctx.textAlign = 'left';
              ctx.fillText(`${section.startIndex + itemIdx + 1}.`, itemX, itemY + 1.0);

              // Math stack (right-aligned, with spaced digits)
              const stackX = itemX + colWidth - 2;
              ctx.font = `700 5.6px ${fontStack}`;
              ctx.textAlign = 'right';
              ctx.fillStyle = '#020617';
              ctx.letterSpacing = '2.4px'; // Add character spacing for PDF
              
              cleanNumbers.forEach((num, nIdx, arr) => {
                const numY = itemY + 2.0 + nIdx * 4.4;
                if (nIdx === arr.length - 1 && item.operator) {
                  // Last number with operator on left
                  ctx.textAlign = 'left';
                  ctx.font = `700 5.3px ${fontStack}`;
                  ctx.letterSpacing = '0px';
                  ctx.fillText(item.operator, stackX - 14, numY);
                  ctx.font = `700 5.6px ${fontStack}`;
                  ctx.letterSpacing = '2.4px';
                  ctx.textAlign = 'right';
                }
                ctx.fillText(num, stackX, numY);
              });

              ctx.letterSpacing = '0px'; // Reset letter spacing

              // Single line after last operand
              const lineY = itemY + 2.0 + (cleanNumbers.length - 1) * 4.4 + 1.0;
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.35;
              ctx.beginPath();
              ctx.moveTo(stackX - 20, lineY);
              ctx.lineTo(stackX, lineY);
              ctx.stroke();

              if ((itemIdx + 1) % colsPerRow === 0 || itemIdx === section.items.length - 1) {
                rowItemCount++;
              }
            });

            y += rowItemCount * (5.6 + rowGap) + firstRowMargin + 8;
          }

          // 9. TICK SENTENCE
          if (section.type === 'tick_sentence') {
            const checkboxSize = 4.2; // mm (15px equivalent)
            const itemNumberWidth = 6; // mm for item number
            const itemNumberX = MARGIN_LEFT + 1;
            const rightStackX = MARGIN_LEFT + itemNumberWidth + 4; // after item number + gap
            const checkboxX = rightStackX;
            const labelX = checkboxX + checkboxSize + 2; // after checkbox + small gap
            const sentenceStartX = labelX + 3.5; // after label + gap
            const maxSentenceWidth = MARGIN_LEFT + CONTENT_W - sentenceStartX;
            const lineHeight = 5.2; // mm per text line
            const verticalRowGap = 6; // mm gap between Row A and Row B
            
            section.items.forEach((item, idxItem) => {
              const itemNumStr = `${section.startIndex + idxItem + 1}.`;
              
              // Calculate line counts for each sentence
              const sentenceALines = wrapTextLines(ctx, item.sentenceA, maxSentenceWidth);
              const sentenceBLines = wrapTextLines(ctx, item.sentenceB, maxSentenceWidth);
              
              // Calculate actual row heights
              const rowAHeight = Math.max(1, sentenceALines.length) * lineHeight;
              const rowBHeight = Math.max(1, sentenceBLines.length) * lineHeight;
              const totalItemHeight = rowAHeight + verticalRowGap + rowBHeight;
              
              // === ROW A ===
              const rowAY = y;
              
              // Checkbox A
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.35;
              ctx.strokeRect(checkboxX, rowAY + (rowAHeight - checkboxSize) / 2, checkboxSize, checkboxSize);
              
              // Label A (bold)
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.textAlign = 'left';
              ctx.fillText('A', labelX, rowAY + rowAHeight / 2 + 1.2);
              
              // Sentence A (wrapped text, baseline centered)
              ctx.font = `400 3.8px ${fontStack}`;
              ctx.fillStyle = '#020617';
              sentenceALines.forEach((line, lIdx) => {
                const lineY = rowAY + rowAHeight / 2 - (sentenceALines.length - 1) * lineHeight / 2 + lIdx * lineHeight;
                ctx.fillText(line, sentenceStartX, lineY + 1.1);
              });
              
              // === ROW B ===
              const rowBY = y + rowAHeight + verticalRowGap;
              
              // Checkbox B
              ctx.strokeStyle = '#0f172a';
              ctx.lineWidth = 0.35;
              ctx.strokeRect(checkboxX, rowBY + (rowBHeight - checkboxSize) / 2, checkboxSize, checkboxSize);
              
              // Label B (bold)
              ctx.fillStyle = '#020617';
              ctx.font = `700 3.9px ${fontStack}`;
              ctx.textAlign = 'left';
              ctx.fillText('B', labelX, rowBY + rowBHeight / 2 + 1.2);
              
              // Sentence B (wrapped text, baseline centered)
              ctx.font = `400 3.8px ${fontStack}`;
              ctx.fillStyle = '#020617';
              sentenceBLines.forEach((line, lIdx) => {
                const lineY = rowBY + rowBHeight / 2 - (sentenceBLines.length - 1) * lineHeight / 2 + lIdx * lineHeight;
                ctx.fillText(line, sentenceStartX, lineY + 1.1);
              });
              
              // === Item Number (vertically centered between rows) ===
              const itemNumberCenterY = y + totalItemHeight / 2;
              ctx.fillStyle = '#020617';
              ctx.font = `700 4.0px ${fontStack}`;
              ctx.textAlign = 'left';
              ctx.fillText(itemNumStr, itemNumberX, itemNumberCenterY + 1.2);
              
              // Advance y for next item
              y += totalItemHeight + 5;
            });
          }

          // 10. INLINE CHOICE
          if (section.type === 'inline_choice') {
            const fontSize = 3.7;
            const lineHeight = 5.2; // mm per text line
            const checkboxW = 5.0; // mm width for checkbox column
            const rowH = 4.6; // mm height per row in inline box
            
            section.items.forEach((item, idxItem) => {
              const itemNumStr = `${section.startIndex + idxItem + 1}.`;
              const sentence = item.sentence || '';
              
              // Draw item number
              ctx.fillStyle = '#020617';
              ctx.font = `600 3.8px ${fontStack}`;
              ctx.textAlign = 'left';
              ctx.fillText(itemNumStr, MARGIN_LEFT, y + lineHeight / 2 + 1.2);
              
              // Parse sentence into text and option groups
              const parts = parseInlineChoiceSentence(sentence);
              
              // Track current x/y position for inline rendering
              let curX = MARGIN_LEFT + 6; // Start after item number
              let curY = y;
              let maxLineHeight = lineHeight;
              const lineItems = []; // Array of { type, content, x, y, width, height }
              
              // First pass: layout all segments on this line, wrapping if needed
              for (const part of parts) {
                if (part.type === 'text') {
                  const words = (part.content || '').split(/\s+/).filter(w => w.length > 0);
                  
                  for (const word of words) {
                    const wordW = cCtx.measureText(word + ' ').width * PX_TO_MM;
                    
                    // Check if word fits on current line
                    if (curX + wordW > MARGIN_LEFT + CONTENT_W && lineItems.length > 0) {
                      // Wrap to next line
                      curY += maxLineHeight + 2;
                      curX = MARGIN_LEFT + 6;
                      maxLineHeight = lineHeight;
                    }
                    
                    lineItems.push({
                      type: 'text',
                      content: word,
                      x: curX,
                      y: curY,
                      width: wordW,
                      height: lineHeight
                    });
                    
                    curX += wordW;
                  }
                  // Add space after text segment
                  curX += cCtx.measureText(' ').width * PX_TO_MM;
                  
                } else if (part.type === 'options') {
                  const opts = part.content || [];
                  
                  // Compute box dimensions: exact text width in mm + 4mm padding for checkbox
                  const maxOptW = Math.max(...opts.map(o => cCtx.measureText(o).width * PX_TO_MM)) + 4;
                  const boxW = checkboxW + maxOptW; // checkbox + padded option text width
                  const boxH = opts.length * rowH;
                  
                  // Check if box fits on current line
                  if (curX + boxW > MARGIN_LEFT + CONTENT_W && lineItems.length > 0) {
                    // Wrap to next line
                    curY += maxLineHeight + 2;
                    curX = MARGIN_LEFT + 6;
                    maxLineHeight = lineHeight;
                  }
                  
                  lineItems.push({
                    type: 'options',
                    content: opts,
                    x: curX,
                    y: curY,
                    width: boxW,
                    height: boxH,
                    checkboxW,
                    maxOptW,
                    rowH
                  });
                  
                  curX += boxW + 2.5; // Add spacing after box
                  maxLineHeight = Math.max(maxLineHeight, boxH);
                }
              }
              
              // Second pass: render all segments
              cCtx.fillStyle = '#020617';
              cCtx.font = `400 ${fontSize}px ${fontStack}`;
              cCtx.textAlign = 'left';
              
              for (const item of lineItems) {
                if (item.type === 'text') {
                  // Draw text, vertically centered on line
                  const textBaseline = item.y + item.height / 2 + 1.2;
                  cCtx.fillText(item.content + ' ', item.x, textBaseline);
                  
                } else if (item.type === 'options') {
                  const { content: opts, x: boxX, y: boxY, checkboxW: cbW, maxOptW: mOW, rowH: rH } = item;
                  const boxH = opts.length * rH;
                  
                  // Draw outer box border and dividers
                  cCtx.strokeStyle = '#334155';
                  cCtx.lineWidth = 0.25;
                  
                  // Outer rectangle
                  cCtx.strokeRect(boxX, boxY + (lineHeight - boxH) / 2, cbW + mOW, boxH);
                  
                  // Vertical divider between checkbox and options
                  cCtx.beginPath();
                  cCtx.moveTo(boxX + cbW, boxY + (lineHeight - boxH) / 2);
                  cCtx.lineTo(boxX + cbW, boxY + (lineHeight - boxH) / 2 + boxH);
                  cCtx.stroke();
                  
                  // Horizontal dividers between rows
                  for (let rowIdx = 1; rowIdx < opts.length; rowIdx++) {
                    const rowY = boxY + (lineHeight - boxH) / 2 + rowIdx * rH;
                    cCtx.beginPath();
                    cCtx.moveTo(boxX, rowY);
                    cCtx.lineTo(boxX + cbW + mOW, rowY);
                    cCtx.stroke();
                  }
                  
                  // Draw option text in right cells
                  cCtx.fillStyle = '#020617';
                  cCtx.font = `400 ${fontSize - 0.2}px ${fontStack}`;
                  cCtx.textAlign = 'left';
                  
                  for (let rowIdx = 0; rowIdx < opts.length; rowIdx++) {
                    const optionText = opts[rowIdx];
                    const rowY = boxY + (lineHeight - boxH) / 2 + rowIdx * rH;
                    const rowCenterY = rowY + rH / 2 + 1.0; // Vertically center text
                    
                    // Draw option text with 2px padding from divider
                    cCtx.fillText(optionText, boxX + cbW + 2, rowCenterY);
                  }
                }
              }
              
              // Advance y to next item
              y = curY + maxLineHeight + 5;
            });
          }

          // 11. PASSAGE (SPLIT-BOX)
          if (section.type === 'passage_split_box') {
            const fontSize = 3.7;
            const lineHeight = 7.8; // mm per text line (increased for bordered box breathing room)
            const boxH = 4.0; // mm height for single-row box
            
            section.items.forEach((item, idxItem) => {
              const passage = item.passage || '';
              
              // NO item number for passage_split_box - start directly with clean paragraph indent
              // Parse passage into text and option groups
              const parts = parseInlineChoiceSentence(passage);
              
              // Track current x/y position for inline rendering with first-line indent
              let curX = MARGIN_LEFT + 7.5; // ~6-8mm first-line paragraph indent (no item number)
              let curY = y;
              let maxLineHeight = lineHeight;
              const lineItems = []; // Array of { type, content, x, y, width, height }
              
              // First pass: layout all segments on this line, wrapping if needed
              for (const part of parts) {
                if (part.type === 'text') {
                  const words = (part.content || '').split(/\s+/).filter(w => w.length > 0);
                  
                  for (const word of words) {
                    const wordW = ctx.measureText(word + ' ').width * PX_TO_MM;
                    
                    // Check if word fits on current line
                    if (curX + wordW > MARGIN_LEFT + CONTENT_W && lineItems.length > 0) {
                      // Wrap to next line
                      curY += maxLineHeight + 2;
                      curX = MARGIN_LEFT; // No indent on wrapped lines
                      maxLineHeight = lineHeight;
                    }
                    
                    lineItems.push({
                      type: 'text',
                      content: word,
                      x: curX,
                      y: curY,
                      width: wordW,
                      height: lineHeight
                    });
                    
                    curX += wordW;
                  }
                  // Add space after text segment
                  curX += ctx.measureText(' ').width * PX_TO_MM;
                  
                } else if (part.type === 'options') {
                  const opts = part.content || [];
                  
                  // Compute box dimensions: horizontal cells, equal width
                  const maxOptW = Math.max(...opts.map(o => ctx.measureText(o).width * PX_TO_MM)) + 2;
                  const cellW = maxOptW; // Equal width for all cells
                  const boxW = opts.length * cellW;
                  
                  // Check if box fits on current line
                  if (curX + boxW > MARGIN_LEFT + CONTENT_W && lineItems.length > 0) {
                    // Wrap to next line
                    curY += maxLineHeight + 2;
                    curX = MARGIN_LEFT; // No indent on wrapped lines
                    maxLineHeight = lineHeight;
                  }
                  
                  lineItems.push({
                    type: 'options',
                    content: opts,
                    x: curX,
                    y: curY,
                    width: boxW,
                    height: boxH,
                    cellW
                  });
                  
                  curX += boxW + 2.5; // Add spacing after box
                  maxLineHeight = Math.max(maxLineHeight, boxH);
                }
              }
              
              // Second pass: render all segments
              ctx.fillStyle = '#020617';
              ctx.font = `400 ${fontSize}px ${fontStack}`;
              ctx.textAlign = 'left';
              
              for (const renderItem of lineItems) {
                if (renderItem.type === 'text') {
                  // Draw text, vertically centered on line
                  const textBaseline = renderItem.y + renderItem.height / 2 + 1.2;
                  ctx.fillText(renderItem.content + ' ', renderItem.x, textBaseline);
                  
                } else if (renderItem.type === 'options') {
                  const { content: opts, x: boxX, y: boxY, cellW: cW, height: bH } = renderItem;
                  const boxW = opts.length * cW;
                  
                  // Draw outer box border
                  ctx.strokeStyle = '#334155';
                  ctx.lineWidth = 0.25;
                  
                  // Outer rectangle, vertically centered on text line
                  const boxYCentered = boxY + (lineHeight - bH) / 2;
                  ctx.strokeRect(boxX, boxYCentered, boxW, bH);
                  
                  // Vertical dividers between cells
                  for (let cellIdx = 1; cellIdx < opts.length; cellIdx++) {
                    const cellX = boxX + cellIdx * cW;
                    ctx.beginPath();
                    ctx.moveTo(cellX, boxYCentered);
                    ctx.lineTo(cellX, boxYCentered + bH);
                    ctx.stroke();
                  }
                  
                  // Draw option text in cells, centered
                  ctx.fillStyle = '#020617';
                  ctx.font = `400 ${fontSize - 0.2}px ${fontStack}`;
                  ctx.textAlign = 'center';
                  
                  for (let cellIdx = 0; cellIdx < opts.length; cellIdx++) {
                    const optionText = opts[cellIdx];
                    const cellX = boxX + cellIdx * cW;
                    const cellCenterX = cellX + cW / 2;
                    const cellCenterY = boxYCentered + bH / 2 + 1.0; // Vertically center text
                    
                    // Draw option text centered in cell
                    ctx.fillText(optionText, cellCenterX, cellCenterY);
                  }
                }
              }
              
              // Advance y to next item
              y = curY + maxLineHeight + 5;
            });
          }

          y += 3.5;

          // Add extra bottom space for this section
          y += (Number(section.bottomSpace) || 0) * PX_TO_MM;
        });

        // Page Number Footer with Subject — Chapter (Only if multi-page)
        if (paginatedPages.length > 1) {
          // Build footer meta text safely
          const subjectTrimmed = (worksheet.header?.subject || '').trim();
          const chapterTrimmed = (worksheet.header?.chapter || '').trim();
          let footerMetaText = '';
          if (subjectTrimmed && chapterTrimmed) {
            footerMetaText = `${subjectTrimmed} — ${chapterTrimmed}`;
          } else if (subjectTrimmed) {
            footerMetaText = subjectTrimmed;
          } else if (chapterTrimmed) {
            footerMetaText = chapterTrimmed;
          }

          // Draw left-aligned footer meta text
          if (footerMetaText) {
            ctx.textAlign = 'left';
            ctx.fillStyle = '#64748b';
            ctx.font = `400 3.0px ${fontStack}`;
            const maxMetaW = (CONTENT_W * 0.75) - 2;
            const metaFit = ctx.measureText(footerMetaText).width;
            if (metaFit > maxMetaW) {
              // Truncate with ellipsis if too long
              let truncated = footerMetaText;
              while (ctx.measureText(truncated + '…').width > maxMetaW && truncated.length > 1) {
                truncated = truncated.slice(0, -1);
              }
              ctx.fillText(truncated + '…', MARGIN_LEFT + 1, PAGE_H - 6);
            } else {
              ctx.fillText(footerMetaText, MARGIN_LEFT + 1, PAGE_H - 6);
            }
          }

          // Draw right-aligned page counter
          ctx.textAlign = 'right';
          ctx.fillStyle = '#64748b';
          ctx.font = `400 3.2px ${fontStack}`;
          ctx.fillText(`Page ${page.pageNumber} of ${paginatedPages.length}`, MARGIN_LEFT + CONTENT_W - 2, PAGE_H - 6);
        }

        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, PAGE_W, PAGE_H);
      });

      // --- Optional Answer Key Pages ---
      if (showAnswerKey) {
        const drawAkHeader = (cCtx, isCont) => {
          const hY = 18;
          cCtx.fillStyle = '#020617';
          cCtx.font = `700 5.2px ${fontStack}`;
          cCtx.textAlign = 'left';
          cCtx.fillText('ANSWER KEY', MARGIN_LEFT, hY);
          if (isCont) {
            const titleW = cCtx.measureText('ANSWER KEY').width;
            cCtx.font = `italic 400 3.6px ${fontStack}`;
            cCtx.fillStyle = '#64748b';
            cCtx.fillText(' (Continued)', MARGIN_LEFT + titleW + 2, hY);
          }

          cCtx.font = `400 3.6px ${fontStack}`;
          cCtx.fillStyle = '#475569';
          cCtx.fillText(`[${worksheet.header.chapter || 'Chapter'}]`, MARGIN_LEFT, hY + 5.5);

          cCtx.textAlign = 'right';
          cCtx.font = `600 3.2px ${fontStack}`;
          cCtx.fillStyle = '#92400e';
          cCtx.fillText('Teacher / Parent Reference', MARGIN_LEFT + CONTENT_W, hY);
          cCtx.textAlign = 'left';

          cCtx.beginPath();
          cCtx.strokeStyle = '#0f172a';
          cCtx.lineWidth = 0.4;
          cCtx.moveTo(MARGIN_LEFT, hY + 8.5);
          cCtx.lineTo(MARGIN_LEFT + CONTENT_W, hY + 8.5);
          cCtx.stroke();

          return hY + 14;
        };

        const drawAkSectionHeader = (cCtx, title, isCont, atY) => {
          cCtx.fillStyle = '#020617';
          cCtx.font = `700 4.1px ${fontStack}`;
          cCtx.textAlign = 'left';
          cCtx.fillText(title, MARGIN_LEFT, atY);
          if (isCont) {
            const titleW = cCtx.measureText(title).width;
            cCtx.font = `italic 400 3.4px ${fontStack}`;
            cCtx.fillStyle = '#64748b';
            cCtx.fillText(' (continued)', MARGIN_LEFT + titleW + 2, atY);
          }

          cCtx.beginPath();
          cCtx.strokeStyle = '#94a3b8';
          cCtx.lineWidth = 0.25;
          cCtx.moveTo(MARGIN_LEFT, atY + 1.8);
          cCtx.lineTo(MARGIN_LEFT + CONTENT_W, atY + 1.8);
          cCtx.stroke();
          return atY + 6.5;
        };

        const drawAkFooter = (cCtx, pageNum, totalPages) => {
          // Build footer meta text safely
          const subjectTrimmed = (worksheet.header?.subject || '').trim();
          const chapterTrimmed = (worksheet.header?.chapter || '').trim();
          let footerMetaText = '';
          if (subjectTrimmed && chapterTrimmed) {
            footerMetaText = `${subjectTrimmed} — ${chapterTrimmed}`;
          } else if (subjectTrimmed) {
            footerMetaText = subjectTrimmed;
          } else if (chapterTrimmed) {
            footerMetaText = chapterTrimmed;
          }

          // Draw left-aligned footer meta text
          if (footerMetaText) {
            cCtx.textAlign = 'left';
            cCtx.fillStyle = '#64748b';
            cCtx.font = `400 3.0px ${fontStack}`;
            const maxMetaW = (CONTENT_W * 0.75) - 2;
            const metaFit = cCtx.measureText(footerMetaText).width;
            if (metaFit > maxMetaW) {
              // Truncate with ellipsis if too long
              let truncated = footerMetaText;
              while (cCtx.measureText(truncated + '…').width > maxMetaW && truncated.length > 1) {
                truncated = truncated.slice(0, -1);
              }
              cCtx.fillText(truncated + '…', MARGIN_LEFT + 1, PAGE_H - 6);
            } else {
              cCtx.fillText(footerMetaText, MARGIN_LEFT + 1, PAGE_H - 6);
            }
          }

          // Draw right-aligned answer key page counter
          cCtx.textAlign = 'right';
          cCtx.fillStyle = '#64748b';
          cCtx.font = `400 3.2px ${fontStack}`;
          cCtx.fillText(`Answer Key — Page ${pageNum} of ${totalPages}`, MARGIN_LEFT + CONTENT_W, PAGE_H - 6);
          cCtx.textAlign = 'left';
        };

        // Measure / Render item on canvas
        const processCanvasItem = (cCtx, section, item, idx, atY, isDryRun) => {
          const solved = resolveSolvedItem(section, item, idx);
          const startNum = (section.startIndex || 0) + idx + 1;
          let curY = atY;
          let blockH = 0;
          let lastContentBaseline = atY;

          switch (section.type) {
            case 'short_qa':
            case 'math_box': {
              const qText = `${startNum}. ${solved.question}`;
              const qLines = wrapTextLines(cCtx, qText, CONTENT_W - 4);
              const aText = `Ans: ${solved.answer}`;
              const aLines = wrapTextLines(cCtx, aText, CONTENT_W - 10);
              blockH = qLines.length * 4.6 + aLines.length * 4.4 + 4.5;
              if (!isDryRun) {
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.8px ${fontStack}`;
                qLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.6);
                });
                curY += qLines.length * 4.6 + 1.0;

                cCtx.fillStyle = '#1e1b4b';
                cCtx.font = `500 3.6px ${fontStack}`;
                aLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 5, curY + lIdx * 4.4);
                });
                lastContentBaseline = curY + (aLines.length - 1) * 4.4;
              }
              break;
            }

            case 'fill_blanks': {
              const fullText = `${startNum}. ${solved.fullSentence}`;
              const lines = wrapTextLines(cCtx, fullText, CONTENT_W - 4);
              blockH = lines.length * 4.8 + 2.5;
              if (!isDryRun) {
                cCtx.fillStyle = '#020617';
                cCtx.font = `500 3.8px ${fontStack}`;
                lines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.8);
                });
                lastContentBaseline = curY + (lines.length - 1) * 4.8;
              }
              break;
            }

            case 'true_false': {
              const promptText = `${startNum}. ${solved.question}`;
              const pLines = wrapTextLines(cCtx, promptText, CONTENT_W - 24);
              blockH = pLines.length * 4.8 + 2.5;
              if (!isDryRun) {
                cCtx.fillStyle = '#020617';
                cCtx.font = `400 3.8px ${fontStack}`;
                pLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.8);
                });
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `700 3.7px ${fontStack}`;
                cCtx.textAlign = 'right';
                cCtx.fillText(solved.displayAnswer, MARGIN_LEFT + CONTENT_W, curY);
                cCtx.textAlign = 'left';
                lastContentBaseline = curY + (pLines.length - 1) * 4.8;
              }
              break;
            }

            case 'matching': {
              const matchText = `${startNum}. ${solved.question}  →  ${solved.displayAnswer}`;
              const lines = wrapTextLines(cCtx, matchText, CONTENT_W - 4);
              blockH = lines.length * 4.8 + 2.0;
              if (!isDryRun) {
                cCtx.fillStyle = '#020617';
                cCtx.font = `500 3.8px ${fontStack}`;
                lines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.8);
                });
                lastContentBaseline = curY + (lines.length - 1) * 4.8;
              }
              break;
            }

            case 'mcq': {
              const promptText = `${startNum}. ${solved.question}`;
              const pLines = wrapTextLines(cCtx, promptText, CONTENT_W - 4);
              const opts = solved.options || [];
              const rows = Math.ceil(opts.length / 2);
              blockH = pLines.length * 4.6 + Math.max(1, rows) * 4.8 + 3.0;
              if (!isDryRun) {
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.8px ${fontStack}`;
                pLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.6);
                });
                curY += pLines.length * 4.6 + 1.2;

                const colW = (CONTENT_W - 6) / 2;
                opts.forEach((opt, oIdx) => {
                  const isCorrect = oIdx === solved.resolvedIdx;
                  const letter = String.fromCharCode(97 + oIdx);
                  const col = oIdx % 2;
                  const row = Math.floor(oIdx / 2);
                  const ox = MARGIN_LEFT + 4 + col * colW;
                  const oy = curY + row * 4.8;

                  cCtx.fillStyle = isCorrect ? '#065f46' : '#334155';
                  cCtx.font = isCorrect ? `700 3.6px ${fontStack}` : `400 3.6px ${fontStack}`;
                  cCtx.fillText(isCorrect ? `✓ (${letter}) ${opt}` : `(${letter}) ${opt}`, ox, oy);
                });
                lastContentBaseline = curY + (Math.max(1, rows) - 1) * 4.8;
              }
              break;
            }

            case 'word_meaning': {
              const mainText = `${startNum}. ${solved.word}: ${solved.meaning}`;
              const mLines = wrapTextLines(cCtx, mainText, CONTENT_W - 4);
              const sLines = solved.sentence ? wrapTextLines(cCtx, `Sentence: ${solved.sentence}`, CONTENT_W - 10) : [];
              blockH = mLines.length * 4.6 + (sLines.length ? sLines.length * 4.2 + 1.5 : 0) + 2.5;
              if (!isDryRun) {
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.8px ${fontStack}`;
                mLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.6);
                });
                if (sLines.length) {
                  curY += mLines.length * 4.6 + 1.0;
                  cCtx.fillStyle = '#475569';
                  cCtx.font = `italic 400 3.5px ${fontStack}`;
                  sLines.forEach((line, lIdx) => {
                    cCtx.fillText(line, MARGIN_LEFT + 5, curY + lIdx * 4.2);
                  });
                  lastContentBaseline = curY + (sLines.length - 1) * 4.2;
                } else {
                  lastContentBaseline = curY + (mLines.length - 1) * 4.6;
                }
              }
              break;
            }

            case 'passage_cloze': {
              const pLines = wrapTextLines(cCtx, solved.passage, CONTENT_W - 4);
              const aLines = wrapTextLines(cCtx, `Answer: ${solved.answer}`, CONTENT_W - 8);
              blockH = pLines.length * 4.5 + aLines.length * 4.4 + 4.5;
              if (!isDryRun) {
                cCtx.fillStyle = '#334155';
                cCtx.font = `400 3.6px ${fontStack}`;
                pLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.5);
                });
                curY += pLines.length * 4.5 + 1.5;

                cCtx.fillStyle = '#1e1b4b';
                cCtx.font = `700 3.8px ${fontStack}`;
                aLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                lastContentBaseline = curY + (aLines.length - 1) * 4.4;
              }
              break;
            }

            case 'tick_sentence': {
              const headerText = `${startNum}. Select the correct sentence:`;
              const textA = `${solved.correctChoice === 'A' ? '✓ [A]' : '[ ] A'} ${solved.questionA}`;
              const textB = `${solved.correctChoice === 'B' ? '✓ [B]' : '[ ] B'} ${solved.questionB}`;
              const linesA = wrapTextLines(cCtx, textA, CONTENT_W - 8);
              const linesB = wrapTextLines(cCtx, textB, CONTENT_W - 8);
              blockH = 4.5 + linesA.length * 4.4 + linesB.length * 4.4 + 3.0;
              if (!isDryRun) {
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.7px ${fontStack}`;
                cCtx.fillText(headerText, MARGIN_LEFT, curY);
                curY += 4.5;

                cCtx.fillStyle = solved.correctChoice === 'A' ? '#065f46' : '#334155';
                cCtx.font = solved.correctChoice === 'A' ? `700 3.6px ${fontStack}` : `400 3.6px ${fontStack}`;
                linesA.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                curY += linesA.length * 4.4 + 1.0;

                cCtx.fillStyle = solved.correctChoice === 'B' ? '#065f46' : '#334155';
                cCtx.font = solved.correctChoice === 'B' ? `700 3.6px ${fontStack}` : `400 3.6px ${fontStack}`;
                linesB.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                lastContentBaseline = curY + (linesB.length - 1) * 4.4;
              }
              break;
            }

            case 'inline_choice': {
              const headerText = `${startNum}. Select the correct option(s):`;
              const sentenceText = solved.sentence;
              const answerText = `Answer: ${solved.answer}`;
              
              const sentenceLines = wrapTextLines(cCtx, sentenceText, CONTENT_W - 8);
              const answerLines = wrapTextLines(cCtx, answerText, CONTENT_W - 8);
              
              blockH = 4.5 + sentenceLines.length * 4.4 + answerLines.length * 4.4 + 3.0;
              
              if (!isDryRun) {
                // Draw header
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.7px ${fontStack}`;
                cCtx.fillText(headerText, MARGIN_LEFT, curY);
                curY += 4.5;
                
                // Draw sentence
                cCtx.fillStyle = '#334155';
                cCtx.font = `400 3.6px ${fontStack}`;
                sentenceLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                curY += sentenceLines.length * 4.4 + 1.0;
                
                // Draw answer
                cCtx.fillStyle = '#065f46';
                cCtx.font = `700 3.6px ${fontStack}`;
                answerLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                lastContentBaseline = curY + (answerLines.length - 1) * 4.4;
              }
              break;
            }

            case 'passage_split_box': {
              const headerText = `${startNum}. Fill in the split boxes:`;
              const passageText = solved.passage;
              const answerText = `Answer: ${solved.answer}`;
              
              const passageLines = wrapTextLines(cCtx, passageText, CONTENT_W - 8);
              const answerLines = wrapTextLines(cCtx, answerText, CONTENT_W - 8);
              
              blockH = 4.5 + passageLines.length * 4.4 + answerLines.length * 4.4 + 3.0;
              
              if (!isDryRun) {
                // Draw header
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.7px ${fontStack}`;
                cCtx.fillText(headerText, MARGIN_LEFT, curY);
                curY += 4.5;
                
                // Draw passage
                cCtx.fillStyle = '#334155';
                cCtx.font = `400 3.6px ${fontStack}`;
                passageLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                curY += passageLines.length * 4.4 + 1.0;
                
                // Draw answer
                cCtx.fillStyle = '#065f46';
                cCtx.font = `700 3.6px ${fontStack}`;
                answerLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 4, curY + lIdx * 4.4);
                });
                lastContentBaseline = curY + (answerLines.length - 1) * 4.4;
              }
              break;
            }

            case 'math_vertical': {
              const numbers = solved.numbers || [];
              const maxRows = Math.max(1, numbers.length);
              const answerLen = (solved.answer || '').length;
              blockH = maxRows * 5.2 + answerLen * 0.4 + 10.0;
              if (!isDryRun) {
                // Item number
                cCtx.fillStyle = '#020617';
                cCtx.font = `700 3.8px ${fontStack}`;
                cCtx.textAlign = 'left';
                cCtx.fillText(`${startNum}.`, MARGIN_LEFT, curY + 1.5);

                // Math stack (right-aligned, with spaced digits)
                const stackX = MARGIN_LEFT + 20;
                cCtx.font = `600 4.6px ${fontStack}`;
                cCtx.textAlign = 'right';
                cCtx.fillStyle = '#020617';
                cCtx.letterSpacing = '2.4px'; // Add character spacing for column alignment
                
                numbers.forEach((num, nIdx, arr) => {
                  const numY = curY + 2.0 + nIdx * 5.2;
                  if (nIdx === arr.length - 1 && solved.operator) {
                    // Last number with operator on left
                    cCtx.textAlign = 'left';
                    cCtx.font = `600 4.5px ${fontStack}`;
                    cCtx.letterSpacing = '0px';
                    cCtx.fillText(solved.operator, stackX - 14, numY);
                    cCtx.font = `600 4.6px ${fontStack}`;
                    cCtx.letterSpacing = '2.4px';
                    cCtx.textAlign = 'right';
                  }
                  cCtx.fillText(num, stackX, numY);
                });

                cCtx.letterSpacing = '0px'; // Reset letter spacing

                // Single line after last operand
                const lineY = curY + 2.0 + (numbers.length - 1) * 5.2 + 1.5 + 0.9; // 0.9mm padding after last number
                cCtx.strokeStyle = '#0f172a';
                cCtx.lineWidth = 0.35;
                cCtx.beginPath();
                cCtx.moveTo(stackX - 20, lineY);
                cCtx.lineTo(stackX, lineY);
                cCtx.stroke();

                // Blank writing space (9mm below line)
                const blankSpaceBottom = lineY + 9;

                lastContentBaseline = blankSpaceBottom;
                cCtx.textAlign = 'left';
              }
              break;
            }

            case 'math_missing_digit': {
              // Compute maxCols for strict column alignment
              const cleanRows = (solved.rows || []).map(r => String(r).trim()).filter(Boolean);
              const cleanResultRow = String(solved.resultRow || '').trim();
              const maxCols = Math.max(...cleanRows.map(r => r.length), cleanResultRow.length, 1);
              
              // Left-pad all rows to maxCols for alignment
              const paddedRows = cleanRows.map(r => r.padStart(maxCols, ' '));
              const paddedResultRow = cleanResultRow.padStart(maxCols, ' ');
              
              const maxRows = Math.max(1, paddedRows.length) + 1; // rows + resultRow
              blockH = maxRows * 5.5 + 8.0;
              if (!isDryRun) {
                // Item number
                cCtx.fillStyle = '#020617';
                cCtx.font = `700 3.8px ${fontStack}`;
                cCtx.textAlign = 'left';
                cCtx.fillText(`${startNum}.`, MARGIN_LEFT, curY + 1.5);

                // Helper to draw a cell (24px × 24px column)
                const drawCell = (char, cellX, cellY) => {
                  const colStepMm = 7.2; // ≈ 24px in mm
                  const colCenterX = cellX + colStepMm / 2;
                  
                  if (char === '□' || char === '_') {
                    // Draw 20px × 20px box centered in column
                    const boxSizeMm = 5.8; // ≈ 20px in mm
                    cCtx.strokeStyle = '#475569';
                    cCtx.lineWidth = 0.4;
                    cCtx.strokeRect(colCenterX - boxSizeMm / 2, cellY - boxSizeMm / 2, boxSizeMm, boxSizeMm);
                  } else if (char !== ' ') {
                    // Draw digit centered in column
                    cCtx.fillStyle = '#020617';
                    cCtx.font = `600 3.8px ${fontStack}`;
                    cCtx.textAlign = 'center';
                    cCtx.fillText(char, colCenterX, cellY);
                  }
                  // If char === ' ', leave empty
                };

                const operatorColWidth = 7.2; // ≈ 24px for operator column
                const stackX = MARGIN_LEFT + 15 + operatorColWidth; // Start after operator column
                const cellHeight = 4.8;

                // Draw operand rows
                paddedRows.forEach((row, rIdx) => {
                  const rowY = curY + 2.0 + rIdx * cellHeight;

                  // Draw operator on last row in dedicated column
                  if (rIdx === paddedRows.length - 1 && solved.operator) {
                    cCtx.fillStyle = '#020617';
                    cCtx.font = `600 3.8px ${fontStack}`;
                    cCtx.textAlign = 'center';
                    cCtx.fillText(solved.operator, MARGIN_LEFT + 15 + operatorColWidth / 2, rowY);
                  }

                  // Draw digits/boxes in fixed-width columns, right-to-left alignment
                  const chars = row.split('');
                  chars.forEach((char, colIdx) => {
                    const cellX = stackX + colIdx * 7.2; // 7.2mm per column
                    drawCell(char, cellX, rowY);
                  });
                });

                // Draw horizontal line spanning operator + all columns
                const lineY = curY + 2.0 + paddedRows.length * cellHeight;
                cCtx.strokeStyle = '#0f172a';
                cCtx.lineWidth = 0.4;
                cCtx.beginPath();
                cCtx.moveTo(MARGIN_LEFT + 15, lineY); // Start from operator column
                cCtx.lineTo(stackX + maxCols * 7.2, lineY); // End after all data columns
                cCtx.stroke();

                // Draw result row
                const resultY = lineY + 4.5;
                const resultChars = paddedResultRow.split('');
                resultChars.forEach((char, colIdx) => {
                  const cellX = stackX + colIdx * 7.2;
                  drawCell(char, cellX, resultY);
                });

                lastContentBaseline = resultY + 2.0;
              }
              break;
            }

            default: {
              const qText = `${startNum}. ${solved.question}`;
              const qLines = wrapTextLines(cCtx, qText, CONTENT_W - 4);
              const aLines = wrapTextLines(cCtx, `Ans: ${solved.answer}`, CONTENT_W - 10);
              blockH = qLines.length * 4.6 + aLines.length * 4.4 + 3.5;
              if (!isDryRun) {
                cCtx.fillStyle = '#0f172a';
                cCtx.font = `600 3.8px ${fontStack}`;
                qLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT, curY + lIdx * 4.6);
                });
                curY += qLines.length * 4.6 + 1.0;

                cCtx.fillStyle = '#1e1b4b';
                cCtx.font = `500 3.6px ${fontStack}`;
                aLines.forEach((line, lIdx) => {
                  cCtx.fillText(line, MARGIN_LEFT + 5, curY + lIdx * 4.4);
                });
                lastContentBaseline = curY + (aLines.length - 1) * 4.4;
              }
              break;
            }
          }

          if (solved.explanation) {
            cCtx.font = `italic 400 3.2px ${fontStack}`;
            const noteLines = wrapTextLines(cCtx, `Note: ${solved.explanation}`, CONTENT_W - 14);
            const noteLineH = 3.6;
            const notePadY = 2.0;
            const noteBoxH = noteLines.length * noteLineH + notePadY;
            const noteTopMargin = 1.8;
            blockH += noteBoxH + noteTopMargin;

            if (!isDryRun) {
              const boxY = lastContentBaseline + 2.0;
              const boxX = MARGIN_LEFT + 2;
              const boxW = CONTENT_W - 4;

              cCtx.fillStyle = '#fffbeb';
              cCtx.fillRect(boxX, boxY, boxW, noteBoxH);

              cCtx.fillStyle = '#d97706';
              cCtx.fillRect(boxX, boxY, 0.7, noteBoxH);

              cCtx.fillStyle = '#475569';
              cCtx.font = `italic 400 3.2px ${fontStack}`;
              cCtx.textAlign = 'left';
              noteLines.forEach((line, lIdx) => {
                cCtx.fillText(line, boxX + 2.6, boxY + 2.8 + lIdx * noteLineH);
              });
            }
          }

          return blockH;
        };

        // --- Pass 1: Dry run to determine total Answer Key pages ---
        let totalAkPages = 1;
        {
          const tempCanvas = document.createElement('canvas');
          const dryCtx = tempCanvas.getContext('2d');
          let dryY = 18 + 14;

          worksheet.sections.forEach((section) => {
            if (dryY + 10 > PAGE_H - 22) {
              totalAkPages++;
              dryY = 18 + 14;
            }
            dryY += 6.5;

            (section.items || []).forEach((item, idx) => {
              const itemH = processCanvasItem(dryCtx, section, item, idx, dryY, true);
              if (dryY + itemH > PAGE_H - 22) {
                totalAkPages++;
                dryY = 18 + 14 + 6.5;
              }
              dryY += itemH;
            });

            dryY += 4;
          });
        }

        // --- Pass 2: Draw and flush to PDF ---
        pdf.addPage();
        let { canvas, ctx } = createPageCanvas();
        let akCurrentPage = 1;
        let y = drawAkHeader(ctx, false);

        worksheet.sections.forEach((section) => {
          if (y + 10 > PAGE_H - 22) {
            drawAkFooter(ctx, akCurrentPage, totalAkPages);
            pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, PAGE_W, PAGE_H);
            pdf.addPage();
            akCurrentPage++;
            ({ canvas, ctx } = createPageCanvas());
            y = drawAkHeader(ctx, true);
          }

          y = drawAkSectionHeader(ctx, section.title, false, y);

          (section.items || []).forEach((item, idx) => {
            const itemH = processCanvasItem(ctx, section, item, idx, y, true);
            if (y + itemH > PAGE_H - 22) {
              drawAkFooter(ctx, akCurrentPage, totalAkPages);
              pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, PAGE_W, PAGE_H);
              pdf.addPage();
              akCurrentPage++;
              ({ canvas, ctx } = createPageCanvas());
              y = drawAkHeader(ctx, true);
              y = drawAkSectionHeader(ctx, section.title, true, y);
            }

            processCanvasItem(ctx, section, item, idx, y, false);
            y += itemH;
          });

          y += 4;
        });

        // Final footer and flush
        drawAkFooter(ctx, akCurrentPage, totalAkPages);
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, PAGE_W, PAGE_H);
      }

      // Generate filename
      const fname =
        `${worksheet.header.chapter || 'Worksheet'}_${new Date().toISOString().split('T')[0]}.pdf`.replace(/[^a-z0-9_\-\.]/gi, '_');

      pdf.save(fname);
      showToast(`PDF saved as ${fname}`);
    } catch (err) {
      console.error('PDF Error:', err);
      showToast(`PDF Error: ${err.message}`, 'error');
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // --- Measured pagination state with instant SSR fallback ---
  const [paginatedPages, setPaginatedPages] = useState(() => paginateWorksheet(worksheet));

  useIsomorphicLayoutEffect(() => {
    let isMounted = true;

    const runMeasurement = () => {
      if (!measureContainerRef.current) return;
      try {
        const measured = measureAndPaginate(measureContainerRef.current, worksheet, resolvedShowHeader);
        if (isMounted && measured && measured.length > 0) {
          setPaginatedPages(measured);
        }
      } catch (err) {
        console.warn('DOM measurement error, falling back to heuristic:', err);
        if (isMounted) {
          setPaginatedPages(paginateWorksheet(worksheet));
        }
      }
    };

    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (isMounted) runMeasurement();
      });
    } else {
      runMeasurement();
    }

    return () => {
      isMounted = false;
    };
  }, [worksheet, paperFontStyle, resolvedShowHeader]);

  // --- Measured Answer Key Pagination with Instant SSR Fallback ---
  const [answerKeyPages, setAnswerKeyPages] = useState(() => paginateAnswerKey(worksheet));

  useIsomorphicLayoutEffect(() => {
    if (!showAnswerKey) return;
    let isMounted = true;

    const runAkMeasurement = () => {
      if (!answerKeyMeasureRef.current) return;
      try {
        const measured = paginateAnswerKey(worksheet, answerKeyMeasureRef.current);
        if (isMounted && measured && measured.length > 0) {
          setAnswerKeyPages(measured);
        }
      } catch (err) {
        console.warn('Answer Key DOM measurement error, falling back to heuristic:', err);
        if (isMounted) {
          setAnswerKeyPages(paginateAnswerKey(worksheet));
        }
      }
    };

    if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        if (isMounted) runAkMeasurement();
      });
    } else {
      runAkMeasurement();
    }

    return () => {
      isMounted = false;
    };
  }, [worksheet, paperFontStyle, showAnswerKey]);

  // --- Update a section ---
  const updateSection = (sectionId, updates) => {
    setWorksheet((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, ...updates } : s))
    }));
  };

  // --- Update an item within a section ---
  const updateItem = (sectionId, itemId, updates) => {
    setWorksheet((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId
          ? {
              ...s,
              items: s.items.map((item) => (item.id === itemId ? { ...item, ...updates } : item))
            }
          : s
      )
    }));
  };

  // --- Add item to section ---
  const addItem = (sectionId) => {
    setWorksheet((prev) => ({
      ...prev,
      sections: prev.sections.map((s) => {
        if (s.id !== sectionId) return s;
        const newId = `item-${Date.now()}`;
        const newItem =
          s.type === 'true_false'
            ? { id: newId, prompt: 'Question here...', answer: 'True' }
            : s.type === 'matching'
            ? { id: newId, left: 'Left item', right: 'Right item', answer: '' }
            : s.type === 'word_meaning'
            ? { id: newId, word: 'word', meaning: 'definition', sentence: 'example' }
            : s.type === 'word_meaning_only'
            ? { id: newId, word: 'word', answer: '', explanation: '' }
            : s.type === 'make_sentence'
            ? { id: newId, word: 'word', answer: '', explanation: '' }
            : s.type === 'mcq'
            ? { id: newId, prompt: 'Question?', options: ['Option A', 'Option B'], answer: 'a' }
            : s.type === 'math_box'
            ? { id: newId, prompt: 'Problem:', boxHeight: 26, answer: '' }
            : s.type === 'math_vertical'
            ? { id: newId, numbers: ['53,426', '4,28,327'], operator: '+', answer: '' }
            : s.type === 'math_missing_digit'
            ? { id: newId, rows: ['68645', '□6□2□'], operator: '−', resultRow: '4□423', answer: '', explanation: '' }
            : s.type === 'passage_cloze'
            ? { id: newId, passage: 'The men worked ( patient / patiently ) under the hot sun. They were very ___________.', referencePassage: '', answer: 'patiently' }
            : s.type === 'tick_sentence'
            ? { id: newId, sentenceA: 'Sentence A here...', sentenceB: 'Sentence B here...', answer: 'A' }
            : s.type === 'inline_choice'
            ? { id: newId, sentence: 'Jakarta is the capital of [Indonesia | Republic of Indonesia].', answer: '', explanation: '' }
            : { id: newId, prompt: 'Question...', answer: '', lines: 3 };
        return { ...s, items: [...s.items, newItem] };
      })
    }));
  };

  // --- Delete item ---
  const deleteItem = (sectionId, itemId) => {
    setWorksheet((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === sectionId ? { ...s, items: s.items.filter((item) => item.id !== itemId) } : s
      )
    }));
  };

  // --- Bulk paste handler ---
  const handleBulkPaste = () => {
    if (!bulkText.trim() || !bulkModalSectionId) return;
    const section = worksheet.sections.find((s) => s.id === bulkModalSectionId);
    if (!section) return;

    const lines = bulkText
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    const newItems = lines.map((line) => {
      const id = `item-${Date.now()}-${Math.random()}`;
      if (section.type === 'fill_blanks') {
        return { id, prompt: line, answer: '' };
      } else if (section.type === 'true_false') {
        return { id, prompt: line, answer: 'True' };
      } else if (section.type === 'short_qa') {
        return { id, prompt: line, answer: '', lines: 3 };
      } else if (section.type === 'mcq') {
        return { id, prompt: line, options: ['Option A', 'Option B'], answer: 'a' };
      } else if (section.type === 'matching') {
        let left = '';
        let right = '';
        
        // Priority 1: Pipe '|'
        if (line.includes('|')) {
          const idx = line.indexOf('|');
          left = line.slice(0, idx).trim();
          right = line.slice(idx + 1).trim();
        }
        // Priority 2: Tab '\t+'
        else if (line.includes('\t')) {
          const parts = line.split(/\t+/);
          left = parts[0].trim();
          right = parts.slice(1).join(' ').trim();
        }
        // Priority 3: 2 or more spaces '  +'
        else if (/ {2,}/.test(line)) {
          const match = line.match(/^(.*?)\s{2,}(.+)$/);
          if (match) {
            left = match[1].trim();
            right = match[2].trim();
          } else {
            left = line.trim();
            right = '';
          }
        }
        // Fallback
        else {
          left = line.trim();
          right = '';
        }
        
        return { id, left, right, answer: '' };
      } else if (section.type === 'word_meaning') {
        const parts = line.split('|');
        return { id, word: parts[0]?.trim() || '', meaning: parts[1]?.trim() || '', sentence: '' };
      } else if (section.type === 'word_meaning_only') {
        const parts = line.split('|');
        return { id, word: parts[0]?.trim() || '', answer: parts[1]?.trim() || '', explanation: '' };
      } else if (section.type === 'make_sentence') {
        const parts = line.split('|');
        return { id, word: parts[0]?.trim() || '', answer: parts[1]?.trim() || '', explanation: '' };
      } else if (section.type === 'math_vertical') {
        // Parse: "30006 + 849 + 17 + 542268" or "53,426 + 4,28,327 = 4,81,753"
        let exprPart = line;
        let ansPart = '';
        
        // Optional answer support: split on = or | first
        const [expr, ans] = line.split(/[=|]/).map(s => s.trim());
        exprPart = expr || line;
        ansPart = ans || '';
        
        // Detect primary operator from exprPart
        let operator = '';
        if (/[×*]/.test(exprPart)) {
          operator = '×';
        } else if (/[÷/]/.test(exprPart)) {
          operator = '÷';
        } else if (/[−-]/.test(exprPart)) {
          operator = /−/.test(exprPart) ? '−' : '-';
        } else {
          operator = '+';
        }
        
        // Split by ALL occurrences of operators
        const operands = exprPart.split(/\s*[+\-−×*÷/]\s*/)
          .map(s => s.trim())
          .filter(Boolean);
        
        return { id, numbers: operands, operator, answer: ansPart };
      } else if (section.type === 'math_missing_digit') {
        // Parse: "row1 | row2 | resultRow | answer"  or "68645 | _6_2_ | 4_423 | 42423"
        // Auto-detect operator if row2 starts with - or + prefix
        const parts = line.split('|').map(p => p.trim());
        const rows = [];
        let resultRow = '';
        let answerStr = '';
        let operator = '−';

        if (parts.length >= 2) {
          // Check if row2 starts with operator
          let row2 = parts[1];
          if (/^[+−-]/.test(row2)) {
            operator = row2[0] === '+' ? '+' : (row2[0] === '−' ? '−' : '−');
            row2 = row2.slice(1).trim();
          }
          rows.push(parts[0]);
          rows.push(row2);
        }

        if (parts.length >= 3) {
          resultRow = parts[2];
        }
        if (parts.length >= 4) {
          answerStr = parts[3];
        }

        // Convert _ to □ in rows and resultRow
        const normalizedRows = rows.map(r => r.replace(/_/g, '□'));
        const normalizedResultRow = resultRow.replace(/_/g, '□');

        return { id, rows: normalizedRows, operator, resultRow: normalizedResultRow, answer: answerStr, explanation: '' };
      } else if (section.type === 'passage_cloze') {
        return { id, passage: line, referencePassage: '', answer: '' };
      } else if (section.type === 'tick_sentence') {
        const parts = line.split('|');
        return { id, sentenceA: parts[0]?.trim() || '', sentenceB: parts[1]?.trim() || '', answer: 'A' };
      } else if (section.type === 'inline_choice') {
        return { id, sentence: line.trim(), answer: '', explanation: '' };
      } else {
        return { id, prompt: line, answer: '', boxHeight: 26 };
      }
    });

    setWorksheet((prev) => ({
      ...prev,
      sections: prev.sections.map((s) =>
        s.id === bulkModalSectionId
          ? {
              ...s,
              items: [...s.items, ...newItems]
            }
          : s
      )
    }));

    setBulkModalSectionId(null);
    setBulkText('');
    showToast(`Added ${newItems.length} items`);
  };

  // --- Saved Worksheets Management Actions (with Firestore support) ---
  const handleUpdateSaved = async () => {
    if (!worksheet.header.chapter?.trim()) {
      showToast('Please set the chapter name first', 'error');
      return;
    }

    const updatedSheet = {
      ...worksheet,
      updatedAt: new Date().toISOString()
    };
    setWorksheet(updatedSheet);

    // Save to Firestore if admin and callback available
    if (isAdmin && onSaveToFirestore && typeof onSaveToFirestore === 'function') {
      const success = await onSaveToFirestore(updatedSheet);
      if (!success) return;
    }

    if (editingSavedId && savedChapters.some((s) => s.id === editingSavedId)) {
      setSavedChapters((prev) =>
        prev.map((s) => (s.id === editingSavedId ? updatedSheet : s))
      );
      showToast(`Updated "${worksheet.header.chapter}"`);
    } else {
      const newId = worksheet.id || `sheet-${Date.now()}`;
      const newSheet = { ...updatedSheet, id: newId };
      setWorksheet(newSheet);
      setEditingSavedId(newId);
      setSavedChapters((prev) => [newSheet, ...prev.filter((s) => s.id !== newId)]);
      showToast(`Saved "${worksheet.header.chapter}" to saved worksheets`);
    }
  };

  const handleSaveAsNew = async () => {
    if (!worksheet.header.chapter?.trim()) {
      showToast('Please set the chapter name first', 'error');
      return;
    }
    const newId = `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newSheet = {
      ...JSON.parse(JSON.stringify(worksheet)),
      id: newId,
      updatedAt: new Date().toISOString()
    };

    // Save to Firestore if admin and callback available
    if (isAdmin && onSaveToFirestore && typeof onSaveToFirestore === 'function') {
      const success = await onSaveToFirestore(newSheet);
      if (!success) return;
    }

    setWorksheet(newSheet);
    setEditingSavedId(newId);
    setSavedChapters((prev) => [newSheet, ...prev]);
    showToast(`Saved as new worksheet: "${newSheet.header.chapter}"`);
  };

  const loadAndEditWorksheet = (sheet) => {
    // Non-admins can load but cannot edit
    if (!isAdmin) {
      showToast('Read-only mode. Contact an admin to edit worksheets.', 'info');
    }

    const cloned = JSON.parse(JSON.stringify(sheet));
    const targetId = cloned.id || `sheet-${Date.now()}`;
    cloned.id = targetId;
    cloned.updatedAt = cloned.updatedAt || new Date().toISOString();
    setWorksheet(cloned);
    setEditingSavedId(targetId);
    setActiveTab(cloned.sections[0]?.id || 'sec-1');
    setIsSavedDrawerOpen(false);
    setMobileView('studio');
    showToast(`Loaded "${cloned.header?.chapter || 'Worksheet'}" for viewing`);
  };

  const duplicateSavedWorksheet = async (sheet) => {
    if (!isAdmin) {
      showToast('Only admins can duplicate worksheets', 'error');
      return;
    }

    const newId = `sheet-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cloned = JSON.parse(JSON.stringify(sheet));
    const dupTitle = cloned.header?.chapter ? `${cloned.header.chapter} (Copy)` : 'Worksheet (Copy)';
    const duplicated = {
      ...cloned,
      id: newId,
      updatedAt: new Date().toISOString(),
      header: {
        ...cloned.header,
        chapter: dupTitle
      }
    };

    // Save to Firestore if callback available
    if (onSaveToFirestore && typeof onSaveToFirestore === 'function') {
      const success = await onSaveToFirestore(duplicated);
      if (!success) return;
    }

    setSavedChapters((prev) => [duplicated, ...prev]);
    showToast(`Duplicated: "${dupTitle}"`);
  };

  const deleteSavedWorksheet = async (id) => {
    if (!isAdmin) {
      showToast('Only admins can delete worksheets', 'error');
      return;
    }

    // Delete from Firestore if callback available
    if (onDeleteFromFirestore && typeof onDeleteFromFirestore === 'function') {
      const success = await onDeleteFromFirestore(id);
      if (!success) return;
    }

    setSavedChapters((prev) => prev.filter((w) => w.id !== id));
    if (editingSavedId === id) {
      setEditingSavedId(null);
    }
    setDeleteConfirmId(null);
    showToast('Worksheet deleted');
  };

  const handleCreateNewWorksheet = () => {
    const newId = `sheet-${Date.now()}`;
    const blankSheet = {
      id: newId,
      updatedAt: new Date().toISOString(),
      header: {
        title: 'HOMEWORK PRACTICE SHEET',
        studentName: worksheet.header?.studentName || 'Wafi',
        grade: worksheet.header?.grade || 'Grade 3',
        subject: worksheet.header?.subject || 'Science',
        chapter: 'New Practice Chapter'
      },
      sections: []
    };
    setWorksheet(blankSheet);
    setEditingSavedId(newId);
    setActiveTab(blankSheet.sections[0]?.id || '');
    setSavedChapters((prev) => [blankSheet, ...prev]);
    setIsSavedDrawerOpen(false);
    setMobileView('studio');
    showToast('Created new blank worksheet and added to Saved Sheets');
  };

  const exportBackupJson = () => {
    try {
      const backupData = {
        appName: 'WafiWorksheetBuilder',
        backupVersion: 1,
        exportedAt: new Date().toISOString(),
        totalWorksheets: savedChapters.length,
        worksheets: savedChapters
      };
      const dataStr = JSON.stringify(backupData, null, 2);
      const blob = new Blob([dataStr], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const dateStr = new Date().toISOString().split('T')[0];
      a.download = `wafi_worksheets_backup_${dateStr}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`Exported backup with ${savedChapters.length} worksheet(s)`);
    } catch (err) {
      console.error('Backup export error:', err);
      showToast('Failed to export backup file', 'error');
    }
  };

  const handleImportBackup = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const raw = JSON.parse(evt.target?.result);
        let incoming = [];
        if (raw && Array.isArray(raw.worksheets)) {
          incoming = raw.worksheets;
        } else if (Array.isArray(raw)) {
          incoming = raw;
        } else if (raw && raw.header && raw.sections) {
          incoming = [raw];
        }

        if (!incoming || incoming.length === 0) {
          showToast('No valid worksheets found in JSON file', 'error');
          return;
        }

        const validated = incoming.map((item, idx) => ({
          ...item,
          id: item.id || `sheet-import-${Date.now()}-${idx}`,
          updatedAt: item.updatedAt || new Date().toISOString(),
          header: {
            title: item.header?.title || 'HOMEWORK PRACTICE SHEET',
            studentName: item.header?.studentName || 'Wafi',
            grade: item.header?.grade || 'Grade 3',
            subject: item.header?.subject || 'General',
            chapter: item.header?.chapter || `Imported Sheet ${idx + 1}`
          },
          sections: Array.isArray(item.sections) ? item.sections : []
        }));

        setSavedChapters((prev) => {
          const map = new Map();
          prev.forEach((p) => map.set(p.id, p));
          validated.forEach((v) => map.set(v.id, v));
          return Array.from(map.values());
        });

        showToast(`Successfully imported ${validated.length} worksheet(s)`);
      } catch (err) {
        console.error('Backup import error:', err);
        showToast('Invalid JSON file format', 'error');
      } finally {
        if (backupFileInputRef.current) {
          backupFileInputRef.current.value = '';
        }
      }
    };
    reader.readAsText(file);
  };

  // Backwards compatible aliases
  const saveToBank = handleUpdateSaved;
  const deleteFromBank = deleteSavedWorksheet;
  const loadFromBank = loadAndEditWorksheet;

  // --- Export/Import Handlers ---
  const exportAsJson = () => {
    const data = JSON.stringify(worksheet, null, 2);
    const blob = new Blob([data], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${worksheet.header.chapter || 'worksheet'}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Downloaded as JSON');
  };

  const handleImportFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = JSON.parse(evt.target?.result);
        if (data.header && data.sections) {
          setWorksheet(data);
          setActiveTab(data.sections[0]?.id || 'sec-1');
          showToast('Imported successfully');
        } else {
          showToast('Invalid worksheet format', 'error');
        }
      } catch {
        showToast('Failed to parse file', 'error');
      }
    };
    reader.readAsText(file);
  };

  // --- Main Render ---
  return (
    <div className="flex h-screen flex-col bg-gradient-to-br from-slate-50 to-slate-100 font-sans">
      {/* CONSOLIDATED HEADER */}
      <div className="border-b border-slate-200 bg-white shadow-xs">
        <div className="flex w-full items-center justify-between px-3 sm:px-4 py-2.5 gap-2">
          <div className="flex items-center gap-3 min-w-0">
            {/* Back Button */}
            {onBack && (
              <button
                onClick={onBack}
                className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 transition-colors shrink-0"
                title="Go back to homework"
                aria-label="Back to homework"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            )}
            {/* Title with Book Icon */}
            <BookMarked className="h-6 w-6 text-indigo-600 shrink-0" />
            <h1 className="text-base sm:text-lg font-bold text-slate-900 shrink-0 whitespace-nowrap">Wafi Worksheet Builder</h1>
            {/* Editing Status Badge */}
            {activeSavedSheet && (
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 truncate max-w-[260px] lg:max-w-[360px] xl:max-w-[460px]" title={worksheet.header.chapter}>
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                Editing: {worksheet.header.chapter || 'Worksheet'}
              </span>
            )}
            {/* Sync Status Badge */}
            {isLoading ? (
              <div className="hidden md:flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 text-[11px] font-medium shrink-0 whitespace-nowrap">
                <div className="w-2 h-2 rounded-full bg-blue-500 animate-pulse" />
                <span>Syncing...</span>
              </div>
            ) : isAdmin ? (
              <div className="hidden md:flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-300 text-[11px] font-medium shrink-0 whitespace-nowrap">
                {isOnline ? (
                  <>
                    <Cloud className="w-3 h-3" />
                    <span>Cloud Synced</span>
                  </>
                ) : (
                  <>
                    <CloudOff className="w-3 h-3" />
                    <span>Offline</span>
                  </>
                )}
              </div>
            ) : (
              <div className="hidden md:flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 text-[11px] font-medium shrink-0 whitespace-nowrap">
                <Eye className="w-3 h-3" />
                <span>Read-Only</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* SAVE ACTIONS (Admin Only) */}
            {isAdmin && (
              <>
                {activeSavedSheet ? (
                  <button
                    onClick={handleUpdateSaved}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-xs transition-colors"
                    title="Overwrite and update the existing saved worksheet"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Update Saved</span>
                  </button>
                ) : (
                  <button
                    onClick={handleSaveAsNew}
                    className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-bold text-white hover:bg-indigo-700 shadow-xs transition-colors"
                    title="Save to Saved Sheets"
                  >
                    <Save className="h-3.5 w-3.5" />
                    <span>Save</span>
                  </button>
                )}
                <button
                  onClick={handleSaveAsNew}
                  className="hidden xl:flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-400 shadow-2xs transition-colors"
                  title="Save as a brand-new copy"
                >
                  <Copy className="h-3.5 w-3.5 text-slate-500" />
                  <span>Save as New</span>
                </button>
              </>
            )}
            
            {/* SAVED SHEETS BUTTON */}
            <button
              onClick={() => setIsSavedDrawerOpen(true)}
              className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50/90 px-3 py-2 text-xs sm:text-sm font-semibold text-indigo-700 hover:bg-indigo-100 hover:border-indigo-300 transition-all shadow-2xs"
              title="View and manage all saved worksheets"
            >
              <FolderOpen className="h-4 w-4 text-indigo-600" />
              <span className="hidden xs:inline">Saved Sheets</span>
              <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white leading-none">
                {savedChapters.length}
              </span>
            </button>

            <button
              onClick={() => setShowHeaderSettings(!showHeaderSettings)}
              className="rounded-lg border border-slate-300 px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              title="Edit worksheet header"
            >
              Header
            </button>
            <button
              onClick={() => {
                const nextShowAnswerKey = !showAnswerKey;
                setShowAnswerKey(nextShowAnswerKey);
                if (nextShowAnswerKey) {
                  setMobileView('preview');
                  requestAnimationFrame(() => {
                    answerKeySheetRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  });
                }
              }}
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 sm:px-3 py-2 text-xs sm:text-sm font-medium transition-colors ${
                showAnswerKey
                  ? 'border-amber-500 bg-amber-50 text-amber-800'
                  : 'border-slate-300 text-slate-700 hover:bg-slate-50'
              }`}
              title="Toggle Answer Key inclusion in preview and PDF"
            >
              {showAnswerKey ? <Eye className="h-4 w-4 text-amber-600" /> : <EyeOff className="h-4 w-4" />}
              <span className="hidden sm:inline">Answer Key</span>
            </button>
            <button
              onClick={handlePrintWorksheet}
              className="flex items-center gap-1.5 rounded-lg bg-slate-700 px-3 sm:px-3.5 py-2 text-white text-xs sm:text-sm font-medium hover:bg-slate-800 transition-colors"
              title="Print using browser dialog"
            >
              <Printer className="h-4 w-4" />
              <span className="hidden sm:inline">Print</span>
            </button>
            <button
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 sm:px-4 py-2 text-white text-xs sm:text-sm font-medium hover:bg-indigo-700 disabled:bg-slate-400 transition-colors"
              title="Download as crisp A4 PDF"
            >
              <Download className="h-4 w-4" />
              <span>{isDownloadingPdf ? 'Generating...' : 'PDF'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* TOAST */}
      {toast && (
        <div
          className={`fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-white font-medium shadow-lg transition-all ${
            toast.type === 'error' ? 'bg-red-500' : 'bg-green-600'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* MOBILE VIEW TOGGLE */}
      <div className="lg:hidden border-b border-slate-200 bg-white px-4 py-2">
        <div className="flex gap-2">
          <button
            onClick={() => setMobileView('studio')}
            className={`flex-1 rounded px-3 py-2 text-sm font-medium ${
              mobileView === 'studio' ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-700'
            }`}
          >
            Studio
          </button>
          <button
            onClick={() => setMobileView('preview')}
            className={`flex-1 rounded px-3 py-2 text-sm font-medium ${
              mobileView === 'preview' ? 'bg-indigo-600 text-white' : 'border border-slate-300 text-slate-700'
            }`}
          >
            Preview
          </button>
        </div>
      </div>

      {/* MAIN CONTENT */}
      <div className="flex flex-1 overflow-hidden">
        {/* STUDIO PANEL (Admin Edit Mode) */}
        {isAdmin ? (
          <div
            className={`w-full lg:w-2/5 overflow-y-auto border-r border-slate-200 bg-white p-6 lg:block ${
              mobileView !== 'studio' ? 'hidden' : ''
            }`}
          >
          {showHeaderSettings && (
            <div className="mb-6 rounded-lg border border-indigo-200 bg-indigo-50/70 p-4">
              <h3 className="mb-3 font-bold text-slate-900">Header Settings</h3>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Title</label>
                  <input
                    type="text"
                    value={worksheet.header.title}
                    onChange={(e) =>
                      setWorksheet({ ...worksheet, header: { ...worksheet.header, title: e.target.value } })
                    }
                    className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Student Name</label>
                    <input
                      type="text"
                      value={worksheet.header.studentName}
                      onChange={(e) =>
                        setWorksheet({ ...worksheet, header: { ...worksheet.header, studentName: e.target.value } })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Grade / Class</label>
                    <input
                      type="text"
                      value={worksheet.header.grade}
                      onChange={(e) =>
                        setWorksheet({ ...worksheet, header: { ...worksheet.header, grade: e.target.value } })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Subject</label>
                    <input
                      type="text"
                      value={worksheet.header.subject}
                      onChange={(e) =>
                        setWorksheet({ ...worksheet, header: { ...worksheet.header, subject: e.target.value } })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 uppercase mb-1">Chapter / Topic</label>
                    <input
                      type="text"
                      value={worksheet.header.chapter}
                      onChange={(e) =>
                        setWorksheet({ ...worksheet, header: { ...worksheet.header, chapter: e.target.value } })
                      }
                      className="w-full rounded border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ADD SECTION BUTTON WITH CATEGORIZED POPOVER */}
          <div className="mb-4 relative" ref={addSectionMenuRef}>
            <button
              onClick={() => setIsAddSectionOpen(!isAddSectionOpen)}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 hover:bg-indigo-100 transition-colors"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Section</span>
            </button>

            {/* Categorized Popover Menu */}
            {isAddSectionOpen && (
              <div className="absolute top-full left-0 mt-2 w-[340px] sm:w-[400px] bg-white rounded-xl border border-slate-200 shadow-xl p-3 z-40">
                {/* General Category */}
                <div className="mb-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    General
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {['short_qa', 'fill_blanks', 'true_false', 'matching', 'mcq'].map((typeId) => {
                      const type = SECTION_TYPES.find((t) => t.id === typeId);
                      const Icon = type?.icon;
                      return (
                        <button
                          key={typeId}
                          onClick={() => {
                            addSection(typeId);
                            setIsAddSectionOpen(false);
                          }}
                          className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 transition-colors"
                        >
                          {Icon && <Icon className="h-3.5 w-3.5 text-indigo-600" />}
                          <span className="truncate">{type?.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Language & Vocab Category */}
                <div className="mb-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Language & Vocab
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {['word_meaning_only', 'make_sentence', 'passage_cloze', 'tick_sentence', 'inline_choice', 'passage_split_box'].map((typeId) => {
                      const type = SECTION_TYPES.find((t) => t.id === typeId);
                      const Icon = type?.icon;
                      return (
                        <button
                          key={typeId}
                          onClick={() => {
                            addSection(typeId);
                            setIsAddSectionOpen(false);
                          }}
                          className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 transition-colors"
                        >
                          {Icon && <Icon className="h-3.5 w-3.5 text-indigo-600" />}
                          <span className="truncate">{type?.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Mathematics Category */}
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                    Mathematics
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {['math_vertical', 'math_missing_digit', 'math_box'].map((typeId) => {
                      const type = SECTION_TYPES.find((t) => t.id === typeId);
                      const Icon = type?.icon;
                      return (
                        <button
                          key={typeId}
                          onClick={() => {
                            addSection(typeId);
                            setIsAddSectionOpen(false);
                          }}
                          className="flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 hover:bg-indigo-50 hover:border-indigo-300 hover:text-indigo-700 transition-colors"
                        >
                          {Icon && <Icon className="h-3.5 w-3.5 text-indigo-600" />}
                          <span className="truncate">{type?.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* SECTION EDITOR TABS */}
          <div className="mb-4 flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2">
            {worksheet.sections.map((section, sIdx) => (
              <button
                key={section.id}
                onClick={() => setActiveTab(section.id)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                  activeTab === section.id
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {String.fromCharCode(65 + sIdx)}. {section.title.replace(/^[A-Z]\.\s*/, '').slice(0, 14)}
              </button>
            ))}
            <button
              onClick={() => setActiveTab('manual')}
              className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                activeTab === 'manual'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              Saved Sheets ({savedChapters.length})
            </button>
          </div>

          {/* SECTION EDITING */}
          {activeTab !== 'manual' && worksheet.sections.length > 0 && (
            <div className="space-y-6">
              {worksheet.sections.map((section) =>
                section.id === activeTab ? (
                  <div key={section.id} className="rounded-lg border border-slate-200 p-4">
                    {/* Row 1: Section Title + Delete Button */}
                    <div className="mb-4 flex items-center gap-3 border-b border-slate-200 pb-3 width-full">
                      <div className="flex-1" style={{ minWidth: 0 }}>
                        <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                          Section Title
                        </label>
                        <input
                          type="text"
                          value={section.title}
                          onChange={(e) => updateSection(section.id, { title: e.target.value })}
                          className="w-full rounded border border-slate-300 px-3 py-1.5 text-sm font-bold text-slate-900 focus:border-indigo-500 focus:outline-none"
                        />
                      </div>
                      <button
                        onClick={() => deleteSection(section.id)}
                        className="rounded-lg border border-red-200 p-2 text-red-600 hover:bg-red-50 transition-colors flex-shrink-0"
                        title="Delete this section"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Row 2: Reference Note (Optional) */}
                    <div className="mb-4" style={{ marginTop: '10px' }}>
                      <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">
                        Reference Note (Optional)
                      </label>
                      <textarea
                        value={section.referenceNote || ''}
                        onChange={(e) => updateSection(section.id, { referenceNote: e.target.value })}
                        placeholder="Add a reference paragraph, example, or rule note. Use **text** for bold formatting. Multi-line supported."
                        className="w-full rounded border border-slate-300 px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
                        rows="3"
                        style={{ resize: 'vertical', minHeight: '60px' }}
                      />
                      <p className="text-xs text-slate-500 mt-1">Tip: Use **bold text** for inline formatting. Leave empty for no reference note.</p>
                    </div>

                    {/* Row 3: Space Below Control */}
                    <div className="mb-4 flex flex-wrap items-center gap-2" style={{ marginTop: '10px' }}>
                      <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">Space Below (px):</label>
                      <div className="flex gap-1">
                        {[0, 20, 40, 60, 80].map(val => (
                          <button
                            key={val}
                            onClick={() => updateSection(section.id, { bottomSpace: val })}
                            className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                              (section.bottomSpace || 0) === val
                                ? 'bg-indigo-600 text-white'
                                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                      <input
                        type="number"
                        min="0"
                        step="5"
                        value={section.bottomSpace || 0}
                        onChange={(e) => updateSection(section.id, { bottomSpace: Math.max(0, Number(e.target.value)) })}
                        className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none"
                        placeholder="0"
                        style={{ width: '64px' }}
                      />
                    </div>

                    {/* Row 4: Answer Label or Grid Cols (Conditional) */}
                    {section.type === 'short_qa' && (
                      <div className="flex flex-wrap items-center gap-2" style={{ marginTop: '8px' }}>
                        <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">Answer Label:</label>
                        <div className="flex gap-1">
                          {[
                            { value: 'Ans:', label: 'Ans:' },
                            { value: 'উত্তর:', label: 'উত্তর:' },
                            { value: '', label: 'None' }
                          ].map(opt => (
                            <button
                              key={opt.value}
                              onClick={() => updateSection(section.id, { answerLabel: opt.value })}
                              className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                                (section.answerLabel !== undefined ? section.answerLabel : 'Ans:') === opt.value
                                  ? 'bg-indigo-600 text-white'
                                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    {section.type === 'math_vertical' && (
                      <div className="flex flex-wrap items-center gap-2" style={{ marginTop: '8px' }}>
                        <label className="text-xs font-semibold text-slate-600 whitespace-nowrap">Grid Cols:</label>
                        <div className="flex gap-1">
                          {[2, 3].map(cols => (
                            <button
                              key={cols}
                              onClick={() => updateSection(section.id, { columnsPerRow: cols })}
                              className={`rounded px-2 py-1 text-xs font-semibold transition-colors ${
                                (section.columnsPerRow || 3) === cols
                                  ? 'bg-indigo-600 text-white'
                                  : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {cols}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Column Header Editor for word_meaning_only and make_sentence */}
                    {(section.type === 'word_meaning_only' || section.type === 'make_sentence') && (
                      <div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                        <div className="flex items-end gap-3">
                          <div className="flex-1">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">Column 1 Header</label>
                            <input
                              type="text"
                              value={section.col1Header ?? 'Word'}
                              onChange={(e) => updateSection(section.id, { col1Header: e.target.value })}
                              className="w-full rounded border border-blue-300 px-2 py-1.5 text-sm text-slate-900 bg-white focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          <div className="flex-1">
                            <label className="block text-xs font-semibold text-slate-600 mb-1">Column 2 Header</label>
                            <input
                              type="text"
                              value={section.col2Header ?? (section.type === 'word_meaning_only' ? 'Meaning' : 'Make Sentence')}
                              onChange={(e) => updateSection(section.id, { col2Header: e.target.value })}
                              className="w-full rounded border border-blue-300 px-2 py-1.5 text-sm text-slate-900 bg-white focus:border-indigo-500 focus:outline-none"
                            />
                          </div>
                          <div className="flex gap-1">
                            <button
                              onClick={() => updateSection(section.id, { col1Header: 'Word', col2Header: section.type === 'word_meaning_only' ? 'Meaning' : 'Make Sentence' })}
                              className="rounded px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors"
                              title="Reset to English"
                            >
                              EN
                            </button>
                            <button
                              onClick={() => updateSection(section.id, { col1Header: 'শব্দ', col2Header: section.type === 'word_meaning_only' ? 'অর্থ' : 'বাক্য রচনা' })}
                              className="rounded px-2.5 py-1.5 text-xs font-semibold bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 transition-colors"
                              title="Apply Bengali preset"
                            >
                              বাংলা
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {section.items.map((item, idx) => (
                      <div key={item.id} className="mb-4 rounded-lg bg-slate-50 p-3 text-sm">
                        <div className="mb-2 flex items-start justify-between gap-2">
                          <span className="font-medium text-slate-700">Item {idx + 1}</span>
                          <button
                            onClick={() => deleteItem(section.id, item.id)}
                            className="text-red-600 hover:text-red-700"
                            title="Delete item"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>

                        {section.type === 'matching' && (
                          <>
                            <input
                              type="text"
                              placeholder="Column A item..."
                              value={item.left || ''}
                              onChange={(e) => updateItem(section.id, item.id, { left: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Column B item..."
                              value={item.right || ''}
                              onChange={(e) => updateItem(section.id, item.id, { right: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </>
                        )}

                        {section.type === 'word_meaning' && (
                          <>
                            <input
                              type="text"
                              placeholder="Word..."
                              value={item.word || ''}
                              onChange={(e) => updateItem(section.id, item.id, { word: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Meaning..."
                              value={item.meaning || ''}
                              onChange={(e) => updateItem(section.id, item.id, { meaning: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                            <input
                              type="text"
                              placeholder="Example sentence..."
                              value={item.sentence || ''}
                              onChange={(e) => updateItem(section.id, item.id, { sentence: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </>
                        )}

                        {section.type === 'word_meaning_only' && (
                          <>
                            <input
                              type="text"
                              placeholder="Word..."
                              value={item.word || ''}
                              onChange={(e) => updateItem(section.id, item.id, { word: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </>
                        )}

                        {section.type === 'make_sentence' && (
                          <>
                            <input
                              type="text"
                              placeholder="Word..."
                              value={item.word || ''}
                              onChange={(e) => updateItem(section.id, item.id, { word: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </>
                        )}

                        {section.type === 'tick_sentence' && (
                          <>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Sentence A</label>
                              <textarea
                                placeholder="Enter first sentence..."
                                value={item.sentenceA || ''}
                                onChange={(e) => updateItem(section.id, item.id, { sentenceA: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={2}
                              />
                            </div>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Sentence B</label>
                              <textarea
                                placeholder="Enter second sentence..."
                                value={item.sentenceB || ''}
                                onChange={(e) => updateItem(section.id, item.id, { sentenceB: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={2}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Correct Sentence</label>
                              <div className="flex gap-2">
                                <button
                                  onClick={() => updateItem(section.id, item.id, { answer: 'A' })}
                                  className={`flex-1 rounded px-2 py-1 text-xs font-semibold transition-colors ${
                                    item.answer === 'A'
                                      ? 'bg-indigo-600 text-white'
                                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  A
                                </button>
                                <button
                                  onClick={() => updateItem(section.id, item.id, { answer: 'B' })}
                                  className={`flex-1 rounded px-2 py-1 text-xs font-semibold transition-colors ${
                                    item.answer === 'B'
                                      ? 'bg-indigo-600 text-white'
                                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                  }`}
                                >
                                  B
                                </button>
                              </div>
                            </div>
                          </>
                        )}

                        {section.type === 'inline_choice' && (
                          <>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Sentence with inline options</label>
                              <div className="text-xs text-slate-500 mb-1 italic">Use [Option 1 | Option 2] for inline tick boxes</div>
                              <textarea
                                placeholder="e.g. Jakarta is the capital of [Indonesia | Republic of Indonesia]."
                                value={item.sentence || ''}
                                onChange={(e) => updateItem(section.id, item.id, { sentence: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={3}
                              />
                            </div>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Answer</label>
                              <input
                                type="text"
                                placeholder="e.g. Hong Kong, the Tropic of Cancer"
                                value={item.answer || ''}
                                onChange={(e) => updateItem(section.id, item.id, { answer: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Explanation (optional)</label>
                              <textarea
                                placeholder="Teacher's note or explanation..."
                                value={item.explanation || ''}
                                onChange={(e) => updateItem(section.id, item.id, { explanation: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={2}
                              />
                            </div>
                          </>
                        )}

                        {section.type === 'passage_split_box' && (
                          <>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Passage with split boxes</label>
                              <div className="text-xs text-slate-500 mb-1 italic">Use [Option 1 | Option 2] for inline split boxes (paste paragraphs directly)</div>
                              <textarea
                                placeholder="e.g. Sarah (1) [ is | are ] a policewoman. She (2) [ work | works ] in the city."
                                value={item.passage || ''}
                                onChange={(e) => updateItem(section.id, item.id, { passage: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                                rows={4}
                              />
                            </div>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Answer</label>
                              <input
                                type="text"
                                placeholder="e.g. is, works"
                                value={item.answer || ''}
                                onChange={(e) => updateItem(section.id, item.id, { answer: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Explanation (optional)</label>
                              <textarea
                                placeholder="Teacher's note or explanation..."
                                value={item.explanation || ''}
                                onChange={(e) => updateItem(section.id, item.id, { explanation: e.target.value })}
                                className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={2}
                              />
                            </div>
                          </>
                        )}

                        {section.type === 'mcq' && (
                          <>
                            <textarea
                              placeholder="Question..."
                              value={item.prompt || ''}
                              onChange={(e) => updateItem(section.id, item.id, { prompt: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              rows={2}
                            />
                            <div className="space-y-1 mb-2">
                              {(item.options || []).map((opt, oIdx) => (
                                <input
                                  key={oIdx}
                                  type="text"
                                  placeholder={`Option ${String.fromCharCode(97 + oIdx)}`}
                                  value={opt}
                                  onChange={(e) => {
                                    const newOpts = [...(item.options || [])];
                                    newOpts[oIdx] = e.target.value;
                                    updateItem(section.id, item.id, { options: newOpts });
                                  }}
                                  className="mb-1 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                />
                              ))}
                            </div>
                            <button
                              onClick={() => {
                                const newOpts = [...(item.options || []), ''];
                                updateItem(section.id, item.id, { options: newOpts });
                              }}
                              className="text-xs text-indigo-600 hover:text-indigo-700 font-medium"
                            >
                              + Add option
                            </button>
                          </>
                        )}

                        {section.type === 'math_box' && (
                          <>
                            <textarea
                              placeholder="Problem..."
                              value={item.prompt || ''}
                              onChange={(e) => updateItem(section.id, item.id, { prompt: e.target.value })}
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              rows={2}
                            />
                            <input
                              type="number"
                              placeholder="Box height (mm)"
                              value={item.boxHeight || 26}
                              onChange={(e) =>
                                updateItem(section.id, item.id, { boxHeight: parseInt(e.target.value, 10) || 26 })
                              }
                              className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            />
                          </>
                        )}

                        {section.type === 'math_vertical' && (
                          <>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Numbers (one per line, top to bottom)
                              </label>
                              <textarea
                                placeholder="53,426&#10;4,28,327"
                                value={(item.numbers || []).join('\n')}
                                onChange={(e) => {
                                  const lines = e.target.value.split('\n');
                                  updateItem(section.id, item.id, { numbers: lines });
                                }}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                                rows={3}
                              />
                            </div>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Operator</label>
                              <select
                                value={item.operator || '+'}
                                onChange={(e) => updateItem(section.id, item.id, { operator: e.target.value })}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                <option value="">None</option>
                                <option value="+">+</option>
                                <option value="-">-</option>
                                <option value="×">×</option>
                              </select>
                            </div>
                          </>
                        )}

                        {section.type === 'math_missing_digit' && (
                          <>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Top Numbers (one per line, use □ or _ for blanks)
                              </label>
                              <textarea
                                placeholder="68645&#10;□6□2□"
                                value={(item.rows || []).join('\n')}
                                onChange={(e) => {
                                  const lines = e.target.value.split('\n');
                                  updateItem(section.id, item.id, { rows: lines });
                                }}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                                rows={3}
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const textarea = document.getElementById(`math-missing-digit-rows-${item.id}`);
                                  const currentText = (item.rows || []).join('\n') || '';
                                  const blank = '□';
                                  if (textarea) {
                                    const start = textarea.selectionStart ?? currentText.length;
                                    const newText = currentText.slice(0, start) + blank + currentText.slice(start);
                                    updateItem(section.id, item.id, { rows: newText.split('\n') });
                                    setTimeout(() => {
                                      textarea.focus();
                                      textarea.setSelectionRange(start + blank.length, start + blank.length);
                                    }, 0);
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors shadow-2xs"
                                title="Insert blank box (□)"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Insert Box (□)</span>
                              </button>
                            </div>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Operator</label>
                              <select
                                value={item.operator || '−'}
                                onChange={(e) => updateItem(section.id, item.id, { operator: e.target.value })}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                              >
                                <option value="+">+</option>
                                <option value="−">−</option>
                                <option value="×">×</option>
                                <option value="÷">÷</option>
                              </select>
                            </div>
                            <div className="mb-2">
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Result Row (use □ or _ for blanks, e.g., 4□423)
                              </label>
                              <input
                                type="text"
                                placeholder="4□423"
                                value={item.resultRow || ''}
                                onChange={(e) => updateItem(section.id, item.id, { resultRow: e.target.value })}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                              />
                            </div>
                          </>
                        )}

                        {section.type === 'passage_cloze' && (
                          <div className="space-y-2 mb-2">
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Reference Passage (Optional Top Box — wrap bold words in **word**)</label>
                              <textarea
                                placeholder="My brother and I (1) **are** at Uncle Ben's farm... (optional — renders in box above main passage)"
                                value={item.referencePassage || ''}
                                onChange={(e) => updateItem(section.id, item.id, { referencePassage: e.target.value })}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={3}
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">Passage Text</label>
                              <textarea
                                id={`passage-${item.id}`}
                                placeholder="Paste or type the passage here. Use (word1 / word2) for bracket choices or ____ for blanks. Example: The men worked (patient / patiently) under the hot sun..."
                                value={item.passage || ''}
                                onChange={(e) => updateItem(section.id, item.id, { passage: e.target.value })}
                                className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                rows={6}
                              />
                            </div>
                            <div className="flex gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  const textarea = document.getElementById(`passage-${item.id}`);
                                  const currentText = item.passage || '';
                                  const blank = '______';
                                  if (textarea) {
                                    const start = textarea.selectionStart ?? currentText.length;
                                    const end = textarea.selectionEnd ?? currentText.length;
                                    const newText = currentText.slice(0, start) + blank + currentText.slice(end);
                                    updateItem(section.id, item.id, { passage: newText });
                                    setTimeout(() => {
                                      textarea.focus();
                                      textarea.setSelectionRange(start + blank.length, start + blank.length);
                                    }, 0);
                                  } else {
                                    updateItem(section.id, item.id, { passage: currentText ? `${currentText} ${blank}` : blank });
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors shadow-2xs"
                                title="Insert blank (6 underscores)"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Insert Blank</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const textarea = document.getElementById(`passage-${item.id}`);
                                  const currentText = item.passage || '';
                                  const bracket = ' ( / ) ';
                                  if (textarea) {
                                    const start = textarea.selectionStart ?? currentText.length;
                                    const end = textarea.selectionEnd ?? currentText.length;
                                    const newText = currentText.slice(0, start) + bracket + currentText.slice(end);
                                    updateItem(section.id, item.id, { passage: newText });
                                    setTimeout(() => {
                                      textarea.focus();
                                      textarea.setSelectionRange(start + 3, start + 3);
                                    }, 0);
                                  } else {
                                    updateItem(section.id, item.id, { passage: currentText ? `${currentText} ${bracket}` : bracket });
                                  }
                                }}
                                className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-1 text-[11px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors shadow-2xs"
                                title="Insert bracket choice ( / )"
                              >
                                <Plus className="h-3 w-3" />
                                <span>Insert Bracket ( / )</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {section.type === 'fill_blanks' && (
                          <div className="mb-1.5 flex items-center justify-between text-xs">
                            <span className="text-[11px] text-slate-500">
                              Tip: Type underscores <code>___</code> for blanks (more = wider)
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                const textarea = document.getElementById(`prompt-fb-${item.id}`);
                                const currentText = item.prompt || '';
                                const blank = '____________';
                                if (textarea) {
                                  const start = textarea.selectionStart ?? currentText.length;
                                  const end = textarea.selectionEnd ?? currentText.length;
                                  const newText = currentText.slice(0, start) + blank + currentText.slice(end);
                                  updateItem(section.id, item.id, { prompt: newText });
                                  setTimeout(() => {
                                    textarea.focus();
                                    textarea.setSelectionRange(start + blank.length, start + blank.length);
                                  }, 0);
                                } else {
                                  updateItem(section.id, item.id, { prompt: currentText ? `${currentText} ${blank}` : blank });
                                }
                              }}
                              className="inline-flex items-center gap-1 rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700 border border-indigo-200 hover:bg-indigo-100 transition-colors shadow-2xs"
                              title="Insert 12 underscores at cursor"
                            >
                              <Plus className="h-3 w-3" />
                              <span>Insert Blank</span>
                            </button>
                          </div>
                        )}

                        {!['matching', 'word_meaning', 'word_meaning_only', 'make_sentence', 'mcq', 'math_box', 'passage_cloze', 'tick_sentence', 'inline_choice', 'math_vertical', 'math_missing_digit'].includes(section.type) && (
                          <textarea
                            id={section.type === 'fill_blanks' ? `prompt-fb-${item.id}` : undefined}
                            placeholder={
                              section.type === 'fill_blanks'
                                ? 'Question with blank (e.g. Water exists in ____________ states)...'
                                : 'Question / Prompt...'
                            }
                            value={item.prompt || ''}
                            onChange={(e) => updateItem(section.id, item.id, { prompt: e.target.value })}
                            className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                            rows={2}
                          />
                        )}

                        {section.type === 'short_qa' && (
                          <input
                            type="number"
                            min="1"
                            max="10"
                            placeholder="Lines"
                            value={item.lines || 3}
                            onChange={(e) =>
                              updateItem(section.id, item.id, { lines: parseInt(e.target.value, 10) || 3 })
                            }
                            className="mb-2 block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          />
                        )}

                        <textarea
                          placeholder="Answer (for answer key)..."
                          value={item.answer || ''}
                          onChange={(e) => updateItem(section.id, item.id, { answer: e.target.value })}
                          className="block w-full rounded border border-slate-300 px-2 py-1 text-xs"
                          rows={2}
                        />

                        <textarea
                          placeholder="Note / Explanation (optional)..."
                          value={item.explanation || ''}
                          onChange={(e) => updateItem(section.id, item.id, { explanation: e.target.value })}
                          className="mt-1.5 block w-full rounded border border-amber-200 bg-amber-50/40 px-2 py-1 text-xs text-slate-700 placeholder:text-slate-400 focus:border-amber-400 focus:outline-none"
                          rows={1}
                        />
                      </div>
                    ))}

                    <div className="space-y-2 border-t border-slate-200 pt-4">
                      <button
                        onClick={() => addItem(section.id)}
                        className="w-full rounded-lg bg-indigo-600 px-3 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
                      >
                        <Plus className="mr-2 inline h-4 w-4" />
                        Add Item
                      </button>
                      <button
                        onClick={() => setBulkModalSectionId(section.id)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                      >
                        <ClipboardPaste className="mr-2 inline h-4 w-4" />
                        Bulk Paste
                      </button>
                      <button
                        onClick={handleUpdateSaved}
                        className="w-full rounded-lg border border-indigo-200 bg-indigo-50/70 px-3 py-2 text-sm font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
                      >
                        <Save className="mr-2 inline h-4 w-4" />
                        {activeSavedSheet ? 'Update Saved Worksheet' : 'Save Worksheet'}
                      </button>
                    </div>
                  </div>
                ) : null
              )}
            </div>
          )}

          {/* EMPTY STATE - No Sections */}
          {activeTab !== 'manual' && worksheet.sections.length === 0 && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
              <Layers className="h-12 w-12 mx-auto mb-3 text-slate-400" />
              <p className="text-sm font-medium text-slate-700 mb-2">No sections yet</p>
              <p className="text-xs text-slate-600">Click <strong>+ Add Section</strong> above to start building your worksheet.</p>
            </div>
          )}

          {/* SAVED WORKSHEETS TAB VIEW */}
          {activeTab === 'manual' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-slate-900 text-base">Saved Worksheets</h3>
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-700">
                      {savedChapters.length}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleCreateNewWorksheet}
                      className="rounded-lg bg-indigo-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                      title="Create a new blank worksheet"
                    >
                      + New Sheet
                    </button>
                    <button
                      onClick={() => setIsSavedDrawerOpen(true)}
                      className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors"
                      title="Open full Saved Sheets window"
                    >
                      Full View
                    </button>
                  </div>
                </div>

                {/* SEARCH INPUT */}
                <div className="relative mb-3">
                  <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search saved sheets..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-7 py-1 text-xs text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                {/* BACKUP BUTTONS */}
                <div className="grid grid-cols-2 gap-2 mb-3">
                  <button
                    onClick={exportBackupJson}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors shadow-2xs"
                    title="Export all saved worksheets as JSON backup"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>Export Backup (.json)</span>
                  </button>
                  <button
                    onClick={() => backupFileInputRef.current?.click()}
                    className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
                    title="Import worksheets from JSON backup"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    <span>Import Backup (.json)</span>
                  </button>
                </div>

                {/* SAVED CARDS */}
                {filteredSavedWorksheets.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500">
                    {searchQuery ? `No sheets matching "${searchQuery}"` : 'No saved worksheets yet.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredSavedWorksheets.map((chap) => {
                      const isCurrentlyActive = chap.id === editingSavedId;
                      const totalItems = countWorksheetItems(chap);
                      const isConfirmingDelete = deleteConfirmId === chap.id;

                      return (
                        <div
                          key={chap.id}
                          className={`rounded-lg border p-3 text-sm transition-all ${
                            isCurrentlyActive
                              ? 'border-indigo-400 bg-indigo-50/30 ring-1 ring-indigo-200'
                              : 'border-slate-200 bg-slate-50/50 hover:border-slate-300'
                          }`}
                        >
                          {/* CARD HEADER */}
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="inline-flex rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                              {chap.header?.subject || 'General'}
                            </span>
                            {isCurrentlyActive && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                Active in Editor
                              </span>
                            )}
                          </div>

                          <p className="font-bold text-slate-900 leading-snug mb-1">
                            {chap.header?.chapter || 'Untitled Worksheet'}
                          </p>

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mb-2.5">
                            <span>{chap.sections?.length || 0} sections ({totalItems} items)</span>
                            <span>•</span>
                            <span>{formatLastModified(chap.updatedAt)}</span>
                          </div>

                          {/* ACTION BUTTONS */}
                          <div className="border-t border-slate-200/60 pt-2">
                            {isConfirmingDelete ? (
                              <div className="flex items-center justify-between gap-2 bg-red-50 p-1.5 rounded border border-red-200">
                                <span className="text-[11px] font-semibold text-red-700">Delete this worksheet?</span>
                                <div className="flex gap-1">
                                  <button
                                    onClick={() => deleteSavedWorksheet(chap.id)}
                                    className="rounded bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-red-700"
                                  >
                                    Yes
                                  </button>
                                  <button
                                    onClick={() => setDeleteConfirmId(null)}
                                    className="rounded border border-slate-300 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                                  >
                                    Cancel
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="flex items-center justify-between gap-1">
                                <button
                                  onClick={() => loadAndEditWorksheet(chap)}
                                  className="flex-1 flex items-center justify-center gap-1 rounded bg-indigo-600 px-2 py-1 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
                                  title="Load and edit this worksheet"
                                >
                                  <FolderOpen className="h-3 w-3" />
                                  <span>Load & Edit</span>
                                </button>
                                <button
                                  onClick={() => duplicateSavedWorksheet(chap)}
                                  className="flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
                                  title="Create an editable duplicate copy"
                                >
                                  <Copy className="h-3 w-3 text-slate-500" />
                                  <span>Duplicate</span>
                                </button>
                                <button
                                  onClick={() => setDeleteConfirmId(chap.id)}
                                  className="flex items-center gap-1 rounded border border-red-200 bg-white px-2 py-1 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                                  title="Delete worksheet"
                                >
                                  <Trash2 className="h-3 w-3" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* SINGLE WORKSHEET IMPORT / EXPORT */}
              <div className="flex gap-2">
                <button
                  onClick={exportAsJson}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Download className="mr-1.5 inline h-3.5 w-3.5" />
                  Active as JSON
                </button>
                <button
                  onClick={() => importFileRef.current?.click()}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                >
                  <Upload className="mr-1.5 inline h-3.5 w-3.5" />
                  Import JSON
                </button>
              </div>
              <input ref={importFileRef} type="file" accept=".json" onChange={handleImportFile} className="hidden" />
            </div>
          )}
        </div>
        ) : (
          // READ-ONLY MODE FOR NON-ADMINS
          <div
            className={`w-full lg:w-2/5 overflow-y-auto border-r border-slate-200 bg-white p-6 lg:block ${
              mobileView !== 'studio' ? 'hidden' : ''
            }`}
          >
            <div className="flex items-center gap-3 mb-6 p-4 bg-blue-50 border border-blue-200 rounded-lg">
              <Eye className="h-5 w-5 text-blue-600 flex-shrink-0" />
              <div>
                <p className="font-semibold text-blue-900 text-sm">View-Only Mode</p>
                <p className="text-xs text-blue-700 mt-1">You can view and print worksheets. Contact an admin to edit.</p>
              </div>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 uppercase mb-2">Saved Worksheets</label>
                {savedChapters.length === 0 ? (
                  <p className="text-sm text-slate-500 italic">No worksheets available</p>
                ) : (
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {savedChapters.map((sheet) => (
                      <button
                        key={sheet.id}
                        onClick={() => loadAndEditWorksheet(sheet)}
                        className="w-full p-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 hover:border-slate-300 text-left transition-colors"
                      >
                        <p className="font-semibold text-sm text-slate-900 truncate">
                          {sheet.header?.chapter || 'Untitled'}
                        </p>
                        <p className="text-xs text-slate-500 mt-1">
                          {sheet.header?.subject} • {countWorksheetItems(sheet)} items
                        </p>
                        <p className="text-[11px] text-slate-400 mt-1">
                          Updated: {formatLastModified(sheet.updatedAt)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* PREVIEW PANEL */}
        <div
          className={`w-full lg:w-3/5 overflow-y-auto bg-slate-100 p-6 lg:block ${
            mobileView !== 'preview' ? 'hidden' : ''
          }`}
        >
          <div className="mx-auto max-w-2xl">
            {/* Font Style Toggle */}
            <div className="mb-4 flex justify-end gap-2">
              <button
                onClick={() => setPaperFontStyle('serif')}
                className={`rounded px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                  paperFontStyle === 'serif'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                }`}
              >
                Serif Font
              </button>
              <button
                onClick={() => setPaperFontStyle('sans')}
                className={`rounded px-3 py-1.5 text-xs sm:text-sm font-medium transition-colors ${
                  paperFontStyle === 'sans'
                    ? 'bg-indigo-600 text-white'
                    : 'border border-slate-300 text-slate-700 bg-white hover:bg-slate-50'
                }`}
              >
                Sans Font
              </button>
            </div>

            {/* Exact Print & Preview Stylesheet */}
            <style dangerouslySetInnerHTML={{ __html: getWorksheetPrintCss(fontStack) }} />

            {/* Off-Screen 182mm Measurement Harness */}
            <div
              ref={measureContainerRef}
              style={{
                position: 'fixed',
                left: '-99999px',
                top: 0,
                width: '182mm',
                visibility: 'hidden',
                pointerEvents: 'none',
                fontFamily: fontStack,
                boxSizing: 'border-box'
              }}
              className="worksheet-measure-container worksheet-measure-harness"
              aria-hidden="true"
            >
              {resolvedShowHeader && (
                <div data-measure-role="header" className="border-2 border-slate-900 p-4 mb-4">
                  <p className="sheet-header-title text-center text-xs sm:text-sm uppercase tracking-widest font-semibold text-slate-600">
                    {worksheet.header?.title}
                  </p>
                  <h2 className="sheet-header-chapter text-center text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                    {worksheet.header?.chapter}
                  </h2>
                  <div className="my-2 border-b border-slate-400"></div>
                  <div className="grid grid-cols-3 gap-4 text-xs">
                    <div className="flex items-baseline gap-2">
                      <span className="font-bold">Name:</span>
                      <span className="border-dotted flex-1 border-b border-slate-500">
                        {worksheet.header?.studentName ? ` ${worksheet.header.studentName}` : ''}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-bold">Class:</span>
                      <span className="border-dotted flex-1 border-b border-slate-500">
                        {worksheet.header?.grade ? ` ${worksheet.header.grade}` : ''}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-bold">Subject:</span>
                      <span className="border-dotted flex-1 border-b border-slate-500 font-bold">
                        {worksheet.header?.subject ? ` ${worksheet.header.subject}` : ''}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {(worksheet.sections || []).map((section, secIdx) => (
                <section 
                  key={section.id || secIdx} 
                  className="mb-5"
                  style={{ marginBottom: `${16 + (Number(section.bottomSpace) || 0)}px` }}
                >
                  {/* Normal Section Header */}
                  <div data-measure-section-header={secIdx} className="border-b border-slate-400">
                    <h4 className="text-base font-bold">
                      {section.title}
                    </h4>
                  </div>

                  {/* Continuation Section Header */}
                  <div data-measure-section-cont-header={secIdx} className="border-b border-slate-400">
                    <h4 className="text-base font-bold">
                      {section.title}
                      <span className="text-xs italic font-normal text-slate-500"> (continued)</span>
                    </h4>
                  </div>

                  {/* Reference Note (if present) */}
                  {section.referenceNote?.trim() && (
                    <div className="border border-slate-200 bg-slate-50 rounded px-3 py-2 my-2 text-sm leading-relaxed">
                      {parseFormattedText(section.referenceNote).map((segment, sIdx) =>
                        segment.bold || segment.underline ? (
                          <span
                            key={sIdx}
                            className={`${segment.bold ? 'font-bold' : ''} ${segment.underline ? 'underline' : ''}`}
                          >
                            {segment.text}
                          </span>
                        ) : (
                          <span key={sIdx}>{segment.text}</span>
                        )
                      )}
                    </div>
                  )}

                  {/* 1. Fill in the Blanks */}
                  {section.type === 'fill_blanks' && (
                    <ol className="fill-blanks-list text-[16px]">
                      {(section.items || []).map((item, idx) => {
                        const hasBlanks = /_+/.test(item.prompt || '');
                        return (
                          <li
                            key={item.id || idx}
                            data-measure-item={`${secIdx}-${idx}`}
                            className="fill-blanks-item flex items-baseline gap-3 mb-4 leading-[2.6]"
                          >
                            <span className="font-bold shrink-0">{idx + 1}.</span>
                            {hasBlanks ? (
                              <span className="leading-[2.6]">
                                {(item.prompt || '').split(/(_+)/g).map((part, pIdx) =>
                                  /^_+$/.test(part) ? (
                                    <span
                                      key={pIdx}
                                      aria-label="blank writing space"
                                      style={{
                                        width: `${Math.max(90, part.length * 14)}px`,
                                        maxWidth: '100%'
                                      }}
                                      className="inline-block border-b-2 border-slate-900 mx-1 align-baseline"
                                    />
                                  ) : (
                                    <span key={pIdx}>
                                      {parseFormattedText(part).map((seg, segIdx) => (
                                        <span
                                          key={segIdx}
                                          style={{
                                            fontWeight: seg.bold ? 700 : 'inherit',
                                            textDecoration: seg.underline ? 'underline' : 'none'
                                          }}
                                        >
                                          {seg.text}
                                        </span>
                                      ))}
                                    </span>
                                  )
                                )}
                              </span>
                            ) : (
                              <span className="leading-[2.6]">
                                {parseFormattedText(item.prompt).map((seg, segIdx) => (
                                  <span
                                    key={segIdx}
                                    style={{
                                      fontWeight: seg.bold ? 700 : 'inherit',
                                      textDecoration: seg.underline ? 'underline' : 'none'
                                    }}
                                  >
                                    {seg.text}
                                  </span>
                                ))}
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {/* 2. True / False */}
                  {section.type === 'true_false' && (
                    <ol className="space-y-4 text-[16px]">
                      {(section.items || []).map((item, idx) => (
                        <li
                          key={item.id || idx}
                          data-measure-item={`${secIdx}-${idx}`}
                          className="flex items-baseline justify-between gap-3"
                        >
                          <div className="flex items-baseline gap-3">
                            <span className="font-bold">{idx + 1}.</span>
                            <span>{item.prompt}</span>
                          </div>
                          <span
                            aria-label="Write True or False"
                            className="inline-block border-b-2 border-slate-900 w-24 shrink-0"
                          />
                        </li>
                      ))}
                    </ol>
                  )}

                  {/* 3. Match Column A & B */}
                  {section.type === 'matching' && (
                    <div
                      data-measure-atomic={secIdx}
                      className="text-[15.5px]"
                      style={{ display: 'grid', gridTemplateColumns: '1fr 52px 1fr', gap: '52px', marginTop: '8px' }}
                    >
                      <div style={{ border: '1.5px solid #1e293b', borderRadius: '4px', overflow: 'hidden' }}>
                        <div className="matching-col-header" style={{ borderBottom: '1.5px solid #1e293b', background: '#f1f5f9', fontWeight: 700, textAlign: 'center', padding: '7px 10px' }}>
                          Column A
                        </div>
                        <div>
                          {(section.items || []).map((item, itemIdx) => (
                            <div
                              key={item.id || itemIdx}
                              style={{
                                background: '#ffffff',
                                textAlign: 'center',
                                padding: '7px 10px',
                                borderTop: itemIdx === 0 ? '1.5px solid #1e293b' : 'none',
                                borderBottom: itemIdx < section.items.length - 1 ? '1px solid #64748b' : 'none'
                              }}
                            >
                              {item.left}
                            </div>
                          ))}
                        </div>
                      </div>
                      <div></div>
                      <div style={{ border: '1.5px solid #1e293b', borderRadius: '4px', overflow: 'hidden' }}>
                        <div className="matching-col-header" style={{ borderBottom: '1.5px solid #1e293b', background: '#f1f5f9', fontWeight: 700, textAlign: 'center', padding: '7px 10px' }}>
                          Column B
                        </div>
                        <div>
                          {(section.items || []).map((item, itemIdx) => (
                            <div
                              key={item.id || itemIdx}
                              style={{
                                background: '#ffffff',
                                textAlign: 'center',
                                padding: '7px 10px',
                                borderTop: itemIdx === 0 ? '1.5px solid #1e293b' : 'none',
                                borderBottom: itemIdx < section.items.length - 1 ? '1px solid #64748b' : 'none'
                              }}
                            >
                              {item.right}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 4. Word Meanings / Sentences */}
                  {section.type === 'word_meaning' && (
                    <div data-measure-atomic={secIdx} className="text-[15.5px]">
                      <div className="grid grid-cols-3 gap-2 mb-2 bg-slate-100 p-2 font-bold rounded">
                        <div>Word</div>
                        <div>Meaning</div>
                        <div>Make Sentence</div>
                      </div>
                      <div className="space-y-1">
                        {(section.items || []).map((item, idx) => (
                          <div key={item.id || idx} className="grid grid-cols-3 gap-2 border border-slate-300 p-2 rounded">
                            <div className="font-semibold">{idx + 1}. {item.word}</div>
                            <div className="text-slate-600">{item.meaning}</div>
                            <div className="border-b border-dotted border-slate-400"></div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 4A. Word Meaning Only */}
                  {section.type === 'word_meaning_only' && (
                    <div data-measure-atomic={secIdx} className="text-[15.5px]" style={{ display: 'grid', gridTemplateColumns: '38% 62%', gap: 0, marginTop: '8px' }}>
                      {!section.isContinuation && (
                        <>
                          <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px', borderRight: '1px solid #cbd5e1' }}>{section.col1Header || 'Word'}</div>
                          <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px' }}>{section.col2Header || 'Meaning'}</div>
                        </>
                      )}
                      {(section.items || []).map((item, idx) => (
                        <React.Fragment key={item.id || idx}>
                          <div
                            style={{
                              border: '1px solid #cbd5e1',
                              borderTop: 'none',
                              minHeight: '9.5mm',
                              padding: '6px 10px',
                              borderRight: '1px solid #cbd5e1',
                              fontWeight: 600,
                              display: 'flex',
                              alignItems: 'center'
                            }}
                          >
                            {idx + 1}. {item.word}
                          </div>
                          <div
                            style={{
                              border: '1px solid #cbd5e1',
                              borderTop: 'none',
                              minHeight: '9.5mm',
                              padding: '6px 10px',
                              display: 'flex',
                              alignItems: 'center'
                            }}
                          />
                        </React.Fragment>
                      ))}
                    </div>
                  )}

                  {/* 4B. Make Sentence */}
                  {section.type === 'make_sentence' && (
                    <div data-measure-atomic={secIdx} className="text-[15.5px]" style={{ display: 'grid', gridTemplateColumns: '28% 72%', gap: 0, marginTop: '8px' }}>
                      {!section.isContinuation && (
                        <>
                          <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px', borderRight: '1px solid #cbd5e1' }}>{section.col1Header || 'Word'}</div>
                          <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px' }}>{section.col2Header || 'Make Sentence'}</div>
                        </>
                      )}
                      {(section.items || []).map((item, idx) => (
                        <React.Fragment key={item.id || idx}>
                          <div
                            style={{
                              border: '1px solid #cbd5e1',
                              borderTop: 'none',
                              minHeight: '10.5mm',
                              padding: '6px 10px',
                              borderRight: '1px solid #cbd5e1',
                              fontWeight: 600,
                              display: 'flex',
                              alignItems: 'center'
                            }}
                          >
                            {idx + 1}. {item.word}
                          </div>
                          <div
                            style={{
                              border: '1px solid #cbd5e1',
                              borderTop: 'none',
                              minHeight: '10.5mm',
                              padding: '6px 10px',
                              display: 'flex',
                              alignItems: 'center'
                            }}
                          />
                        </React.Fragment>
                      ))}
                    </div>
                  )}

                  {/* 5. Short / Broad Q&A */}
                  {section.type === 'short_qa' && (
                    <ol className="space-y-3 text-[16px]">
                      {(section.items || []).map((item, idx) => {
                        const ansLabel = section.answerLabel !== undefined ? section.answerLabel : 'Ans:';
                        return (
                          <li key={item.id || idx} data-measure-item={`${secIdx}-${idx}`}>
                            <div className="flex items-baseline gap-3 mb-2" style={{ whiteSpace: 'pre-line' }}>
                              <span className="font-bold">{idx + 1}.</span>
                              <span>{item.prompt}</span>
                            </div>
                            {Array.from({ length: item.lines || 3 }).map((_, lIdx) => (
                              <div key={lIdx} className={lIdx === 0 && ansLabel ? "flex items-end gap-2 mb-1" : "h-[11mm] border-b border-slate-400 mb-1"}>
                                {lIdx === 0 && ansLabel && (
                                  <>
                                    <span className="font-bold text-[15px] text-slate-900 pb-[2px]" style={{ lineHeight: 1.2 }}>{ansLabel}</span>
                                    <div className="flex-1 border-b border-slate-400 h-[11mm]"></div>
                                  </>
                                )}
                                {!(lIdx === 0 && ansLabel) && <></>}
                              </div>
                            ))}
                          </li>
                        );
                      })}
                    </ol>
                  )}

                  {/* 6. Multiple Choice (MCQ) */}
                  {section.type === 'mcq' && (
                    <ol className="space-y-3 text-[16px]">
                      {(section.items || []).map((item, idx) => (
                        <li key={item.id || idx} data-measure-item={`${secIdx}-${idx}`}>
                          <div className="flex items-baseline gap-3 mb-1.5">
                            <span className="font-bold">{idx + 1}.</span>
                            <span>{item.prompt}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 pl-6">
                            {(item.options || []).map((opt, oIdx) => (
                              <div key={oIdx} className="flex items-center gap-2">
                                <span className="inline-block h-3.5 w-3.5 rounded-full border border-slate-900 shrink-0"></span>
                                <span>({String.fromCharCode(97 + oIdx)}) {opt}</span>
                              </div>
                            ))}
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}

                  {/* 7. Math / Work Box */}
                  {section.type === 'math_box' && (
                    <ol className="space-y-3 text-[16px]">
                      {(section.items || []).map((item, idx) => (
                        <li key={item.id || idx} data-measure-item={`${secIdx}-${idx}`}>
                          <div className="flex items-baseline gap-3 mb-2">
                            <span className="font-bold">{idx + 1}.</span>
                            <span>{item.prompt}</span>
                          </div>
                          <div
                            style={{ height: `${item.boxHeight || 26}mm` }}
                            className="relative ml-7 border border-slate-400 rounded p-2"
                          >
                            <span className="absolute right-2 top-1 text-[10px] uppercase text-slate-400">
                              Work / Answer
                            </span>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}

                  {/* 8. Passage / Cloze */}
                  {section.type === 'passage_cloze' && (
                    <div className="text-[15.5px]">
                      {(section.items || []).map((item, idx) => {
                        const hasBrackets = /\(\s*[^/]+\s*\/\s*[^)]+\s*\)/g.test(item.passage || '');
                        const hasBlanks = /_+/.test(item.passage || '');
                        return (
                          <div
                            key={item.id || idx}
                            data-measure-item={`${secIdx}-${idx}`}
                            className="mb-4"
                          >
                            {item.referencePassage?.trim() && (
                              <div className="border border-slate-300 bg-slate-50/60 rounded px-3.5 py-2.5 mb-3 text-[13.5px] leading-relaxed">
                                {parseFormattedText(item.referencePassage).map((segment, sIdx) =>
                                  segment.bold || segment.underline ? (
                                    <span
                                      key={sIdx}
                                      className={`${segment.bold ? 'font-bold' : ''} ${segment.underline ? 'underline' : ''}`}
                                    >
                                      {segment.text}
                                    </span>
                                  ) : (
                                    <span key={sIdx}>{segment.text}</span>
                                  )
                                )}
                              </div>
                            )}
                            <div className="text-justify leading-[2.65] text-slate-800">
                              {hasBrackets ? (
                                <span>
                                  {(item.passage || '').split(/(\(\s*[^/]+\s*\/\s*[^)]+\s*\))/g).map((part, pIdx) => {
                                    if (/^\(\s*[^/]+\s*\/\s*[^)]+\s*\)$/.test(part)) {
                                      const options = part
                                        .slice(1, -1)
                                        .split('/')
                                        .map((s) => s.trim());
                                      return (
                                        <span key={pIdx} className="font-semibold">
                                          {`( ${options.join(' / ')} )`}
                                        </span>
                                      );
                                    }
                                    return <span key={pIdx}>{part}</span>;
                                  })}
                                </span>
                              ) : hasBlanks ? (
                                <span>
                                  {(item.passage || '').split(/(_+)/g).map((part, pIdx) =>
                                    /^_+$/.test(part) ? (
                                      <span
                                        key={pIdx}
                                        aria-label="blank writing space"
                                        style={{
                                          width: `${Math.max(60, part.length * 12)}px`,
                                          maxWidth: '100%'
                                        }}
                                        className="inline-block border-b-2 border-slate-900 mx-1 align-baseline"
                                      />
                                    ) : (
                                      <span key={pIdx}>{part}</span>
                                    )
                                  )}
                                </span>
                              ) : (
                                <span>{item.passage}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 9. Tick Correct Sentence */}
                  {section.type === 'tick_sentence' && (
                    <ol className="text-[16px]" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                      {(section.items || []).map((item, idx) => (
                        <li
                          key={item.id || idx}
                          data-measure-item={`${secIdx}-${idx}`}
                          className="mb-6"
                          style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}
                        >
                          <span
                            className="font-bold"
                            style={{
                              minWidth: '20px',
                              lineHeight: '1.35',
                              fontWeight: 700,
                              color: '#020617'
                            }}
                          >
                            {idx + 1}.
                          </span>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div
                                style={{
                                  width: '15px',
                                  height: '15px',
                                  border: '1.5px solid #0f172a',
                                  borderRadius: '2px',
                                  flexShrink: 0
                                }}
                              />
                              <span
                                className="font-bold"
                                style={{
                                  fontWeight: 700,
                                  color: '#020617',
                                  flexShrink: 0
                                }}
                              >
                                A
                              </span>
                              <span
                                className="text-slate-800"
                                style={{
                                  color: '#1e293b',
                                  lineHeight: '1.35'
                                }}
                              >
                                {item.sentenceA}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div
                                style={{
                                  width: '15px',
                                  height: '15px',
                                  border: '1.5px solid #0f172a',
                                  borderRadius: '2px',
                                  flexShrink: 0
                                }}
                              />
                              <span
                                className="font-bold"
                                style={{
                                  fontWeight: 700,
                                  color: '#020617',
                                  flexShrink: 0
                                }}
                              >
                                B
                              </span>
                              <span
                                className="text-slate-800"
                                style={{
                                  color: '#1e293b',
                                  lineHeight: '1.35'
                                }}
                              >
                                {item.sentenceB}
                              </span>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ol>
                  )}

                  {/* 10. Inline Choice */}
                  {section.type === 'inline_choice' && (
                    <ol className="text-[16px]" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                      {(section.items || []).map((item, idx) => {
                        const sentenceParts = parseInlineChoiceSentence(item.sentence || '');
                        return (
                          <div
                            key={item.id || idx}
                            data-measure-item={`${secIdx}-${idx}`}
                            style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}
                          >
                            <span
                              style={{ fontWeight: 700, minWidth: '18px', paddingTop: '6px' }}
                            >
                              {idx + 1}.
                            </span>
                            <div style={{ flex: 1, lineHeight: '2.4', fontSize: '13.5px', color: '#0f172a' }}>
                              {sentenceParts.map((part, pIdx) => {
                                if (part.type === 'text') {
                                  return (
                                    <span key={pIdx}>
                                      {part.content}
                                    </span>
                                  );
                                } else if (part.type === 'options') {
                                  const options = part.content || [];
                                  return (
                                    <span
                                      key={pIdx}
                                      style={{
                                        display: 'inline-flex',
                                        flexDirection: 'column',
                                        width: 'max-content',
                                        verticalAlign: 'middle',
                                        border: '1px solid #334155',
                                        margin: '2px 6px',
                                        lineHeight: 1.25,
                                        fontSize: '12px',
                                        backgroundColor: '#fff',
                                      }}
                                    >
                                      {options.map((opt, rIdx) => (
                                        <span
                                          key={rIdx}
                                          style={{
                                            display: 'flex',
                                            alignItems: 'center',
                                            borderBottom: rIdx < options.length - 1 ? '1px solid #334155' : 'none',
                                          }}
                                        >
                                          <span
                                            style={{
                                              width: '22px',
                                              minWidth: '22px',
                                              height: '20px',
                                              borderRight: '1px solid #334155',
                                              display: 'inline-block',
                                            }}
                                          />
                                          <span style={{ padding: '2px 10px', whiteSpace: 'nowrap' }}>
                                            {opt}
                                          </span>
                                        </span>
                                      ))}
                                    </span>
                                  );
                                }
                                return null;
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </ol>
                  )}

                  {/* 7.5. Vertical Math (Column) – MEASUREMENT HARNESS */}
                  {section.type === 'math_vertical' && (
                    <div 
                      className="vertical-math-grid"
                      style={{ 
                        display: 'grid',
                        gridTemplateColumns: `repeat(${section.columnsPerRow || 3}, minmax(0, 1fr))`,
                        gap: '14px 20px',
                        marginTop: '8px'
                      }}
                    >
                      {(section.items || []).map((item, idx) => {
                        const numbers = (item.numbers || []).filter(n => n && n.trim());
                        const cleanNumbers = numbers.map(num => String(num).replace(/[+\-−×*÷/]/g, '').trim());
                        return (
                          <div 
                            key={item.id || idx} 
                            className="vertical-math-item"
                            data-measure-item={`${secIdx}-${idx}`}
                            style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}
                          >
                            <span style={{ fontSize: '14px', fontWeight: 'bold', marginTop: '3.5mm', minWidth: '16px' }}>
                              {idx + 1}.
                            </span>
                            <div style={{ flex: 1 }}>
                              <div 
                                style={{
                                  fontVariantNumeric: 'tabular-nums',
                                  letterSpacing: '0.45em',
                                  fontSize: '21px',
                                  fontWeight: 700,
                                  fontFamily: "'Courier Prime', 'JetBrains Mono', 'Consolas', monospace",
                                  marginTop: '3.5mm',
                                  lineHeight: '1.8'
                                }}
                              >
                                {cleanNumbers.map((num, nIdx, arr) => (
                                  <div key={nIdx} style={{ textAlign: 'right', paddingBottom: nIdx === arr.length - 1 ? '4px' : '0' }}>
                                    {nIdx === arr.length - 1 && item.operator && (
                                      <span style={{ display: 'inline-block', paddingRight: '12px', marginRight: '4px', textAlign: 'left', fontSize: '20px', fontWeight: 700 }}>
                                        {item.operator}
                                      </span>
                                    )}
                                    <span>{num}</span>
                                  </div>
                                ))}
                              </div>
                              <div style={{ borderTop: '1.5px solid #0f172a' }}></div>
                              <div style={{ height: '9mm' }}></div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* 7.6. Missing Digit Math – MEASUREMENT HARNESS (TRUE CSS GRID) */}
                  {section.type === 'math_missing_digit' && (
                    <div 
                      className="missing-digit-math-grid"
                      style={{ 
                        display: 'grid',
                        gridTemplateColumns: `repeat(3, minmax(0, 1fr))`,
                        gap: '20px',
                        marginTop: '8px'
                      }}
                    >
                      {(section.items || []).map((item, idx) => {
                        const { maxCols, paddedRows, paddedResultRow, renderCell, operator } = renderMissingDigitMathGrid(item);

                        return (
                          <div 
                            key={item.id || idx} 
                            className="missing-digit-math-item"
                            data-measure-item={`${secIdx}-${idx}`}
                            style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}
                          >
                            <span style={{ fontSize: '14px', fontWeight: 'bold', marginTop: '4px', minWidth: '16px' }}>
                              {idx + 1}.
                            </span>
                            <div style={{ flex: 1 }}>
                              <div 
                                style={{
                                  display: 'grid',
                                  gridTemplateColumns: `20px repeat(${maxCols}, 20px)`,
                                  columnGap: '2px',
                                  rowGap: '4px',
                                  alignItems: 'center',
                                  justifyItems: 'center',
                                  fontVariantNumeric: 'tabular-nums',
                                  fontSize: '16px',
                                  fontWeight: 700,
                                  fontFamily: "'Courier Prime', 'JetBrains Mono', 'Consolas', monospace",
                                  marginTop: '4px',
                                  lineHeight: '1.9'
                                }}
                              >
                                {/* Operand rows */}
                                {paddedRows.map((row, rIdx) => (
                                  <React.Fragment key={`row-${rIdx}`}>
                                    {/* Column 1: operator (only on last row) */}
                                    {rIdx === paddedRows.length - 1 && operator && (
                                      <span style={{ 
                                        fontSize: '15px', 
                                        fontWeight: 700,
                                        textAlign: 'center',
                                        lineHeight: 1
                                      }}>
                                        {operator}
                                      </span>
                                    )}
                                    {rIdx !== paddedRows.length - 1 && (
                                      <span />
                                    )}
                                    {/* Columns 2..maxCols+1: digits/boxes */}
                                    {row.split('').map((char, cellIdx) => renderCell(char, cellIdx))}
                                  </React.Fragment>
                                ))}
                                {/* Horizontal line spanning all columns */}
                                <div 
                                  style={{
                                    gridColumn: '1 / -1',
                                    width: '100%',
                                    height: 0,
                                    borderTop: '1.5px solid #1e293b',
                                    margin: '2px 0'
                                  }}
                                />
                                {/* Result row */}
                                <span /> {/* Empty operator column */}
                                {paddedResultRow.split('').map((char, cellIdx) => renderCell(char, cellIdx))}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Section gap marker */}
                  <div data-measure-section-gap={secIdx} style={{ height: '18px', margin: 0, padding: 0 }} />
                </section>
              ))}
            </div>

            {/* Print Area */}
            <div ref={printAreaRef} style={{ fontFamily: fontStack }} className="space-y-6">
              {paginatedPages.map((page) => (
                <div key={page.pageNumber} className="a4-sheet break-inside-avoid rounded-lg bg-white p-6 shadow-lg relative">
                  <div style={{ overflow: 'hidden' }}>
                    {page.pageNumber === 1 && resolvedShowHeader && (
                      <div className="border-2 border-slate-900 p-4 mb-4">
                        <p className="sheet-header-title text-center text-xs sm:text-sm uppercase tracking-widest font-semibold text-slate-600">
                          {worksheet.header.title}
                        </p>
                        <h2 className="sheet-header-chapter text-center text-xl sm:text-2xl font-bold text-slate-900 mt-1">
                          {worksheet.header.chapter}
                        </h2>
                        <div className="my-2 border-b border-slate-400"></div>
                        <div className="grid grid-cols-3 gap-4 text-xs">
                          <div className="flex items-baseline gap-2">
                            <span className="font-bold">Name:</span>
                            <span className="border-dotted flex-1 border-b border-slate-500">
                              {worksheet.header.studentName ? ` ${worksheet.header.studentName}` : ''}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2">
                            <span className="font-bold">Class:</span>
                            <span className="border-dotted flex-1 border-b border-slate-500">
                              {worksheet.header.grade ? ` ${worksheet.header.grade}` : ''}
                            </span>
                          </div>
                          <div className="flex items-baseline gap-2">
                            <span className="font-bold">Subject:</span>
                            <span className="border-dotted flex-1 border-b border-slate-500 font-bold">
                              {worksheet.header.subject ? ` ${worksheet.header.subject}` : ''}
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {page.sections.map((section) => (
                      <section 
                        key={section.id} 
                        className="mb-5"
                        style={{ marginBottom: `${16 + (Number(section.bottomSpace) || 0)}px` }}
                      >
                        <div className="border-b border-slate-400">
                          <h4 className="text-base font-bold">
                            {section.title}
                            {section.isContinuation && (
                              <span className="text-xs italic font-normal text-slate-500"> (continued)</span>
                            )}
                          </h4>
                        </div>

                        {/* Reference Note (if present) */}
                        {section.referenceNote?.trim() && (
                          <div className="border border-slate-200 bg-slate-50 rounded px-3 py-2 my-2 text-sm leading-relaxed">
                            {parseFormattedText(section.referenceNote).map((segment, sIdx) =>
                              segment.bold || segment.underline ? (
                                <span
                                  key={sIdx}
                                  className={`${segment.bold ? 'font-bold' : ''} ${segment.underline ? 'underline' : ''}`}
                                >
                                  {segment.text}
                                </span>
                              ) : (
                                <span key={sIdx}>{segment.text}</span>
                              )
                            )}
                          </div>
                        )}

                        {/* 1. Fill in the Blanks */}
                        {section.type === 'fill_blanks' && (
                          <ol className="fill-blanks-list text-[16px]">
                            {section.items.map((item, idx) => {
                              const hasBlanks = /_+/.test(item.prompt || '');
                              return (
                                <li
                                  key={item.id}
                                  className="fill-blanks-item flex items-baseline gap-3 mb-4 leading-[2.6]"
                                >
                                  <span className="font-bold shrink-0">{section.startIndex + idx + 1}.</span>
                                  {hasBlanks ? (
                                    <span className="leading-[2.6]">
                                      {(item.prompt || '').split(/(_+)/g).map((part, pIdx) =>
                                        /^_+$/.test(part) ? (
                                          <span
                                            key={pIdx}
                                            aria-label="blank writing space"
                                            style={{
                                              width: `${Math.max(90, part.length * 14)}px`,
                                              maxWidth: '100%'
                                            }}
                                            className="inline-block border-b-2 border-slate-900 mx-1 align-baseline"
                                          />
                                        ) : (
                                          <span key={pIdx}>
                                            {parseFormattedText(part).map((seg, segIdx) => (
                                              <span
                                                key={segIdx}
                                                style={{
                                                  fontWeight: seg.bold ? 700 : 'inherit',
                                                  textDecoration: seg.underline ? 'underline' : 'none'
                                                }}
                                              >
                                                {seg.text}
                                              </span>
                                            ))}
                                          </span>
                                        )
                                      )}
                                    </span>
                                  ) : (
                                    <span className="leading-[2.6]">
                                      {parseFormattedText(item.prompt).map((seg, segIdx) => (
                                        <span
                                          key={segIdx}
                                          style={{
                                            fontWeight: seg.bold ? 700 : 'inherit',
                                            textDecoration: seg.underline ? 'underline' : 'none'
                                          }}
                                        >
                                          {seg.text}
                                        </span>
                                      ))}
                                    </span>
                                  )}
                                </li>
                              );
                            })}
                          </ol>
                        )}

                        {/* 2. True / False */}
                        {section.type === 'true_false' && (
                          <ol className="space-y-4 text-[16px]">
                            {section.items.map((item, idx) => (
                              <li key={item.id} className="flex items-baseline justify-between gap-3">
                                <div className="flex items-baseline gap-3">
                                  <span className="font-bold">{section.startIndex + idx + 1}.</span>
                                  <span>{item.prompt}</span>
                                </div>
                                <span
                                  aria-label="Write True or False"
                                  className="inline-block border-b-2 border-slate-900 w-24 shrink-0"
                                />
                              </li>
                            ))}
                          </ol>
                        )}

                        {/* 3. Match Column A & B */}
                        {section.type === 'matching' && (
                          <div className="text-[15.5px]" style={{ display: 'grid', gridTemplateColumns: '1fr 52px 1fr', gap: '52px', marginTop: '8px' }}>
                            {/* Left Box (Column A) */}
                            <div style={{ border: '1.5px solid #1e293b', borderRadius: '4px', overflow: 'hidden' }}>
                              {!section.isContinuation && (
                                <div className="matching-col-header" style={{ borderBottom: '1.5px solid #1e293b', background: '#f1f5f9', fontWeight: 700, textAlign: 'center', padding: '7px 10px' }}>Column A</div>
                              )}
                              <div>
                                {section.items.map((item, itemIdx) => (
                                  <div
                                    key={item.id}
                                    style={{
                                      background: '#ffffff',
                                      textAlign: 'center',
                                      padding: '7px 10px',
                                      borderTop: itemIdx === 0 ? '1.5px solid #1e293b' : 'none',
                                      borderBottom: itemIdx < section.items.length - 1 ? '1px solid #64748b' : 'none'
                                    }}
                                  >
                                    {item.left}
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Center Gap (Empty) */}
                            <div></div>

                            {/* Right Box (Column B) */}
                            <div style={{ border: '1.5px solid #1e293b', borderRadius: '4px', overflow: 'hidden' }}>
                              {!section.isContinuation && (
                                <div className="matching-col-header" style={{ borderBottom: '1.5px solid #1e293b', background: '#f1f5f9', fontWeight: 700, textAlign: 'center', padding: '7px 10px' }}>Column B</div>
                              )}
                              <div>
                                {section.items.map((item, itemIdx) => (
                                  <div
                                    key={item.id}
                                    style={{
                                      background: '#ffffff',
                                      textAlign: 'center',
                                      padding: '7px 10px',
                                      borderTop: itemIdx === 0 ? '1.5px solid #1e293b' : 'none',
                                      borderBottom: itemIdx < section.items.length - 1 ? '1px solid #64748b' : 'none'
                                    }}
                                  >
                                    {item.right}
                                  </div>
                                ))}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* 4. Word Meanings / Sentences */}
                        {section.type === 'word_meaning' && (
                          <div className="text-[15.5px]">
                            {!section.isContinuation && (
                              <div className="grid grid-cols-3 gap-2 mb-2 bg-slate-100 p-2 font-bold rounded">
                                <div>Word</div>
                                <div>Meaning</div>
                                <div>Make Sentence</div>
                              </div>
                            )}
                            <div className="space-y-1">
                              {section.items.map((item, idx) => (
                                <div key={item.id} className="grid grid-cols-3 gap-2 border border-slate-300 p-2 rounded">
                                  <div className="font-semibold">{section.startIndex + idx + 1}. {item.word}</div>
                                  <div className="text-slate-600">{item.meaning}</div>
                                  <div className="border-b border-dotted border-slate-400"></div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* 4A. Word Meaning Only */}
                        {section.type === 'word_meaning_only' && (
                          <div className="text-[15.5px]" style={{ display: 'grid', gridTemplateColumns: '38% 62%', gap: 0, marginTop: '8px' }}>
                            {!section.isContinuation && (
                              <>
                                <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px', borderRight: '1px solid #cbd5e1' }}>{section.col1Header || 'Word'}</div>
                                <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px' }}>{section.col2Header || 'Meaning'}</div>
                              </>
                            )}
                            {section.items.map((item, idx) => (
                              <React.Fragment key={item.id}>
                                <div
                                  data-measure-item={`${worksheet.sections.indexOf(section)}-${idx}`}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderTop: 'none',
                                    minHeight: '9.5mm',
                                    padding: '6px 10px',
                                    borderRight: '1px solid #cbd5e1',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center'
                                  }}
                                >
                                  {section.startIndex + idx + 1}. {item.word}
                                </div>
                                <div
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderTop: 'none',
                                    minHeight: '9.5mm',
                                    padding: '6px 10px',
                                    display: 'flex',
                                    alignItems: 'center'
                                  }}
                                />
                              </React.Fragment>
                            ))}
                          </div>
                        )}

                        {/* 4B. Make Sentence */}
                        {section.type === 'make_sentence' && (
                          <div className="text-[15.5px]" style={{ display: 'grid', gridTemplateColumns: '28% 72%', gap: 0, marginTop: '8px' }}>
                            {!section.isContinuation && (
                              <>
                                <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px', borderRight: '1px solid #cbd5e1' }}>{section.col1Header || 'Word'}</div>
                                <div style={{ background: '#f1f5f9', fontWeight: 700, border: '1px solid #cbd5e1', padding: '6px 10px' }}>{section.col2Header || 'Make Sentence'}</div>
                              </>
                            )}
                            {section.items.map((item, idx) => (
                              <React.Fragment key={item.id}>
                                <div
                                  data-measure-item={`${worksheet.sections.indexOf(section)}-${idx}`}
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderTop: 'none',
                                    minHeight: '10.5mm',
                                    padding: '6px 10px',
                                    borderRight: '1px solid #cbd5e1',
                                    fontWeight: 600,
                                    display: 'flex',
                                    alignItems: 'center'
                                  }}
                                >
                                  {section.startIndex + idx + 1}. {item.word}
                                </div>
                                <div
                                  style={{
                                    border: '1px solid #cbd5e1',
                                    borderTop: 'none',
                                    minHeight: '10.5mm',
                                    padding: '6px 10px',
                                    display: 'flex',
                                    alignItems: 'center'
                                  }}
                                />
                              </React.Fragment>
                            ))}
                          </div>
                        )}

                        {/* 5. Short / Broad Q&A */}
                        {section.type === 'short_qa' && (
                          <ol className="space-y-3 text-[16px]">
                            {section.items.map((item, idx) => {
                              const ansLabel = section.answerLabel !== undefined ? section.answerLabel : 'Ans:';
                              return (
                                <li key={item.id}>
                                  <div className="flex items-baseline gap-3 mb-2" style={{ whiteSpace: 'pre-line' }}>
                                    <span className="font-bold">{section.startIndex + idx + 1}.</span>
                                    <span>{item.prompt}</span>
                                  </div>
                                  {Array.from({ length: item.lines || 3 }).map((_, lIdx) => (
                                    <div key={lIdx} className={lIdx === 0 && ansLabel ? "flex items-end gap-2 mb-1" : "h-[11mm] border-b border-slate-400 mb-1"}>
                                      {lIdx === 0 && ansLabel && (
                                        <>
                                          <span className="font-bold text-[15px] text-slate-900 pb-[2px]" style={{ lineHeight: 1.2 }}>{ansLabel}</span>
                                          <div className="flex-1 border-b border-slate-400 h-[11mm]"></div>
                                        </>
                                      )}
                                      {!(lIdx === 0 && ansLabel) && <></>}
                                    </div>
                                  ))}
                                </li>
                              );
                            })}
                          </ol>
                        )}

                        {/* 6. Multiple Choice (MCQ) */}
                        {section.type === 'mcq' && (
                          <ol className="space-y-3 text-[16px]">
                            {section.items.map((item, idx) => (
                              <li key={item.id}>
                                <div className="flex items-baseline gap-3 mb-1.5">
                                  <span className="font-bold">{section.startIndex + idx + 1}.</span>
                                  <span>{item.prompt}</span>
                                </div>
                                <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 pl-6">
                                  {(item.options || []).map((opt, oIdx) => (
                                    <div key={oIdx} className="flex items-center gap-2">
                                      <span className="inline-block h-3.5 w-3.5 rounded-full border border-slate-900 shrink-0"></span>
                                      <span>({String.fromCharCode(97 + oIdx)}) {opt}</span>
                                    </div>
                                  ))}
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}

                        {/* 7. Math / Work Box */}
                        {section.type === 'math_box' && (
                          <ol className="space-y-3 text-[16px]">
                            {section.items.map((item, idx) => (
                              <li key={item.id}>
                                <div className="flex items-baseline gap-3 mb-2">
                                  <span className="font-bold">{section.startIndex + idx + 1}.</span>
                                  <span>{item.prompt}</span>
                                </div>
                                <div
                                  style={{ height: `${item.boxHeight || 26}mm` }}
                                  className="relative ml-7 border border-slate-400 rounded p-2"
                                >
                                  <span className="absolute right-2 top-1 text-[10px] uppercase text-slate-400">
                                    Work / Answer
                                  </span>
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}

                        {/* 7.5 Vertical Math (Column) */}
                        {section.type === 'math_vertical' && (
                          <div 
                            className="vertical-math-grid"
                            style={{ 
                              display: 'grid',
                              gridTemplateColumns: `repeat(${section.columnsPerRow || 3}, minmax(0, 1fr))`,
                              gap: '14px 20px',
                              marginTop: '8px'
                            }}
                            data-measure-item={`${worksheet.sections.indexOf(section)}-grid`}
                          >
                            {section.items.map((item, idx) => {
                              const numbers = (item.numbers || []).filter(n => n && n.trim());
                              const cleanNumbers = numbers.map(num => String(num).replace(/[+\-−×*÷/]/g, '').trim());
                              return (
                                <div 
                                  key={item.id} 
                                  className="vertical-math-item"
                                  data-measure-item={`${worksheet.sections.indexOf(section)}-${idx}`}
                                >
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                                    <span style={{ fontSize: '14px', fontWeight: 'bold', marginTop: '3.5mm', minWidth: '16px' }}>
                                      {section.startIndex + idx + 1}.
                                    </span>
                                    <div style={{ flex: 1 }}>
                                      <div 
                                        style={{
                                          fontVariantNumeric: 'tabular-nums',
                                          letterSpacing: '0.45em',
                                          fontSize: '21px',
                                          fontWeight: 700,
                                          fontFamily: "'Courier Prime', 'JetBrains Mono', 'Consolas', monospace",
                                          marginTop: '3.5mm',
                                          lineHeight: '1.8'
                                        }}
                                      >
                                        {cleanNumbers.map((num, nIdx, arr) => (
                                          <div key={nIdx} style={{ textAlign: 'right', paddingBottom: nIdx === arr.length - 1 ? '4px' : '0' }}>
                                            {nIdx === arr.length - 1 && item.operator && (
                                              <span style={{ display: 'inline-block', paddingRight: '12px', marginRight: '4px', textAlign: 'left', fontSize: '20px', fontWeight: 700 }}>
                                                {item.operator}
                                              </span>
                                            )}
                                            <span>{num}</span>
                                          </div>
                                        ))}
                                      </div>
                                      <div style={{ borderTop: '1.5px solid #0f172a' }}></div>
                                      <div style={{ height: '9mm' }}></div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 7.6 Missing Digit Math (TRUE CSS GRID) */}
                        {section.type === 'math_missing_digit' && (
                          <div 
                            className="missing-digit-math-grid"
                            style={{ 
                              display: 'grid',
                              gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                              gap: '20px',
                              marginTop: '8px'
                            }}
                            data-measure-item={`${worksheet.sections.indexOf(section)}-grid`}
                          >
                            {section.items.map((item, idx) => {
                              const { maxCols, paddedRows, paddedResultRow, renderCell, operator } = renderMissingDigitMathGrid(item);

                              return (
                                <div 
                                  key={item.id} 
                                  className="missing-digit-math-item"
                                  data-measure-item={`${worksheet.sections.indexOf(section)}-${idx}`}
                                >
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
                                    <span style={{ fontSize: '14px', fontWeight: 'bold', marginTop: '4px', minWidth: '16px' }}>
                                      {section.startIndex + idx + 1}.
                                    </span>
                                    <div style={{ flex: 1 }}>
                                      <div 
                                        style={{
                                          display: 'grid',
                                          gridTemplateColumns: `20px repeat(${maxCols}, 20px)`,
                                          columnGap: '2px',
                                          rowGap: '4px',
                                          alignItems: 'center',
                                          justifyItems: 'center',
                                          fontVariantNumeric: 'tabular-nums',
                                          fontSize: '16px',
                                          fontWeight: 700,
                                          fontFamily: "'Courier Prime', 'JetBrains Mono', 'Consolas', monospace",
                                          marginTop: '4px',
                                          lineHeight: '1.9'
                                        }}
                                      >
                                        {/* Operand rows */}
                                        {paddedRows.map((row, rIdx) => (
                                          <React.Fragment key={`row-${rIdx}`}>
                                            {/* Column 1: operator (only on last row) */}
                                            {rIdx === paddedRows.length - 1 && operator && (
                                              <span style={{ 
                                                fontSize: '15px', 
                                                fontWeight: 700,
                                                textAlign: 'center',
                                                lineHeight: 1
                                              }}>
                                                {operator}
                                              </span>
                                            )}
                                            {rIdx !== paddedRows.length - 1 && (
                                              <span />
                                            )}
                                            {/* Columns 2..maxCols+1: digits/boxes */}
                                            {row.split('').map((char, cellIdx) => renderCell(char, cellIdx))}
                                          </React.Fragment>
                                        ))}
                                        {/* Horizontal line spanning all columns */}
                                        <div 
                                          style={{
                                            gridColumn: '1 / -1',
                                            width: '100%',
                                            height: 0,
                                            borderTop: '1.5px solid #1e293b',
                                            margin: '2px 0'
                                          }}
                                        />
                                        {/* Result row */}
                                        <span /> {/* Empty operator column */}
                                        {paddedResultRow.split('').map((char, cellIdx) => renderCell(char, cellIdx))}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 8. Passage / Cloze */}
                        {section.type === 'passage_cloze' && (
                          <div className="text-[15.5px]">
                            {section.items.map((item) => {
                              const hasBrackets = /\(\s*[^/]+\s*\/\s*[^)]+\s*\)/g.test(item.passage || '');
                              const hasBlanks = /_+/.test(item.passage || '');
                              return (
                                <div key={item.id} className="mb-4">
                                  {item.referencePassage?.trim() && (
                                    <div className="border border-slate-300 bg-slate-50/60 rounded px-3.5 py-2.5 mb-3 text-[13.5px] leading-relaxed">
                                      {parseFormattedText(item.referencePassage).map((segment, sIdx) =>
                                        segment.bold || segment.underline ? (
                                          <span
                                            key={sIdx}
                                            className={`${segment.bold ? 'font-bold' : ''} ${segment.underline ? 'underline' : ''}`}
                                          >
                                            {segment.text}
                                          </span>
                                        ) : (
                                          <span key={sIdx}>{segment.text}</span>
                                        )
                                      )}
                                    </div>
                                  )}
                                  <div className="text-justify leading-[2.65] text-slate-800">
                                    {hasBrackets ? (
                                      // Render with bracket choices
                                      <span>
                                        {(item.passage || '').split(/(\(\s*[^/]+\s*\/\s*[^)]+\s*\))/g).map((part, pIdx) => {
                                          if (/^\(\s*[^/]+\s*\/\s*[^)]+\s*\)$/.test(part)) {
                                            const options = part
                                              .slice(1, -1)
                                              .split('/')
                                              .map((s) => s.trim());
                                            return (
                                              <span key={pIdx} className="font-semibold">
                                                {`( ${options.join(' / ')} )`}
                                              </span>
                                            );
                                          }
                                          return <span key={pIdx}>{part}</span>;
                                        })}
                                      </span>
                                    ) : hasBlanks ? (
                                      // Render with underline blanks
                                      <span>
                                        {(item.passage || '').split(/(_+)/g).map((part, pIdx) =>
                                          /^_+$/.test(part) ? (
                                            <span
                                              key={pIdx}
                                              aria-label="blank writing space"
                                              style={{
                                                width: `${Math.max(60, part.length * 12)}px`,
                                                maxWidth: '100%'
                                              }}
                                              className="inline-block border-b-2 border-slate-900 mx-1 align-baseline"
                                            />
                                          ) : (
                                            <span key={pIdx}>{part}</span>
                                          )
                                        )}
                                      </span>
                                    ) : (
                                      <span>{item.passage}</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {/* 9. Tick Correct Sentence */}
                        {section.type === 'tick_sentence' && (
                          <ol className="text-[16px]" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                            {section.items.map((item, idx) => (
                              <li 
                                key={item.id} 
                                className="mb-6"
                                style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}
                              >
                                {/* Item Number (far left) */}
                                <span 
                                  className="font-bold"
                                  style={{ 
                                    minWidth: '20px',
                                    lineHeight: '1.35', 
                                    fontWeight: 700,
                                    color: '#020617'
                                  }}
                                >
                                  {section.startIndex + idx + 1}.
                                </span>
                                
                                {/* Right Stack: 2 independent horizontal rows */}
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1 }}>
                                  {/* Row A */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {/* Checkbox A */}
                                    <div 
                                      style={{
                                        width: '15px',
                                        height: '15px',
                                        border: '1.5px solid #0f172a',
                                        borderRadius: '2px',
                                        flexShrink: 0
                                      }}
                                    />
                                    {/* Label A */}
                                    <span 
                                      className="font-bold"
                                      style={{ 
                                        fontWeight: 700,
                                        color: '#020617',
                                        flexShrink: 0
                                      }}
                                    >
                                      A
                                    </span>
                                    {/* Sentence A */}
                                    <span 
                                      className="text-slate-800"
                                      style={{ 
                                        color: '#1e293b',
                                        lineHeight: '1.35'
                                      }}
                                    >
                                      {item.sentenceA}
                                    </span>
                                  </div>
                                  
                                  {/* Row B */}
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                    {/* Checkbox B */}
                                    <div 
                                      style={{
                                        width: '15px',
                                        height: '15px',
                                        border: '1.5px solid #0f172a',
                                        borderRadius: '2px',
                                        flexShrink: 0
                                      }}
                                    />
                                    {/* Label B */}
                                    <span 
                                      className="font-bold"
                                      style={{ 
                                        fontWeight: 700,
                                        color: '#020617',
                                        flexShrink: 0
                                      }}
                                    >
                                      B
                                    </span>
                                    {/* Sentence B */}
                                    <span 
                                      className="text-slate-800"
                                      style={{ 
                                        color: '#1e293b',
                                        lineHeight: '1.35'
                                      }}
                                    >
                                      {item.sentenceB}
                                    </span>
                                  </div>
                                </div>
                              </li>
                            ))}
                          </ol>
                        )}

                        {/* 10. Inline Choice */}
                        {section.type === 'inline_choice' && (
                          <ol className="text-[16px]" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                            {section.items.map((item, idx) => {
                              const sentenceParts = parseInlineChoiceSentence(item.sentence || '');
                              return (
                                <div 
                                  key={item.id} 
                                  style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', marginBottom: '10px' }}
                                >
                                  <span 
                                    style={{ fontWeight: 700, minWidth: '18px', paddingTop: '6px' }}
                                  >
                                    {section.startIndex + idx + 1}.
                                  </span>
                                  
                                  <div style={{ flex: 1, lineHeight: '2.4', fontSize: '13.5px', color: '#0f172a' }}>
                                    {sentenceParts.map((part, pIdx) => {
                                      if (part.type === 'text') {
                                        return (
                                          <span key={pIdx}>
                                            {part.content}
                                          </span>
                                        );
                                      } else if (part.type === 'options') {
                                        const options = part.content || [];
                                        return (
                                          <span
                                            key={pIdx}
                                            style={{
                                              display: 'inline-flex',
                                              flexDirection: 'column',
                                              width: 'max-content',
                                              verticalAlign: 'middle',
                                              border: '1px solid #334155',
                                              margin: '2px 6px',
                                              lineHeight: 1.25,
                                              fontSize: '12px',
                                              backgroundColor: '#fff',
                                            }}
                                          >
                                            {options.map((opt, rIdx) => (
                                              <span
                                                key={rIdx}
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  borderBottom: rIdx < options.length - 1 ? '1px solid #334155' : 'none',
                                                }}
                                              >
                                                <span
                                                  style={{
                                                    width: '22px',
                                                    minWidth: '22px',
                                                    height: '20px',
                                                    borderRight: '1px solid #334155',
                                                    display: 'inline-block',
                                                  }}
                                                />
                                                <span style={{ padding: '2px 10px', whiteSpace: 'nowrap' }}>
                                                  {opt}
                                                </span>
                                              </span>
                                            ))}
                                          </span>
                                        );
                                      }
                                      return null;
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </ol>
                        )}

                        {/* 11. Passage (Split-Box) */}
                        {section.type === 'passage_split_box' && (
                          <div style={{ fontSize: '14px', lineHeight: '2.35', color: '#0f172a', marginBottom: '8px', textIndent: '1.5em' }}>
                            {section.items.map((item, idx) => {
                              const passageParts = parseInlineChoiceSentence(item.passage || '');
                              return (
                                <div 
                                  key={item.id} 
                                  style={{ marginBottom: '8px', lineHeight: '2.35' }}
                                >
                                  <span style={{ fontSize: '14px', color: '#0f172a' }}>
                                    {passageParts.map((part, pIdx) => {
                                      if (part.type === 'text') {
                                        return (
                                          <span key={pIdx}>
                                            {part.content}
                                          </span>
                                        );
                                      } else if (part.type === 'options') {
                                        const options = part.content || [];
                                        const cellWidth = Math.max(...options.map(opt => opt.length)) * 7.5;
                                        return (
                                          <span
                                            key={pIdx}
                                            style={{
                                              display: 'inline-flex',
                                              flexDirection: 'row',
                                              width: 'max-content',
                                              verticalAlign: 'middle',
                                              border: '1px solid #334155',
                                              margin: '0 4px 0 4px',
                                              lineHeight: 1.4,
                                              fontSize: '12px',
                                              backgroundColor: '#fff',
                                            }}
                                            onClick={(e) => {
                                              const cell = e.target.closest('[data-option-cell]');
                                              if (cell) {
                                                cell.style.textDecoration = cell.style.textDecoration === 'line-through' ? 'none' : 'line-through';
                                              }
                                            }}
                                          >
                                            {options.map((opt, cIdx) => (
                                              <span
                                                key={cIdx}
                                                data-option-cell
                                                style={{
                                                  display: 'inline-flex',
                                                  alignItems: 'center',
                                                  justifyContent: 'center',
                                                  flex: 1,
                                                  minWidth: '45px',
                                                  height: '24px',
                                                  borderRight: cIdx < options.length - 1 ? '1px solid #334155' : 'none',
                                                  padding: '2px 6px',
                                                  whiteSpace: 'nowrap',
                                                  fontSize: '12px',
                                                  cursor: 'pointer',
                                                  userSelect: 'none',
                                                }}
                                              >
                                                {opt}
                                              </span>
                                            ))}
                                          </span>
                                        );
                                      }
                                      return null;
                                    })}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    ))}
                  </div>

                  {paginatedPages.length > 1 && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '1.5mm',
                        left: '12mm',
                        right: '4mm',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        width: 'calc(100% - 16mm)',
                        fontSize: '10px',
                        color: '#64748b',
                        lineHeight: 1
                      }}
                    >
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '75%'
                        }}
                      >
                        {(() => {
                          const subjectTrimmed = (worksheet.header?.subject || '').trim();
                          const chapterTrimmed = (worksheet.header?.chapter || '').trim();
                          if (subjectTrimmed && chapterTrimmed) {
                            return `${subjectTrimmed} — ${chapterTrimmed}`;
                          } else if (subjectTrimmed) {
                            return subjectTrimmed;
                          } else if (chapterTrimmed) {
                            return chapterTrimmed;
                          }
                          return '';
                        })()}
                      </span>
                      <span style={{ whiteSpace: 'nowrap' }}>
                        Page {page.pageNumber} of {paginatedPages.length}
                      </span>
                    </div>
                  )}
                </div>
              ))}

              {/* Off-Screen 182mm Measurement Harness for Answer Key */}
              {showAnswerKey && (
                <div
                  ref={answerKeyMeasureRef}
                  style={{
                    position: 'fixed',
                    left: '-99999px',
                    top: 0,
                    width: '182mm',
                    visibility: 'hidden',
                    pointerEvents: 'none',
                    fontFamily: fontStack,
                    boxSizing: 'border-box'
                  }}
                  className="worksheet-measure-container worksheet-measure-harness"
                  aria-hidden="true"
                >
                  {/* Normal header measurement */}
                  <div
                    data-ak-measure-header="page1"
                    className="border-b-2 border-slate-900 pb-2 mb-4 flex justify-between items-center"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '8px', marginBottom: '14px' }}
                  >
                    <div>
                      <h2 className="text-lg font-bold uppercase tracking-wide">Answer Key</h2>
                      <p className="text-xs text-slate-600">{worksheet.header?.chapter || 'Chapter'}</p>
                    </div>
                    <span
                      className="text-xs font-semibold px-2 py-1 bg-amber-100 text-amber-800 rounded"
                      style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', backgroundColor: '#fef3c7', color: '#92400e', borderRadius: '4px' }}
                    >
                      Teacher / Parent Reference
                    </span>
                  </div>

                  {/* Continuation header measurement */}
                  <div
                    data-ak-measure-header="cont"
                    className="border-b-2 border-slate-900 pb-2 mb-4 flex justify-between items-center"
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '8px', marginBottom: '14px' }}
                  >
                    <div>
                      <h2 className="text-lg font-bold uppercase tracking-wide">
                        Answer Key <span className="text-xs italic font-normal text-slate-500">(Continued)</span>
                      </h2>
                      <p className="text-xs text-slate-600">{worksheet.header?.chapter || 'Chapter'}</p>
                    </div>
                    <span
                      className="text-xs font-semibold px-2 py-1 bg-amber-100 text-amber-800 rounded"
                      style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', backgroundColor: '#fef3c7', color: '#92400e', borderRadius: '4px' }}
                    >
                      Teacher / Parent Reference
                    </span>
                  </div>

                  {/* Sections & items measurement */}
                  {(worksheet.sections || []).map((section, secIdx) => (
                    <div key={section.id || secIdx} className="mb-4">
                      <div data-ak-measure-sec-header={secIdx} className="border-b border-slate-400 pb-1 mb-2">
                        <h4 className="text-sm font-bold">{section.title}</h4>
                      </div>
                      <div data-ak-measure-sec-cont={secIdx} className="border-b border-slate-400 pb-1 mb-2">
                        <h4 className="text-sm font-bold">
                          {section.title}
                          <span className="text-xs italic font-normal text-slate-500"> (continued)</span>
                        </h4>
                      </div>
                      {(section.items || []).map((item, idx) => (
                        <div
                          key={item.id || idx}
                          data-ak-measure-item={`${secIdx}-${idx}`}
                          className="mb-2.5"
                        >
                          <SolvedItemCard
                            section={section}
                            item={item}
                            idx={idx}
                            startIndex={section.startIndex || 0}
                          />
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              )}

              {/* ANSWER KEY IN PREVIEW & PRINT (Multi-page with Pinned 6.0mm Footer) */}
              {showAnswerKey &&
                answerKeyPages.map((akPage, akIdx) => (
                  <div
                    key={`ak-page-${akPage.pageNumber}`}
                    ref={akIdx === 0 ? answerKeySheetRef : undefined}
                    className="a4-sheet answer-key-page rounded-lg bg-white p-6 shadow-lg relative"
                    style={{ minHeight: '297mm', position: 'relative' }}
                  >
                    <div style={{ overflow: 'hidden' }}>
                      {/* Header */}
                      <div
                        className="border-b-2 border-slate-900 pb-2 mb-4 flex justify-between items-center"
                        style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '2px solid #0f172a', paddingBottom: '8px', marginBottom: '14px' }}
                      >
                        <div>
                          <h2 className="text-lg font-bold uppercase tracking-wide">
                            Answer Key{' '}
                            {akPage.pageNumber > 1 && (
                              <span className="text-xs italic font-normal text-slate-500">(Continued)</span>
                            )}
                          </h2>
                          <p className="text-xs text-slate-600">{worksheet.header?.chapter || 'Chapter'}</p>
                        </div>
                        <span
                          className="text-xs font-semibold px-2 py-1 bg-amber-100 text-amber-800 rounded"
                          style={{ fontSize: '11px', fontWeight: 600, padding: '3px 8px', backgroundColor: '#fef3c7', color: '#92400e', borderRadius: '4px' }}
                        >
                          Teacher / Parent Reference
                        </span>
                      </div>

                      {/* Sections & Items */}
                      <div className="space-y-4">
                        {akPage.sections.map((section, secIdx) => (
                          <div key={section.id || secIdx}>
                            <div className="border-b border-slate-400 pb-1 mb-2">
                              <h4 className="text-sm font-bold">
                                {section.title}
                                {section.isContinuation && (
                                  <span className="text-xs italic font-normal text-slate-500"> (continued)</span>
                                )}
                              </h4>
                            </div>
                            <div className="space-y-2">
                              {(section.items || []).map((item, idx) => (
                                <div key={item.id || idx}>
                                  <SolvedItemCard
                                    section={section}
                                    item={item}
                                    idx={idx}
                                    startIndex={section.startIndex || 0}
                                  />
                                </div>
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Pinned 6.0mm Footer */}
                    <div
                      style={{
                        position: 'absolute',
                        bottom: '1.5mm',
                        left: '12mm',
                        right: '4mm',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        width: 'calc(100% - 16mm)',
                        fontSize: '10px',
                        color: '#64748b',
                        lineHeight: 1
                      }}
                    >
                      <span
                        style={{
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          maxWidth: '75%'
                        }}
                      >
                        {(() => {
                          const subjectTrimmed = (worksheet.header?.subject || '').trim();
                          const chapterTrimmed = (worksheet.header?.chapter || '').trim();
                          if (subjectTrimmed && chapterTrimmed) {
                            return `${subjectTrimmed} — ${chapterTrimmed}`;
                          } else if (subjectTrimmed) {
                            return subjectTrimmed;
                          } else if (chapterTrimmed) {
                            return chapterTrimmed;
                          }
                          return '';
                        })()}
                      </span>
                      <span style={{ whiteSpace: 'nowrap' }}>
                        Answer Key — Page {akPage.pageNumber} of {answerKeyPages.length}
                      </span>
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      </div>

      {/* BULK PASTE MODAL */}
      {bulkModalSectionId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="rounded-xl bg-white shadow-xl w-[92vw] max-w-3xl mx-auto overflow-hidden">
            <div className="border-b border-slate-200 px-6 py-4">
              <h2 className="text-lg font-bold text-slate-900">Bulk Paste Items</h2>
              <p className="text-xs text-slate-600 mt-1">
                {bulkModalSectionId && worksheet.sections.find(s => s.id === bulkModalSectionId)?.type === 'tick_sentence'
                  ? 'One pair per line (format: "Sentence A | Sentence B")'
                  : bulkModalSectionId && worksheet.sections.find(s => s.id === bulkModalSectionId)?.type === 'matching'
                  ? 'One pair per line (separated by Tab, multiple spaces, or "|")'
                  : bulkModalSectionId && worksheet.sections.find(s => s.id === bulkModalSectionId)?.type === 'word_meaning'
                  ? 'One word per line (format: "Word | Meaning")'
                  : bulkModalSectionId && worksheet.sections.find(s => s.id === bulkModalSectionId)?.type === 'word_meaning_only'
                  ? 'One word per line (or "Word | Answer")'
                  : bulkModalSectionId && worksheet.sections.find(s => s.id === bulkModalSectionId)?.type === 'make_sentence'
                  ? 'One word per line (or "Word | Example sentence")'
                  : bulkModalSectionId && worksheet.sections.find(s => s.id === bulkModalSectionId)?.type === 'math_vertical'
                  ? 'One equation per line (e.g. "30006 + 849 + 17 + 542268" or "53,426 + 4,28,327 = 4,81,753")'
                  : 'One item per line'}
              </p>
            </div>
            <div className="p-6">
              <textarea
                autoFocus
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder="Paste items here (one per line)..."
                rows={18}
                className="w-full min-h-[400px] h-[45vh] rounded border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none resize-none"
              />
            </div>
            <div className="flex gap-2 border-t border-slate-200 px-6 py-4">
              <button
                onClick={() => {
                  setBulkModalSectionId(null);
                  setBulkText('');
                }}
                className="flex-1 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleBulkPaste}
                className="flex-1 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors"
              >
                Add Items
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SAVED WORKSHEETS MODAL / DRAWER */}
      {isSavedDrawerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-3 sm:p-6 animate-in fade-in duration-200">
          <div className="relative flex flex-col w-full max-w-4xl max-h-[90vh] bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            {/* MODAL HEADER */}
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 bg-slate-50/80">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-xs">
                  <BookMarked className="h-5 w-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg sm:text-xl font-bold text-slate-900">Saved Worksheets</h2>
                    <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700">
                      {savedChapters.length} {savedChapters.length === 1 ? 'sheet' : 'sheets'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">
                    Manage, load, duplicate, or export your saved practice sheets
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={exportBackupJson}
                  className="flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50 hover:border-indigo-300 transition-colors shadow-2xs"
                  title="Export all saved worksheets as a single .json backup"
                >
                  <Download className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Export Backup (.json)</span>
                  <span className="sm:hidden">Export</span>
                </button>
                <button
                  onClick={() => backupFileInputRef.current?.click()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors shadow-2xs"
                  title="Import worksheets from a .json backup"
                >
                  <Upload className="h-3.5 w-3.5 text-slate-500" />
                  <span className="hidden sm:inline">Import Backup (.json)</span>
                  <span className="sm:hidden">Import</span>
                </button>
                <button
                  onClick={() => {
                    setIsSavedDrawerOpen(false);
                    setDeleteConfirmId(null);
                  }}
                  className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition-colors"
                  title="Close modal"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* SEARCH AND NEW BAR */}
            <div className="border-b border-slate-200 bg-white px-6 py-3 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by chapter title, subject, or student..."
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-9 pr-8 py-1.5 text-xs sm:text-sm text-slate-900 placeholder-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <button
                onClick={handleCreateNewWorksheet}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 shadow-2xs transition-colors shrink-0"
              >
                <Plus className="h-4 w-4" />
                <span>New Blank Worksheet</span>
              </button>
            </div>

            {/* WORKSHEET CARDS LIST */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-slate-50/50">
              {filteredSavedWorksheets.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-500 mb-3">
                    <FolderOpen className="h-7 w-7" />
                  </div>
                  <h3 className="text-base font-bold text-slate-800">
                    {searchQuery ? 'No matching worksheets found' : 'No saved worksheets yet'}
                  </h3>
                  <p className="text-xs text-slate-500 max-w-xs mt-1">
                    {searchQuery
                      ? `No worksheets matched "${searchQuery}". Try a different keyword.`
                      : 'Save your active worksheet or import a backup file to get started.'}
                  </p>
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="mt-3 text-xs font-semibold text-indigo-600 hover:underline"
                    >
                      Clear search filter
                    </button>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredSavedWorksheets.map((sheet) => {
                    const isCurrentlyActive = sheet.id === editingSavedId;
                    const totalItems = countWorksheetItems(sheet);
                    const isConfirmingDelete = deleteConfirmId === sheet.id;

                    return (
                      <div
                        key={sheet.id}
                        className={`flex flex-col justify-between rounded-xl border bg-white p-4 transition-all shadow-xs hover:shadow-md ${
                          isCurrentlyActive
                            ? 'border-indigo-400 ring-2 ring-indigo-200'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div>
                          {/* CARD TOP META */}
                          <div className="flex items-center justify-between gap-2 mb-2">
                            <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-bold text-indigo-700 border border-indigo-100">
                              {sheet.header?.subject || 'General'}
                            </span>
                            {isCurrentlyActive && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                Active in Editor
                              </span>
                            )}
                          </div>

                          {/* CHAPTER TITLE */}
                          <h4 className="text-sm sm:text-base font-bold text-slate-900 line-clamp-2 leading-snug mb-2">
                            {sheet.header?.chapter || 'Untitled Worksheet'}
                          </h4>

                          {/* META DETAILS (Subject, Student, Date, Sections) */}
                          <div className="space-y-1 mb-4 text-xs text-slate-600">
                            <div className="flex items-center gap-2">
                              <span className="font-medium text-slate-500">Student:</span>
                              <span className="text-slate-800 font-semibold">{sheet.header?.studentName || 'Wafi'}</span>
                              <span className="text-slate-300">•</span>
                              <span className="text-slate-500">{sheet.header?.grade || 'Grade 3'}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Layers className="h-3.5 w-3.5 text-slate-400" />
                              <span>
                                {sheet.sections?.length || 0} {sheet.sections?.length === 1 ? 'section' : 'sections'}
                                <span className="text-slate-400 ml-1">({totalItems} items)</span>
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-slate-500">
                              <Clock className="h-3.5 w-3.5 text-slate-400" />
                              <span>Modified: {formatLastModified(sheet.updatedAt)}</span>
                            </div>
                          </div>
                        </div>

                        {/* THREE ACTION BUTTONS: Load & Edit, Duplicate, Delete */}
                        <div className="border-t border-slate-100 pt-3">
                          {isConfirmingDelete ? (
                            <div className="flex items-center justify-between gap-2 rounded-lg bg-red-50 p-2 border border-red-200">
                              <span className="text-xs font-semibold text-red-700">Delete this sheet?</span>
                              <div className="flex gap-1.5">
                                <button
                                  onClick={() => deleteSavedWorksheet(sheet.id)}
                                  className="rounded-md bg-red-600 px-2.5 py-1 text-xs font-bold text-white hover:bg-red-700 transition-colors"
                                >
                                  Yes, Delete
                                </button>
                                <button
                                  onClick={() => setDeleteConfirmId(null)}
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-1.5">
                              <button
                                onClick={() => loadAndEditWorksheet(sheet)}
                                className="flex-1 flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-indigo-700 transition-all shadow-2xs"
                                title="Load this worksheet into the active editor"
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                                <span>Load & Edit</span>
                              </button>
                              <button
                                onClick={() => duplicateSavedWorksheet(sheet)}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:border-slate-400 transition-colors shadow-2xs"
                                title="Create an editable duplicate copy"
                              >
                                <Copy className="h-3.5 w-3.5 text-slate-500" />
                                <span>Duplicate</span>
                              </button>
                              <button
                                onClick={() => setDeleteConfirmId(sheet.id)}
                                className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 hover:bg-red-50 hover:border-red-300 transition-colors shadow-2xs"
                                title="Delete this saved worksheet"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                                <span className="sr-only sm:not-sr-only">Delete</span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* MODAL FOOTER */}
            <div className="border-t border-slate-200 bg-white px-6 py-3 flex items-center justify-between text-xs text-slate-500">
              <span>Persistent offline storage (localStorage)</span>
              <button
                onClick={() => {
                  setIsSavedDrawerOpen(false);
                  setDeleteConfirmId(null);
                }}
                className="rounded-lg border border-slate-300 px-4 py-1.5 font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* HIDDEN BACKUP FILE INPUT */}
      <input
        ref={backupFileInputRef}
        type="file"
        accept=".json"
        onChange={handleImportBackup}
        className="hidden"
      />
    </div>
  );
}

export { WafiWorksheetBuilder as App };

export default WafiWorksheetBuilder;
