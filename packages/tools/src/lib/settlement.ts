/** jisong_cloud의 n빵 정산을 옮겨 옴. tests/fixtures/jcloud-parity.json으로 확인한다. */

import { splitlines } from "./textCleaner.ts";

export type SettlementResult = {
  summary_rows: Array<Record<string, string | number>>;
  transfer_rows: Array<Record<string, string | number>>;
  errors: string[];
};

function uniqueNames(raw: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const part of splitlines(raw.replace(/,/g, "\n"))) {
    const name = part.trim();
    if (!name || seen.has(name)) continue;
    out.push(name);
    seen.add(name);
  }
  return out;
}

export function parseParticipants(rawValue: unknown, people: string[]): string[] {
  const value = String(rawValue || "").trim();
  if (!value || value === "전체") {
    return people.slice();
  }
  return uniqueNames(value);
}

/** int(str(value).replace(",", "").strip()), positive only. */
export function coerceAmount(value: unknown): number | null {
  if (value === null || value === undefined || typeof value === "boolean") {
    return null;
  }
  const text = String(value).replace(/,/g, "").trim();
  if (!/^[+-]?\d+(_\d+)*$/.test(text)) {
    return null;
  }
  const amount = Number(text.replace(/_/g, ""));
  return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

function splitEvenly(amount: number, participants: string[]): Map<string, number> {
  const base = Math.floor(amount / participants.length);
  const remainder = amount % participants.length;
  const shares = new Map<string, number>();
  participants.forEach((person, index) => {
    shares.set(person, (shares.get(person) ?? 0) + base + (index < remainder ? 1 : 0));
  });
  return shares;
}

function pick(row: Record<string, unknown>, primary: string, fallback: string): unknown {
  return primary in row ? row[primary] : row[fallback];
}

export function calculateSettlement(people: string[], expenseRows: Array<Record<string, unknown>>): SettlementResult {
  const errors: string[] = [];
  if (!people.length) {
    return { summary_rows: [], transfer_rows: [], errors: ["사람 목록을 먼저 입력해주세요."] };
  }
  const paid = new Map(people.map((person) => [person, 0]));
  const owed = new Map(people.map((person) => [person, 0]));

  expenseRows.forEach((row, index) => {
    const rowIndex = index + 1;
    const title = String(pick(row, "항목", "내용") || "").trim();
    const payer = String(pick(row, "돈낸사람", "결제자") || "").trim();
    const rawAmount = pick(row, "비용", "금액");
    const rawParticipants = String(pick(row, "n빵할사람", "참여자") || "").trim();
    const amount = coerceAmount(rawAmount);
    const participants = parseParticipants(rawParticipants, people);

    if (!title && !payer && amount === null && !rawParticipants) return;
    if (!payer) {
      errors.push(`${rowIndex}행 돈낸사람은 꼭 입력해야 합니다.`);
      return;
    }
    if (!paid.has(payer)) {
      errors.push(`${rowIndex}행 돈낸사람이 사람 목록에 없습니다: ${payer}`);
      return;
    }
    if (amount === null) {
      errors.push(`${rowIndex}행 비용은 1원 이상의 정수여야 합니다.`);
      return;
    }
    const unknown = participants.filter((person) => !paid.has(person));
    if (unknown.length) {
      errors.push(`${rowIndex}행 n빵할사람이 사람 목록에 없습니다: ${unknown.join(", ")}`);
      return;
    }
    paid.set(payer, (paid.get(payer) ?? 0) + amount);
    for (const [person, share] of splitEvenly(amount, participants)) {
      owed.set(person, (owed.get(person) ?? 0) + share);
    }
  });

  const balances = new Map(people.map((person) => [person, (paid.get(person) ?? 0) - (owed.get(person) ?? 0)]));
  const debtors: Array<[string, number]> = [];
  const creditors: Array<[string, number]> = [];
  for (const [person, amount] of balances) {
    if (amount < 0) debtors.push([person, -amount]);
    if (amount > 0) creditors.push([person, amount]);
  }
  debtors.sort((a, b) => b[1] - a[1]);
  creditors.sort((a, b) => b[1] - a[1]);

  const transfers: Array<Record<string, string | number>> = [];
  let d = 0;
  let c = 0;
  while (d < debtors.length && c < creditors.length) {
    const amount = Math.min(debtors[d][1], creditors[c][1]);
    if (amount > 0) {
      transfers.push({ "보내는 사람": debtors[d][0], "받는 사람": creditors[c][0], "금액": amount });
    }
    debtors[d][1] -= amount;
    creditors[c][1] -= amount;
    if (debtors[d][1] === 0) d += 1;
    if (creditors[c][1] === 0) c += 1;
  }

  return {
    summary_rows: people.map((person) => ({
      "사람": person,
      "낸 금액": paid.get(person) ?? 0,
      "부담 금액": owed.get(person) ?? 0,
      "잔액": balances.get(person) ?? 0,
    })),
    transfer_rows: transfers,
    errors,
  };
}
