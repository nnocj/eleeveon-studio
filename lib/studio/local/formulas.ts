import { studioDb } from "../db";
import type {
  StudioFormulaErrorKind,
  StudioTableCell,
  StudioTableData,
  StudioWorkbookData,
} from "../types";
import { addHistory } from "./history";
import {
  activeSheet,
  cellRef,
  getCellByAddress,
  getTableCell,
  parseCellAddress,
} from "./helpers";
import { touchProject } from "./projects";

/**
 * =============================================================================
 * Eleeveon Studio Local Formulas
 * =============================================================================
 *
 * Formula utilities for Studio Engine v2.
 *
 * This file owns:
 * - Parsing spreadsheet/table cell references.
 * - Reading values from tableData and workbookData.
 * - Evaluating safe basic formulas without using eval().
 * - Recalculating formula cells in Word-style tables and workbook sheets.
 * - Updating formula errors in cells.
 *
 * IMPORTANT
 * - This is intentionally a safe, lightweight local formula engine.
 * - Do NOT use JavaScript eval/new Function here.
 * - Advanced Excel compatibility can be added later behind these same helpers.
 * - Table formulas and spreadsheet formulas share the same StudioTableData shape.
 * =============================================================================
 */

export type FormulaPrimitive = string | number | boolean | null;

export interface FormulaContext {
  tableData: StudioTableData;
  workbookData?: StudioWorkbookData | null;
  sheetId?: string | null;
  currentCell?: string | null;
  visited?: Set<string>;
}

export interface FormulaResult {
  value: FormulaPrimitive;
  error: StudioFormulaErrorKind | null;
}

interface FormulaToken {
  kind: "number" | "operator" | "paren";
  value: string;
}

const SUPPORTED_FUNCTIONS = new Set([
  "SUM",
  "AVERAGE",
  "AVG",
  "MIN",
  "MAX",
  "COUNT",
  "COUNTA",
  "ABS",
  "ROUND",
]);

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(/,/g, ""));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

function valueKindFor(value: FormulaPrimitive): StudioTableCell["valueKind"] {
  if (value === null || value === "") return "empty";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "text";
}

function cleanFormula(formula: string) {
  return formula.trim().replace(/^=/, "").trim();
}

function isCellReference(value: string) {
  return /^[A-Z]+\d+$/i.test(value.trim());
}

function isCellRange(value: string) {
  return /^[A-Z]+\d+:[A-Z]+\d+$/i.test(value.trim());
}

function splitArguments(input: string): string[] {
  const args: string[] = [];
  let depth = 0;
  let current = "";

  for (const char of input) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;

    if (char === "," && depth === 0) {
      args.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  if (current.trim()) args.push(current.trim());
  return args;
}

function cellsInRange(data: StudioTableData, range: string) {
  const [start, end] = range.toUpperCase().split(":");
  const parsedStart = parseCellAddress(start);
  const parsedEnd = parseCellAddress(end);

  if (!parsedStart || !parsedEnd) return [];

  const minRow = Math.min(parsedStart.rowIndex, parsedEnd.rowIndex);
  const maxRow = Math.max(parsedStart.rowIndex, parsedEnd.rowIndex);
  const minColumn = Math.min(parsedStart.columnIndex, parsedEnd.columnIndex);
  const maxColumn = Math.max(parsedStart.columnIndex, parsedEnd.columnIndex);
  const cells: StudioTableCell[] = [];

  for (let rowIndex = minRow; rowIndex <= maxRow; rowIndex += 1) {
    for (let columnIndex = minColumn; columnIndex <= maxColumn; columnIndex += 1) {
      const cell = getTableCell(data, rowIndex, columnIndex);
      if (cell) cells.push(cell);
    }
  }

  return cells;
}

function readCellValue(
  context: FormulaContext,
  address: string
): FormulaResult {
  const normalizedAddress = address.toUpperCase();
  const currentCell = context.currentCell?.toUpperCase() ?? null;
  const visited = context.visited ?? new Set<string>();

  if (currentCell && normalizedAddress === currentCell) {
    return { value: null, error: "CIRCULAR" };
  }

  if (visited.has(normalizedAddress)) {
    return { value: null, error: "CIRCULAR" };
  }

  const cell = getCellByAddress(context.tableData, normalizedAddress);
  if (!cell) return { value: null, error: "REF" };

  if (cell.formula) {
    const nextVisited = new Set(visited);
    nextVisited.add(normalizedAddress);

    return evaluateFormula(cell.formula, {
      ...context,
      currentCell: normalizedAddress,
      visited: nextVisited,
    });
  }

  return {
    value: (cell.calculatedValue ?? cell.rawValue ?? cell.value ?? null) as FormulaPrimitive,
    error: cell.formulaError ?? null,
  };
}

function valuesFromArgument(context: FormulaContext, argument: string): FormulaResult[] {
  const trimmed = argument.trim();

  if (isCellRange(trimmed)) {
    return cellsInRange(context.tableData, trimmed).map((cell) =>
      readCellValue(context, cell.address ?? cellRef(cell.rowIndex, cell.columnIndex))
    );
  }

  if (isCellReference(trimmed)) {
    return [readCellValue(context, trimmed)];
  }

  return [evaluateFormula(trimmed, context)];
}

function evaluateFunction(
  name: string,
  argsText: string,
  context: FormulaContext
): FormulaResult {
  const fn = name.toUpperCase();
  if (!SUPPORTED_FUNCTIONS.has(fn)) return { value: null, error: "NAME" };

  const args = splitArguments(argsText);
  const results = args.flatMap((arg) => valuesFromArgument(context, arg));
  const firstError = results.find((result) => result.error)?.error ?? null;
  if (firstError) return { value: null, error: firstError };

  const rawValues = results.map((result) => result.value);
  const numbers = rawValues
    .map((value) => asNumber(value))
    .filter((value) => Number.isFinite(value));

  switch (fn) {
    case "SUM":
      return { value: numbers.reduce((total, value) => total + value, 0), error: null };
    case "AVERAGE":
    case "AVG":
      return {
        value: numbers.length
          ? numbers.reduce((total, value) => total + value, 0) / numbers.length
          : 0,
        error: null,
      };
    case "MIN":
      return { value: numbers.length ? Math.min(...numbers) : 0, error: null };
    case "MAX":
      return { value: numbers.length ? Math.max(...numbers) : 0, error: null };
    case "COUNT":
      return { value: numbers.length, error: null };
    case "COUNTA":
      return {
        value: rawValues.filter((value) => value !== null && value !== undefined && value !== "").length,
        error: null,
      };
    case "ABS":
      return { value: Math.abs(numbers[0] ?? 0), error: null };
    case "ROUND": {
      const value = numbers[0] ?? 0;
      const decimals = Math.max(0, Math.min(10, Math.round(numbers[1] ?? 0)));
      return { value: Number(value.toFixed(decimals)), error: null };
    }
    default:
      return { value: null, error: "NAME" };
  }
}

function tokenizeExpression(expression: string): { tokens: FormulaToken[]; error: StudioFormulaErrorKind | null } {
  const tokens: FormulaToken[] = [];
  let i = 0;

  while (i < expression.length) {
    const char = expression[i];

    if (/\s/.test(char)) {
      i += 1;
      continue;
    }

    if (/[+\-*/^]/.test(char)) {
      tokens.push({ kind: "operator", value: char });
      i += 1;
      continue;
    }

    if (/[()]/.test(char)) {
      tokens.push({ kind: "paren", value: char });
      i += 1;
      continue;
    }

    if (/\d|\./.test(char)) {
      let value = char;
      i += 1;

      while (i < expression.length && /[\d.]/.test(expression[i])) {
        value += expression[i];
        i += 1;
      }

      if (!Number.isFinite(Number(value))) return { tokens: [], error: "PARSE" };
      tokens.push({ kind: "number", value });
      continue;
    }

    return { tokens: [], error: "PARSE" };
  }

  return { tokens, error: null };
}

function precedence(operator: string) {
  if (operator === "^") return 4;
  if (operator === "*" || operator === "/") return 3;
  if (operator === "+" || operator === "-") return 2;
  return 0;
}

function toRpn(tokens: FormulaToken[]): { tokens: FormulaToken[]; error: StudioFormulaErrorKind | null } {
  const output: FormulaToken[] = [];
  const operators: FormulaToken[] = [];

  for (const token of tokens) {
    if (token.kind === "number") {
      output.push(token);
      continue;
    }

    if (token.kind === "operator") {
      const previous = output[output.length - 1];
      const isUnaryMinus = token.value === "-" && (!previous || previous.kind === "operator");
      if (isUnaryMinus) output.push({ kind: "number", value: "0" });

      while (operators.length) {
        const top = operators[operators.length - 1];
        if (top.value === "(" || precedence(top.value) < precedence(token.value)) break;
        output.push(operators.pop() as FormulaToken);
      }

      operators.push(token);
      continue;
    }

    if (token.value === "(") {
      operators.push(token);
      continue;
    }

    if (token.value === ")") {
      while (operators.length && operators[operators.length - 1].value !== "(") {
        output.push(operators.pop() as FormulaToken);
      }

      if (!operators.length) return { tokens: [], error: "PARSE" };
      operators.pop();
    }
  }

  while (operators.length) {
    const token = operators.pop() as FormulaToken;
    if (token.value === "(" || token.value === ")") return { tokens: [], error: "PARSE" };
    output.push(token);
  }

  return { tokens: output, error: null };
}

function evaluateRpn(tokens: FormulaToken[]): FormulaResult {
  const stack: number[] = [];

  for (const token of tokens) {
    if (token.kind === "number") {
      stack.push(Number(token.value));
      continue;
    }

    if (token.kind === "operator") {
      const right = stack.pop();
      const left = stack.pop();
      if (left === undefined || right === undefined) return { value: null, error: "PARSE" };

      switch (token.value) {
        case "+":
          stack.push(left + right);
          break;
        case "-":
          stack.push(left - right);
          break;
        case "*":
          stack.push(left * right);
          break;
        case "/":
          if (right === 0) return { value: null, error: "DIV0" };
          stack.push(left / right);
          break;
        case "^":
          stack.push(left ** right);
          break;
        default:
          return { value: null, error: "PARSE" };
      }
    }
  }

  if (stack.length !== 1 || !Number.isFinite(stack[0])) return { value: null, error: "NUM" };
  return { value: stack[0], error: null };
}

function replaceReferences(expression: string, context: FormulaContext): { expression: string; error: StudioFormulaErrorKind | null } {
  let error: StudioFormulaErrorKind | null = null;

  const next = expression.replace(/\b[A-Z]+\d+\b/gi, (match) => {
    const result = readCellValue(context, match);
    if (result.error) {
      error = result.error;
      return "0";
    }

    return String(asNumber(result.value));
  });

  return { expression: next, error };
}

/**
 * Returns all cell references used in one formula.
 */
export function getFormulaReferences(formula: string) {
  const normalized = cleanFormula(formula).toUpperCase();
  const refs = new Set<string>();

  normalized.replace(/\b[A-Z]+\d+:[A-Z]+\d+\b/g, (range) => {
    const [start, end] = range.split(":");
    const parsedStart = parseCellAddress(start);
    const parsedEnd = parseCellAddress(end);
    if (!parsedStart || !parsedEnd) return range;

    for (
      let rowIndex = Math.min(parsedStart.rowIndex, parsedEnd.rowIndex);
      rowIndex <= Math.max(parsedStart.rowIndex, parsedEnd.rowIndex);
      rowIndex += 1
    ) {
      for (
        let columnIndex = Math.min(parsedStart.columnIndex, parsedEnd.columnIndex);
        columnIndex <= Math.max(parsedStart.columnIndex, parsedEnd.columnIndex);
        columnIndex += 1
      ) {
        refs.add(cellRef(rowIndex, columnIndex));
      }
    }

    return range;
  });

  normalized.replace(/\b[A-Z]+\d+\b/g, (ref) => {
    refs.add(ref);
    return ref;
  });

  return Array.from(refs);
}

/**
 * Evaluates a single formula against tableData.
 */
export function evaluateFormula(formula: string, context: FormulaContext): FormulaResult {
  const expression = cleanFormula(formula);
  if (!expression) return { value: null, error: null };

  const functionMatch = expression.match(/^([A-Z][A-Z0-9_]*)\((.*)\)$/i);
  if (functionMatch) {
    return evaluateFunction(functionMatch[1], functionMatch[2], context);
  }

  if (isCellReference(expression)) return readCellValue(context, expression);

  const replaced = replaceReferences(expression, context);
  if (replaced.error) return { value: null, error: replaced.error };

  const tokenized = tokenizeExpression(replaced.expression);
  if (tokenized.error) return { value: null, error: tokenized.error };

  const rpn = toRpn(tokenized.tokens);
  if (rpn.error) return { value: null, error: rpn.error };

  return evaluateRpn(rpn.tokens);
}

/**
 * Recalculates all formula cells in one StudioTableData object.
 */
export function recalculateTableData<T extends StudioTableData>(data: T): T {
  const next = JSON.parse(JSON.stringify(data)) as T;
  next.cells = next.cells.map((cell) => {
    if (!cell.formula) {
      const value = (cell.rawValue ?? cell.value ?? null) as FormulaPrimitive;
      return {
        ...cell,
        address: cell.address ?? cellRef(cell.rowIndex, cell.columnIndex),
        calculatedValue: value,
        valueKind: valueKindFor(value),
        formulaError: null,
      };
    }

    const address = cell.address ?? cellRef(cell.rowIndex, cell.columnIndex);
    const result = evaluateFormula(cell.formula, {
      tableData: next,
      currentCell: address,
      visited: new Set([address.toUpperCase()]),
    });

    return {
      ...cell,
      address,
      calculatedValue: result.value,
      value: result.value,
      valueKind: result.error ? "error" : valueKindFor(result.value),
      formulaError: result.error,
    };
  });

  return next;
}

/**
 * Sets a formula on a table object cell and recalculates the object.
 */
export async function setTableCellFormula(
  objectId: string,
  address: string,
  formula: string | null
) {
  const before = await studioDb.canvasObjects.get(objectId);
  if (!before || before.isDeleted || !before.tableData) return null;

  const parsed = parseCellAddress(address);
  if (!parsed) return null;

  const tableData: StudioTableData = JSON.parse(JSON.stringify(before.tableData)) as StudioTableData;
  const target = getTableCell(tableData, parsed.rowIndex, parsed.columnIndex);
  if (!target) return null;

  target.formula = formula ? (formula.trim().startsWith("=") ? formula.trim() : `=${formula.trim()}`) : null;
  target.rawValue = target.formula ? target.rawValue ?? null : target.value ?? null;

  const recalculated = recalculateTableData(tableData);
  const next = {
    ...before,
    tableData: recalculated,
    updatedAt: Date.now(),
  };

  await studioDb.canvasObjects.put(next);
  await touchProject(next.projectId);

  await addHistory({
    projectId: next.projectId,
    sceneId: next.sceneId,
    objectId: next.localId,
    operation: "update",
    label: `Updated formula ${address.toUpperCase()}`,
    before,
    after: next,
  });

  return next;
}

/**
 * Recalculates one table or spreadsheet canvas object.
 */
export async function recalculateObjectFormulas(objectId: string) {
  const before = await studioDb.canvasObjects.get(objectId);
  if (!before || before.isDeleted) return null;

  if (before.tableData) {
    const next = {
      ...before,
      tableData: recalculateTableData(before.tableData),
      updatedAt: Date.now(),
    };

    await studioDb.canvasObjects.put(next);
    await touchProject(next.projectId);
    return next;
  }

  if (before.workbookData) {
    const nextWorkbook = recalculateWorkbookData(before.workbookData);
    const next = {
      ...before,
      workbookData: nextWorkbook,
      updatedAt: Date.now(),
    };

    await studioDb.canvasObjects.put(next);
    await touchProject(next.projectId);
    return next;
  }

  return before;
}

/**
 * Recalculates formulas inside every sheet of a workbook.
 */
export function recalculateWorkbookData(workbookData: StudioWorkbookData): StudioWorkbookData {
  return {
    ...workbookData,
    sheets: workbookData.sheets.map((sheet) => ({
      ...sheet,
      data: recalculateTableData(sheet.data),
    })),
  };
}

/**
 * Evaluates a formula against the active workbook sheet.
 */
export function evaluateWorkbookFormula(
  formula: string,
  workbookData: StudioWorkbookData,
  sheetId?: string | null,
  currentCell?: string | null
) {
  const sheet =
    workbookData.sheets.find((item) => item.id === sheetId) ?? activeSheet(workbookData);

  if (!sheet) return { value: null, error: "REF" as StudioFormulaErrorKind };

  return evaluateFormula(formula, {
    tableData: sheet.data,
    workbookData,
    sheetId: sheet.id,
    currentCell,
  });
}

/**
 * Returns a display-ready cell value.
 */
export function displayCellValue(cell: StudioTableCell) {
  if (cell.formulaError) return `#${cell.formulaError}!`;
  return cell.calculatedValue ?? cell.value ?? cell.rawValue ?? "";
}

/**
 * Checks whether a cell contains a formula.
 */
export function isFormulaCell(cell: StudioTableCell) {
  return Boolean(cell.formula?.trim());
}

/**
 * Normalizes user-entered formula text.
 */
export function normalizeFormulaInput(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.startsWith("=") ? trimmed : `=${trimmed}`;
}
