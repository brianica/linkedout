// An in-memory stand-in for the parts of Drive and Sheets that MetNotes calls.
export function fakeGoogle() {
  const files = new Map();
  const calls = [];
  let next = 1;

  const missing = () => Object.assign(new Error('File not found'), { status: 404 });
  const values = (tab) => {
    const rows = tab.cells.map((row) => {
      const out = [...row];
      while (out.length && !out.at(-1)) out.pop();
      return out;
    });
    while (rows.length && !rows.at(-1).length) rows.pop();
    return rows;
  };

  function handle(url, { method = 'GET', body } = {}) {
    const u = new URL(url);
    calls.push(`${method} ${u.pathname}`);
    if (u.pathname === '/drive/v3/files' && method === 'GET') {
      const device = u.searchParams.get('q').match(/value='([^']+)'/)?.[1];
      const found = [...files].filter(([, f]) => !f.trashed && (!device || f.appProperties.linkedoutDevice === device));
      return { files: found.map(([id, f]) => ({ id, name: f.name, modifiedTime: '2026-12-26T00:00:00Z' })) };
    }
    if (u.pathname === '/drive/v3/files') {
      const id = `sheet${next++}`;
      files.set(id, { ...body, trashed: false, tabs: [{ sheetId: 0, title: 'Sheet1', cells: [] }] });
      return { id };
    }
    const id = u.pathname.match(/(sheet\d+)/)[1];
    const file = files.get(id);
    if (!file) throw missing();
    if (u.pathname.startsWith('/drive/')) return { trashed: file.trashed };
    if (u.pathname.endsWith(':batchUpdate')) {
      for (const change of body.requests) {
        if (change.addSheet) file.tabs.push({ ...change.addSheet.properties, cells: [] });
        if (change.deleteSheet) file.tabs = file.tabs.filter((t) => t.sheetId !== change.deleteSheet.sheetId);
        if (change.appendCells) {
          const tab = file.tabs.find((t) => t.sheetId === change.appendCells.sheetId);
          tab.cells.push(...change.appendCells.rows.map((row) =>
            row.values.map((v) => v.userEnteredValue?.stringValue ?? '')));
        }
        if (change.updateCells) {
          const tab = file.tabs.find((t) => t.sheetId === change.updateCells.range.sheetId);
          tab.cells = change.updateCells.rows.map((row) =>
            row.values.map((v) => v.userEnteredValue?.stringValue ?? ''));
        }
      }
      return {};
    }
    if (u.pathname.endsWith('values:batchGet')) {
      return { valueRanges: u.searchParams.getAll('ranges')
        .map((title) => ({ values: values(file.tabs.find((t) => t.title === title)) })) };
    }
    return { sheets: file.tabs.map(({ sheetId, title }) => ({ properties: { sheetId, title } })) };
  }

  return {
    files,
    calls,
    handle,
    tab: (id, title) => files.get(id).tabs.find((t) => t.title === title),
  };
}
