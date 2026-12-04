// Phones: tables with many columns are shown as one card per row (CSS: styles/mobile.css).
// Every cell gets its column title as data-label, so the card reads "Cột: giá trị" and no column is cut off.
// It watches the page, so tables that load later or re-render are labelled too.

// week grids and small line lists inside forms stay real tables; cashier cards already carry their own labels
const SKIP = '.dd-week, .ds-week, .cashier-table-compact, .cashier-table-cards, [data-no-cards]';
const MIN_COLUMNS = 4; // 2–3 columns fit on a phone as they are

const columnTitles = (table) => {
  const rows = table.tHead ? table.tHead.rows : [];
  const head = rows[rows.length - 1];
  if (!head) return null;
  const titles = [];
  for (const th of head.cells) {
    const text = th.textContent.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < (th.colSpan || 1); i += 1) titles.push(text);
  }
  return titles;
};

const labelTable = (table) => {
  if (table.matches(SKIP)) return;
  const titles = columnTitles(table);
  if (!titles || titles.length < MIN_COLUMNS) return;
  if (!table.classList.contains('m-cards')) table.classList.add('m-cards');

  for (const body of table.tBodies) {
    for (const row of body.rows) {
      let col = 0;
      for (const cell of row.cells) {
        const span = cell.colSpan || 1;
        if (span > 1) {
          // a cell across the whole row (empty list, refund form…) has no label
          if (cell.hasAttribute('data-label')) cell.removeAttribute('data-label');
        } else {
          const title = titles[col] ?? '';
          if (cell.getAttribute('data-label') !== title) cell.setAttribute('data-label', title);
        }
        col += span;
      }
    }
  }
};

let queued = false;
const labelAll = () => {
  queued = false;
  document.querySelectorAll('table').forEach(labelTable);
};

export const startTableCards = () => {
  if (typeof window === 'undefined' || typeof MutationObserver === 'undefined') return;
  const schedule = () => {
    if (queued) return;
    queued = true;
    window.requestAnimationFrame(labelAll);
  };
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true, characterData: true });
  schedule();
};
