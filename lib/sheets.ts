import { GoogleError, type Request } from './google';
import type { Conflict, SheetTables } from './reconcile';
import { TABS, type Tables } from './sheet-tables';

const DRIVE = 'https://www.googleapis.com/drive/v3/files';
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';

/**
 * Each installation writes only to the Sheet it made, so a second computer (or a
 * reinstall, which starts empty) can never overwrite another one's contacts.
 */
// `linkedoutDevice` predates the name MetNotes; Sheets made earlier are found by it.
export async function findSheet(request: Request, device: string): Promise<string | undefined> {
  const q = `appProperties has { key='linkedoutDevice' and value='${device}' } and trashed=false`;
  const found = await request<{ files: { id: string }[] }>(
    `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id)`,
  );
  return found.files[0]?.id;
}

export async function createSheet(request: Request, device: string): Promise<string> {
  const file = await request<{ id: string }>(`${DRIVE}?fields=id`, {
    method: 'POST',
    body: {
      name: 'MetNotes contacts',
      mimeType: 'application/vnd.google-apps.spreadsheet',
      appProperties: { linkedoutDevice: device },
    },
  });
  return file.id;
}

/** Deleted, or in the bin. */
export async function isGone(request: Request, id: string): Promise<boolean> {
  try {
    return (await request<{ trashed: boolean }>(`${DRIVE}/${id}?fields=trashed`)).trashed;
  } catch (error) {
    if (error instanceof GoogleError && error.status === 404) return true;
    throw error;
  }
}

async function listTabs(request: Request, id: string) {
  const { sheets } = await request<{
    sheets: {
      properties: { sheetId: number; title: string; gridProperties?: { columnCount: number } };
    }[];
  }>(`${SHEETS}/${id}?fields=sheets.properties(sheetId,title,gridProperties.columnCount)`);
  return sheets.map((s) => s.properties);
}

/** Every MetNotes Sheet: with our permission Drive only lists files we made. */
export async function listSheets(request: Request) {
  const q = `mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`;
  const { files } = await request<{ files: { id: string; name: string; modifiedTime: string }[] }>(
    `${DRIVE}?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&orderBy=modifiedTime desc`,
  );
  return files;
}

/** What the tabs hold now. `raw` is for telling whether anything changed. */
export async function readSheet(
  request: Request,
  id: string,
): Promise<{ tables: SheetTables; raw: string }> {
  const titles = new Set((await listTabs(request, id)).map((t) => t.title));
  const present = TABS.filter((tab) => titles.has(tab));
  if (!present.length) return { tables: {}, raw: '' };
  const query = present.map((tab) => `ranges=${tab}`).join('&');
  const { valueRanges } = await request<{ valueRanges: { values?: unknown[][] }[] }>(
    `${SHEETS}/${id}/values:batchGet?${query}&valueRenderOption=FORMULA&dateTimeRenderOption=FORMATTED_STRING`,
  );
  const values = present.map((tab, i) => [tab, valueRanges[i]?.values ?? []] as const);
  // Google leaves off empty cells at the end of a row; put them back.
  const tables = Object.fromEntries(
    values.map(([tab, rows]) => [
      tab,
      rows.map((row) =>
        Array.from({ length: Math.max(row.length, rows[0]!.length) }, (_, i) => String(row[i] ?? '')),
      ),
    ]),
  );
  return { tables, raw: JSON.stringify(values) };
}

const asText = (value: string) => (value ? { userEnteredValue: { stringValue: value } } : {});

/**
 * Replaces the four tabs in one request, which Google applies completely or not
 * at all. Values are sent as strings, so "=1+1" in a note stays text.
 */
export async function writeSheet(
  request: Request,
  id: string,
  tables: Tables,
  { isNew = false, conflicts = [] as Conflict[], previous = {} as SheetTables } = {},
) {
  const existing = await listTabs(request, id);
  const used = new Set(existing.map((t) => t.sheetId));
  let nextId = 101;
  const requests: object[] = [];

  for (const title of TABS) {
    const rows = tables[title];
    const tab = existing.find((t) => t.title === title);
    let sheetId = tab?.sheetId;
    if (sheetId === undefined) {
      while (used.has(nextId)) nextId++;
      sheetId = nextId++;
      requests.push({ addSheet: { properties: { sheetId, title } } });
    }
    // Sizing the grid to the data also removes rows of deleted people.
    // The spare rows are for adding people or notes by hand.
    const rowCount = rows.length + 100;
    // Clear as wide as the tab was, but never remove columns someone may be using.
    const width = Math.max(rows[0]!.length, previous[title]?.[0]?.length ?? 0);
    const columnCount = Math.max(width, tab?.gridProperties?.columnCount ?? 0);
    requests.push(
      {
        updateSheetProperties: {
          properties: { sheetId, gridProperties: { rowCount, columnCount, frozenRowCount: 1 } },
          fields: 'gridProperties(rowCount,columnCount,frozenRowCount)',
        },
      },
      {
        // Plain text, so Google doesn't turn typed dates and numbers into others.
        repeatCell: {
          range: { sheetId },
          cell: { userEnteredFormat: { numberFormat: { type: 'TEXT' } } },
          fields: 'userEnteredFormat.numberFormat',
        },
      },
      {
        updateCells: {
          range: {
            sheetId,
            startRowIndex: 0,
            endRowIndex: rowCount,
            startColumnIndex: 0,
            endColumnIndex: width,
          },
          rows: rows.map((row) => ({ values: row.map(asText) })),
          fields: 'userEnteredValue',
        },
      },
    );
  }

  // A log that is only ever added to.
  if (conflicts.length) {
    let sheetId = existing.find((t) => t.title === 'Conflicts')?.sheetId;
    const rows = conflicts.map((c) => [
      new Date().toISOString(),
      c.tab,
      c.row,
      c.column,
      c.sheetValue.slice(0, 49000),
      c.outcome.slice(0, 49000),
    ]);
    if (sheetId === undefined) {
      while (used.has(nextId)) nextId++;
      sheetId = nextId;
      requests.push({ addSheet: { properties: { sheetId, title: 'Conflicts' } } });
      rows.unshift(['When', 'Tab', 'Row', 'Column', 'Value in the Sheet', 'What happened']);
    }
    requests.push({
      appendCells: {
        sheetId,
        rows: rows.map((row) => ({ values: row.map(asText) })),
        fields: 'userEnteredValue',
      },
    });
  }

  // A new file comes with an empty default tab, named in the user's language.
  if (isNew) {
    for (const tab of existing) {
      if (![...TABS, 'Conflicts'].includes(tab.title)) {
        requests.push({ deleteSheet: { sheetId: tab.sheetId } });
      }
    }
  }

  await request(`${SHEETS}/${id}:batchUpdate`, { method: 'POST', body: { requests } });
}
