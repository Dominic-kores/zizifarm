// Must match BULK_LIMIT in server/src/routes/animals.js.
export const BULK_LIMIT = 200;

// Sequential tags such as SHP-001 … SHP-100. Numbers are zero-padded to
// the width of the largest one so the tags sort correctly.
export function generateTags(prefix, start, count) {
  const width = String(start + count - 1).length;

  return Array.from(
    { length: count },
    (_, index) =>
      `${prefix}${String(start + index).padStart(width, "0")}`
  );
}

// ==========================================
// CSV IMPORT
// ==========================================

// Header names farmers commonly use, compared after lowercasing and
// dropping spaces and punctuation ("Ear Tag" → "eartag").
const HEADERS = {
  tag: ["tag", "tags", "tagno", "tagnumber", "eartag", "code",
    "animalcode", "tagcode", "id", "animalid"],
  name: ["name", "animalname"],
  breed: ["breed"],
  sex: ["sex", "gender"],
  purpose: ["purpose", "farmingpurpose"],
  dateOfBirth: ["dob", "dateofbirth", "birthdate", "born", "birthday"],
};

const SEXES = {
  m: "MALE", male: "MALE",
  f: "FEMALE", female: "FEMALE",
  u: "UNKNOWN", unknown: "UNKNOWN",
};

const normalise = (value) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

// Excel saves with ";" in many locales; use whichever separator the
// header line contains most.
function detectSeparator(text) {
  const line = text.slice(0, text.indexOf("\n") >>> 0);

  return [",", ";", "\t"].reduce((best, separator) =>
    line.split(separator).length > line.split(best).length
      ? separator
      : best
  );
}

// Minimal RFC 4180 parser: quoted fields, "" escapes, CRLF line ends.
export function parseCsv(text) {
  text = text.replace(/^\uFEFF/, "");

  const separator = detectSeparator(text);
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];

    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === separator) {
      row.push(field);
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
  }

  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }

  return rows.map((cells) => cells.map((cell) => cell.trim()));
}

// YYYY-MM-DD, or DD/MM/YYYY as dates are written in Kenya.
function parseDate(value) {
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  let year, month, day;

  if (match) {
    [, year, month, day] = match.map(Number);
  } else if ((match = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) {
    [, day, month, year] = match.map(Number);
  } else {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));

  // Rejects impossible dates such as 31/02/2024.
  if (date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    return null;
  }

  return date.toISOString().slice(0, 10);
}

// Turns a CSV of animals into rows for the bulk endpoint. A file
// with one column and no recognised header is read as a list of tags.
// Blank optional cells are left out so the batch defaults apply.
export function readAnimalCsv(text, species, allowedPurposes) {
  const table = parseCsv(text)
    .filter((cells) => cells.some(Boolean));

  if (!table.length) {
    return { animals: [], errors: ["The file is empty"] };
  }

  const header = table[0].map(normalise);
  const columns = {};

  for (const [key, names] of Object.entries(HEADERS)) {
    const index = header.findIndex((cell) => names.includes(cell));
    if (index !== -1) columns[key] = index;
  }

  let body = table.slice(1);
  let firstLine = 2;

  if (columns.tag === undefined) {
    if (table[0].length > 1) {
      return {
        animals: [],
        errors: [
          "No tag column found. Name one column \"tag\" (or \"code\").",
        ],
      };
    }

    columns.tag = 0;
    body = table;
    firstLine = 1;
  }

  if (body.length > BULK_LIMIT) {
    return {
      animals: [],
      errors: [
        `The file has ${body.length} animals; the limit is ${BULK_LIMIT}. Split it into smaller files.`,
      ],
    };
  }

  const today = new Date().toISOString().slice(0, 10);
  const seen = new Map();
  const animals = [];
  const errors = [];

  body.forEach((cells, index) => {
    const line = firstLine + index;
    const cell = (key) =>
      columns[key] === undefined ? "" : cells[columns[key]] ?? "";

    const animal = { line, tag: cell("tag") };
    const problems = [];

    if (!animal.tag) problems.push("missing tag");
    else if (animal.tag.length > 100) problems.push("tag is too long");
    else if (seen.has(animal.tag)) {
      problems.push(`tag repeats line ${seen.get(animal.tag)}`);
    } else {
      seen.set(animal.tag, line);
    }

    for (const key of ["name", "breed"]) {
      const value = cell(key);
      if (value.length > 100) problems.push(`${key} is too long`);
      else if (value) animal[key] = value;
    }

    const sex = cell("sex");
    if (sex) {
      if (SEXES[sex.toLowerCase()]) animal.sex = SEXES[sex.toLowerCase()];
      else problems.push(`unknown sex "${sex}"`);
    }

    const purpose = cell("purpose");
    if (purpose) {
      const value = purpose.toUpperCase().replace(/[\s-]+/g, "_");
      if (allowedPurposes.includes(value)) animal.purpose = value;
      else problems.push(`"${purpose}" is not a ${species.toLowerCase()} purpose`);
    }

    const born = cell("dateOfBirth");
    if (born) {
      const date = parseDate(born);
      if (!date) problems.push(`unreadable date "${born}"`);
      else if (date > today) problems.push("birth date is in the future");
      else animal.dateOfBirth = date;
    }

    if (problems.length) {
      errors.push(`Line ${line}: ${problems.join(", ")}`);
    } else {
      animals.push(animal);
    }
  });

  return { animals, errors };
}

export const CSV_TEMPLATE =
  "tag,name,breed,sex,purpose,date_of_birth\n" +
  "KE-001,Daisy,Friesian,female,dairy,2024-03-15\n" +
  "KE-002,,,,,\n";
