import { strToU8, zipSync } from 'fflate';
type Cells = (string | number)[][];
const escape = (s: string) =>
  s
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
export function printRows(title: string, rows: Cells) {
  const w = window.open('', '_blank');
  if (!w) {
    alert('Allow pop-ups to print or save a PDF.');
    return;
  }
  w.opener = null;
  w.document.title = title;
  const style = w.document.createElement('style');
  style.textContent =
    'body{font:14px/1.5 Arial;color:#263123;margin:5%}h1{font:30px Georgia}table{width:100%;border-collapse:collapse}td{padding:9px 4px;border-bottom:1px solid #ddd;white-space:pre-wrap;overflow-wrap:anywhere}td:last-child{text-align:right}tr{break-inside:avoid}';
  w.document.head.append(style);
  const heading = w.document.createElement('h1');
  heading.textContent = title;
  const table = w.document.createElement('table');
  rows.forEach((row) => {
    const tr = table.insertRow();
    row.forEach((cell) => (tr.insertCell().textContent = String(cell)));
  });
  w.document.body.append(heading, table);
  w.focus();
  w.print();
}
export function excel(rows: Cells) {
  const ns = 'http://schemas.openxmlformats.org/',
    rel = ns + 'officeDocument/2006/relationships',
    main = ns + 'spreadsheetml/2006/main';
  const link = (type: string, target: string) =>
    strToU8(
      '<Relationships xmlns="' +
        ns +
        'package/2006/relationships"><Relationship Id="rId1" Type="' +
        rel +
        '/' +
        type +
        '" Target="' +
        target +
        '"/></Relationships>',
    );
  const data = zipSync({
    '[Content_Types].xml': strToU8(
      '<Types xmlns="' +
        ns +
        'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    '_rels/.rels': link('officeDocument', 'xl/workbook.xml'),
    'xl/_rels/workbook.xml.rels': link('worksheet', 'worksheets/sheet1.xml'),
    'xl/workbook.xml': strToU8(
      '<workbook xmlns="' +
        main +
        '" xmlns:r="' +
        rel +
        '"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    ),
    'xl/worksheets/sheet1.xml': strToU8(
      '<worksheet xmlns="' +
        main +
        '"><cols><col min="1" max="8" width="26" customWidth="1"/></cols><sheetData>' +
        rows
          .map(
            (row) =>
              '<row>' +
              row
                .map((x) =>
                  typeof x === 'number'
                    ? '<c><v>' + x + '</v></c>'
                    : '<c t="inlineStr"><is><t>' + escape(x) + '</t></is></c>',
                )
                .join('') +
              '</row>',
          )
          .join('') +
        '</sheetData></worksheet>',
    ),
  });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([new Uint8Array(data)], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
  );
  a.download = 'Cultiva-report.xlsx';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
