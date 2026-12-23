// @ts-nocheck CleanText에서 복사함. 직접 고치지 말고 npm run sync:cleantext를 쓴다.
import * as ExcelJS from "exceljs";
import { LabRow, QualRow } from "./labParser";

function tsvEscape(value: string): string {
  return String(value ?? "").replace(/\t/g, " ").replace(/\r?\n/g, " ");
}

function createWorkbook(): ExcelJS.Workbook {
  const mod = ExcelJS as unknown as {
    Workbook?: new () => ExcelJS.Workbook;
    default?: { Workbook?: new () => ExcelJS.Workbook };
  };
  const WorkbookCtor = mod.Workbook || mod.default?.Workbook;
  if (!WorkbookCtor) {
    throw new Error("ExcelJS Workbook constructor is unavailable");
  }
  return new WorkbookCtor();
}

function groupRowsByTitle<T extends { table_title: string }>(rows: T[]): Record<string, T[]> {
  return rows.reduce<Record<string, T[]>>((acc, row) => {
    const key = row.table_title || "Unknown";
    if (!acc[key]) {
      acc[key] = [];
    }
    acc[key].push(row);
    return acc;
  }, {});
}

function valueFlag(value: string): "up" | "down" | "" {
  if (value.endsWith("▲")) {
    return "up";
  }
  if (value.endsWith("▼")) {
    return "down";
  }
  return "";
}

function applyHeaderStyle(row: ExcelJS.Row, fillArgb: string) {
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fillArgb } };
    cell.font = { bold: true };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = { bottom: { style: "medium", color: { argb: "FF808080" } } };
  });
}

function applyRowFont(row: ExcelJS.Row, font: Partial<ExcelJS.Font>) {
  row.eachCell((cell) => {
    cell.font = { ...(cell.font || {}), ...font };
  });
}

function autoFitColumns(worksheet: ExcelJS.Worksheet, minWidth = 12, maxWidth = 60) {
  worksheet.columns?.forEach((column) => {
    let maxLength = 0;
    column.eachCell?.({ includeEmpty: true }, (cell) => {
      const value = cell.value == null ? "" : String(cell.value);
      maxLength = Math.max(maxLength, value.length);
    });
    column.width = Math.min(Math.max(maxLength + 2, minWidth), maxWidth);
  });
}

function addGroupedQuantSheet(workbook: ExcelJS.Workbook, rows: LabRow[]) {
  const grouped = groupRowsByTitle(rows);
  const sheet = workbook.addWorksheet("Grouped_Tables");
  const titleFill = "FFD9EAF7";
  const headerFill = "FFF3F4F6";
  const redFont: Partial<ExcelJS.Font> = { color: { argb: "FFC62828" }, bold: true };
  const blueFont: Partial<ExcelJS.Font> = { color: { argb: "FF1565C0" }, bold: true };

  let cur = 1;
  for (const [title, groupRows] of Object.entries(grouped)) {
    sheet.mergeCells(cur, 1, cur, 4);
    const titleCell = sheet.getCell(cur, 1);
    titleCell.value = title;
    titleCell.font = { bold: true, size: 12 };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: titleFill } };
    titleCell.alignment = { horizontal: "left" };
    cur += 1;

    const headerRow = sheet.getRow(cur);
    headerRow.values = ["검사명", "결과값", "단위", "참고치"];
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: headerFill } };
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8F0" } } };
    });
    cur += 1;

    groupRows.forEach((row) => {
      const excelRow = sheet.getRow(cur);
      excelRow.values = [row.name, row.value, row.unit, row.ref];
      const flag = valueFlag(row.value);
      if (flag === "up") {
        applyRowFont(excelRow, redFont);
      } else if (flag === "down") {
        applyRowFont(excelRow, blueFont);
      }
      cur += 1;
    });

    cur += 2;
  }

  autoFitColumns(sheet);
}

function addGroupedQualSheet(workbook: ExcelJS.Workbook, rows: QualRow[]) {
  const grouped = groupRowsByTitle(rows);
  const sheet = workbook.addWorksheet("Grouped_Qualitative");
  const titleFill = "FFD9EAF7";
  const headerFill = "FFF3F4F6";
  const redFont: Partial<ExcelJS.Font> = { color: { argb: "FFC62828" }, bold: true };
  const blueFont: Partial<ExcelJS.Font> = { color: { argb: "FF1565C0" }, bold: true };

  let cur = 1;
  for (const [title, groupRows] of Object.entries(grouped)) {
    sheet.mergeCells(cur, 1, cur, 4);
    const titleCell = sheet.getCell(cur, 1);
    titleCell.value = title;
    titleCell.font = { bold: true, size: 12 };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: titleFill } };
    titleCell.alignment = { horizontal: "left" };
    cur += 1;

    const headerRow = sheet.getRow(cur);
    headerRow.values = ["검사명", "결과값", "단위", "참고치"];
    headerRow.eachCell((cell) => {
      cell.font = { bold: true };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: headerFill } };
      cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8F0" } } };
    });
    cur += 1;

    groupRows.forEach((row) => {
      const excelRow = sheet.getRow(cur);
      excelRow.values = [row.item, row.result, row.unit, row.ref];
      if (row.status === "high" || row.status === "abnormal") {
        applyRowFont(excelRow, redFont);
      } else if (row.status === "low") {
        applyRowFont(excelRow, blueFont);
      }
      cur += 1;
    });

    cur += 2;
  }

  autoFitColumns(sheet);
}

export async function generateExcelBlob(
  rows: LabRow[],
  qualRows: QualRow[],
  rawText: string,
  unparsed: string[],
  reports: string[]
): Promise<Blob> {
  const workbook = createWorkbook();
  workbook.creator = "CleanText App";
  workbook.created = new Date();

  addGroupedQuantSheet(workbook, rows);
  addGroupedQualSheet(workbook, qualRows);

  const redFont: Partial<ExcelJS.Font> = { color: { argb: "FFC62828" }, bold: true };
  const blueFont: Partial<ExcelJS.Font> = { color: { argb: "FF1565C0" }, bold: true };

  const wsParsed = workbook.addWorksheet("Parsed_Labs", {
    views: [{ state: "frozen", xSplit: 1, ySplit: 1 }],
  });
  wsParsed.columns = [
    { header: "제목", key: "table_title", width: 20 },
    { header: "검사명", key: "name", width: 30 },
    { header: "결과값", key: "value", width: 15 },
    { header: "단위", key: "unit", width: 12 },
    { header: "참고치", key: "ref", width: 25 },
    { header: "검사종류", key: "section", width: 20 },
    { header: "채혈시각", key: "draw_time", width: 22 },
  ];
  applyHeaderStyle(wsParsed.getRow(1), "FFDDEBF7");

  rows.forEach((row) => {
    const excelRow = wsParsed.addRow({
      table_title: row.table_title,
      name: row.name,
      value: row.value,
      unit: row.unit,
      ref: row.ref,
      section: row.section,
      draw_time: row.draw_time,
    });
    const flag = valueFlag(row.value);
    if (flag === "up") {
      applyRowFont(excelRow, redFont);
    } else if (flag === "down") {
      applyRowFont(excelRow, blueFont);
    }
  });

  const wsQual = workbook.addWorksheet("Qualitative_Results", {
    views: [{ state: "frozen", xSplit: 1, ySplit: 1 }],
  });
  wsQual.columns = [
    { header: "제목", key: "table_title", width: 20 },
    { header: "검사명", key: "item", width: 30 },
    { header: "결과값", key: "result", width: 20 },
    { header: "단위", key: "unit", width: 12 },
    { header: "참고치", key: "ref", width: 20 },
    { header: "판정", key: "status", width: 15 },
    { header: "비고", key: "note", width: 40 },
    { header: "검사종류", key: "section", width: 20 },
    { header: "채혈시각", key: "draw_time", width: 22 },
  ];
  applyHeaderStyle(wsQual.getRow(1), "FFE2EFDA");

  qualRows.forEach((row) => {
    const excelRow = wsQual.addRow({
      table_title: row.table_title,
      item: row.item,
      result: row.result,
      unit: row.unit,
      ref: row.ref,
      status: row.status,
      note: row.note,
      section: row.section,
      draw_time: row.draw_time,
    });
    if (row.status === "high" || row.status === "abnormal") {
      applyRowFont(excelRow, redFont);
    } else if (row.status === "low") {
      applyRowFont(excelRow, blueFont);
    }
  });

  const wsOriginal = workbook.addWorksheet("Original_Text");
  wsOriginal.columns = [{ header: "원문", key: "raw", width: 100 }];
  wsOriginal.getRow(1).font = { bold: true };
  rawText.split(/\r?\n/).forEach((line) => {
    wsOriginal.addRow({ raw: line });
  });

  const wsUnparsed = workbook.addWorksheet("Unparsed");
  wsUnparsed.columns = [{ header: "파싱되지 않은 줄", key: "content", width: 100 }];
  wsUnparsed.getRow(1).font = { bold: true };
  unparsed.forEach((line) => wsUnparsed.addRow({ content: line }));

  const wsReports = workbook.addWorksheet("Ignored_Reports");
  wsReports.columns = [{ header: "보고서형 텍스트", key: "content", width: 120 }];
  wsReports.getRow(1).font = { bold: true };
  reports.forEach((line) => wsReports.addRow({ content: line }));

  autoFitColumns(wsParsed);
  autoFitColumns(wsQual);
  autoFitColumns(wsOriginal);
  autoFitColumns(wsUnparsed);
  autoFitColumns(wsReports);

  const buffer = await workbook.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function rowsToTsv(rows: LabRow[], includeHeader = true): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push(["제목", "검사명", "결과값", "단위", "참고치"].join("\t"));
  }
  rows.forEach((row) => {
    lines.push(
      [
        tsvEscape(row.table_title),
        tsvEscape(row.name),
        tsvEscape(row.value),
        tsvEscape(row.unit),
        tsvEscape(row.ref),
      ].join("\t")
    );
  });
  return lines.join("\n");
}

export function qualRowsToTsv(rows: QualRow[], includeHeader = true): string {
  const lines: string[] = [];
  if (includeHeader) {
    lines.push(["제목", "검사명", "결과값", "단위", "참고치", "판정", "비고"].join("\t"));
  }
  rows.forEach((row) => {
    lines.push(
      [
        tsvEscape(row.table_title),
        tsvEscape(row.item),
        tsvEscape(row.result),
        tsvEscape(row.unit),
        tsvEscape(row.ref),
        tsvEscape(row.status),
        tsvEscape(row.note),
      ].join("\t")
    );
  });
  return lines.join("\n");
}
