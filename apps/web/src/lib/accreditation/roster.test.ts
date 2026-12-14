import { describe, expect, it } from "vitest";
import { parseCsv, readRoster, toCsv, withEscrowRecords } from "./roster";

describe("CSV", () => {
  it("reads quoted fields, doubled quotes, CRLF and a byte-order mark", () => {
    const text = '\uFEFFfull_name,phone\r\n"Okafor, Ada","0803 ""home"""\r\n\r\nBola,0805\n';
    expect(parseCsv(text)).toEqual([
      ["full_name", "phone"],
      ["Okafor, Ada", '0803 "home"'],
      ["Bola", "0805"],
    ]);
  });

  it("round-trips through toCsv", () => {
    const rows = [
      ["a", "b,c"],
      ['say "hi"', "line\nbreak"],
    ];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });
});

describe("roster", () => {
  it("needs full_name and phone columns, in any case or spacing", () => {
    expect(readRoster("name,phone\nAda,0803")).toBe("columns");
    expect(readRoster("Full Name,Phone\n")).toBe("empty");
    const roster = readRoster("Full Name,Phone,Organisation\nAda Obi,0803,Yiaga\n,0805,X");
    expect(roster).toMatchObject({
      rows: [{ line: 2, fullName: "Ada Obi", phone: "0803", organisation: "Yiaga" }, { line: 3 }],
      incomplete: [3],
    });
  });

  it("writes the file back with an escrow_record column, keeping other columns", () => {
    const roster = readRoster("Full Name,Phone,LGA\nAda,0803,Ikeja\nBola,0805,Epe");
    if (typeof roster === "string") throw new Error(roster);
    const out = withEscrowRecords(roster, new Map([[2, "e-1"]]));
    expect(parseCsv(out)).toEqual([
      ["Full Name", "Phone", "LGA", "escrow_record"],
      ["Ada", "0803", "Ikeja", "e-1"],
      ["Bola", "0805", "Epe", ""],
    ]);
    // Reading it back finds the record, so the desk can deploy from it.
    const again = readRoster(out);
    expect(typeof again !== "string" && again.rows[0]?.escrowRecord).toBe("e-1");
  });
});
