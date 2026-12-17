import { describe, it, expect } from "vitest";

import { generateTags, parseCsv, readAnimalCsv } from "../utils/bulk.js";

describe("generateTags", () => {
  it("pads numbers to the width of the largest tag", () => {
    const tags = generateTags("SHP-", 1, 100);

    expect(tags).toHaveLength(100);
    expect(tags[0]).toBe("SHP-001");
    expect(tags[99]).toBe("SHP-100");
  });

  it("continues from a later starting number", () => {
    expect(generateTags("EWE", 98, 3))
      .toEqual(["EWE098", "EWE099", "EWE100"]);
  });
});

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, CRLF and a BOM", () => {
    expect(parseCsv('﻿tag,name\r\n"A,1","Big ""Red"""\r\n'))
      .toEqual([["tag", "name"], ["A,1", 'Big "Red"']]);
  });

  it("detects semicolon-separated files from Excel", () => {
    expect(parseCsv("tag;breed\nX1;Boran"))
      .toEqual([["tag", "breed"], ["X1", "Boran"]]);
  });
});

describe("readAnimalCsv", () => {
  const dairy = ["DAIRY", "MEAT", "BREEDING", "MIXED", "OTHER"];

  it("maps headers, aliases and values", () => {
    const csv = [
      "Ear Tag,Name,Breed,Gender,Purpose,DOB",
      "KE-1,Daisy,Friesian,F,dairy,15/03/2024",
      "KE-2,,,,,",
    ].join("\n");

    const { animals, errors } = readAnimalCsv(csv, "CATTLE", dairy);

    expect(errors).toEqual([]);
    expect(animals).toEqual([
      {
        line: 2, tag: "KE-1", name: "Daisy", breed: "Friesian",
        sex: "FEMALE", purpose: "DAIRY", dateOfBirth: "2024-03-15",
      },
      { line: 3, tag: "KE-2" },
    ]);
  });

  it("reads a single column with no header as a list of tags", () => {
    const { animals } = readAnimalCsv("A1\nA2\n\nA3\n", "GOAT", dairy);

    expect(animals.map((animal) => animal.tag)).toEqual(["A1", "A2", "A3"]);
  });

  it("reports every bad row with its line number", () => {
    const csv = [
      "code,sex,purpose,date of birth",
      "C1,male,wool,2020-01-01",
      "C1,x,,",
      ",female,,31/02/2023",
    ].join("\n");

    const { errors } = readAnimalCsv(csv, "CATTLE", dairy);

    expect(errors).toEqual([
      'Line 2: "wool" is not a cattle purpose',
      'Line 3: tag repeats line 2, unknown sex "x"',
      'Line 4: missing tag, unreadable date "31/02/2023"',
    ]);
  });

  it("requires a tag column when there are several columns", () => {
    expect(readAnimalCsv("name,breed\nA,B", "CATTLE", dairy).errors[0])
      .toMatch(/No tag column/);
  });
});
