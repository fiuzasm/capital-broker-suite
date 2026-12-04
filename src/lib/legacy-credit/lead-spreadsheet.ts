import type JSZip from "jszip";

const aliases = {
  client_name: ["cliente", "nome", "nome_completo", "client_name", "name"],
  client_type: ["tipo", "tipo_cliente", "client_type"],
  phone: ["telefone", "whatsapp", "phone", "celular", "contato"],
  email: ["email", "e_mail", "mail"],
  city: ["cidade", "city", "municipio"],
  broker: ["corretor", "responsavel", "broker"],
  property_value: ["valor_imovel", "imovel", "property_value"],
  desired_credit: ["credito", "credito_desejado", "desired_credit"],
  monthly_income: ["renda", "renda_mensal", "monthly_income"],
  internal_notes: ["observacoes", "observacao", "notes", "nota", "comentario", "comentarios"],
};

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

export function readLeadCsv(text: string): string[][] {
  const first = text.trimStart().split(/\r?\n/, 1)[0];
  const delimiter = first.includes(";") ? ";" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') {
        field += ch;
        i++;
      } else quoted = !quoted;
    } else if (!quoted && ch === delimiter) {
      row.push(field);
      field = "";
    } else if (!quoted && (ch === "\n" || ch === "\r")) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      rows.push([...row, field]);
      row = [];
      field = "";
    } else field += ch;
  }
  if (quoted) throw new Error("Aspas sem fechamento no CSV.");
  return [...rows, [...row, field]];
}

async function xml(zip: JSZip, path: string): Promise<Document | null> {
  const file = zip.file(path);
  if (!file) return null;
  const text = await new Promise<string>((resolve, reject) => {
    // JSZip exposes its bounded streaming reader at runtime. Its object type omits this method.
    type ZipStream = {
      on(event: "data", listener: (chunk: Uint8Array) => void): ZipStream;
      on(event: "error", listener: (error: Error) => void): ZipStream;
      on(event: "end", listener: () => void): ZipStream;
      pause(): ZipStream;
      resume(): ZipStream;
    };
    const stream = (
      file as typeof file & { internalStream(type: "uint8array"): ZipStream }
    ).internalStream("uint8array");
    const decoder = new TextDecoder("utf-8");
    let bytes = 0;
    let result = "";
    stream
      .on("data", (chunk: Uint8Array) => {
        bytes += chunk.byteLength;
        if (bytes > 2_000_000) {
          stream.pause();
          reject(new Error("Conteúdo da planilha excede o limite."));
          return;
        }
        result += decoder.decode(chunk, { stream: true });
      })
      .on("error", reject)
      .on("end", () => resolve(result + decoder.decode()))
      .resume();
  });
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.doctype || doc.getElementsByTagName("parsererror").length) {
    throw new Error("XML da planilha inválido.");
  }
  return doc;
}

async function readLeadXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const { default: JSZip } = await import("jszip");
  const zip = await JSZip.loadAsync(buffer);
  const workbook = await xml(zip, "xl/workbook.xml");
  const links = await xml(zip, "xl/_rels/workbook.xml.rels");
  const relId = workbook?.getElementsByTagName("sheet")[0]?.getAttribute("r:id");
  const target = Array.from(links?.getElementsByTagName("Relationship") ?? [])
    .find((rel) => relId && rel.getAttribute("Id") === relId)
    ?.getAttribute("Target");
  const path = target?.replace(/^\//, "") ?? "worksheets/sheet1.xml";
  const relative = path.startsWith("xl/") ? path : "xl/" + path;
  if (!/^xl\/worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(relative)) {
    throw new Error("A primeira aba tem um caminho inválido.");
  }
  const sheet = await xml(zip, relative);
  if (!sheet) throw new Error("Primeira aba do XLSX indisponível.");
  const shared = await xml(zip, "xl/sharedStrings.xml");
  const strings = Array.from(shared?.getElementsByTagName("si") ?? []).map((entry) =>
    Array.from(entry.getElementsByTagName("t"))
      .map((part) => part.textContent)
      .join(""),
  );
  const rows = Array.from(sheet.getElementsByTagName("row"));
  if (rows.length > 1000) throw new Error("Reduza a planilha para até 500 registros por lote.");
  return rows.map((row) => {
    const values: string[] = [];
    Array.from(row.getElementsByTagName("c")).forEach((cell, index) => {
      const letters = cell.getAttribute("r")?.match(/^[A-Z]{1,3}/)?.[0];
      const column = letters
        ? [...letters].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1
        : index;
      if (column >= 80) throw new Error("A planilha excede 80 colunas.");
      const type = cell.getAttribute("t");
      const raw = cell.getElementsByTagName("v")[0]?.textContent ?? "";
      values[column] =
        type === "inlineStr"
          ? Array.from(cell.getElementsByTagName("t"))
              .map((part) => part.textContent)
              .join("")
          : type === "s"
            ? (strings[Number(raw)] ?? "")
            : raw;
    });
    return values;
  });
}

export function mapLeadSheet(matrix: string[][]) {
  const names = new Map<string, string>();
  for (const [key, variants] of Object.entries(aliases))
    variants.forEach((header) => names.set(header, key));
  const headerIndex = matrix.findIndex((row) =>
    row.some((cell) => names.get(normalize(cell)) === "client_name"),
  );
  if (headerIndex < 0) throw new Error("Inclua uma coluna Cliente ou Nome completo.");
  const header = matrix[headerIndex];
  const fields = header.map((cell) => names.get(normalize(cell)));
  const known = fields.filter(Boolean);
  if (new Set(known).size !== known.length)
    throw new Error("Há colunas repetidas para o mesmo campo.");
  const lines: number[] = [];
  const records: Record<string, string>[] = [];
  matrix.slice(headerIndex + 1).forEach((row, index) => {
    if (!row.some((cell) => cell.trim())) return;
    const item: Record<string, string> = {};
    fields.forEach((key, column) => {
      if (!key) return;
      const value = row[column]?.trim() ?? "";
      if (["property_value", "desired_credit", "monthly_income"].includes(key) && value) {
        const amount = value.replace(/^R\$\s*/, "");
        if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(amount)) {
          item[key] = amount.replace(/\./g, "").replace(",", ".");
        } else {
          item[key] = /^\d+,\d{1,2}$/.test(amount) ? amount.replace(",", ".") : amount;
        }
      } else item[key] = key === "client_type" ? value.toUpperCase() : value;
    });
    records.push(item);
    lines.push(headerIndex + index + 2);
  });
  if (records.length < 1 || records.length > 500)
    throw new Error("Importe entre 1 e 500 registros por lote.");
  return {
    records,
    lines,
    ignored: header.filter((cell, index) => !!cell.trim() && !fields[index]),
  };
}

export async function parseLeadSpreadsheet(file: File) {
  if (file.size > 1_000_000) throw new Error("O arquivo deve ter até 1 MB.");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return mapLeadSheet(readLeadCsv(await file.text()));
  if (name.endsWith(".xlsx")) return mapLeadSheet(await readLeadXlsx(await file.arrayBuffer()));
  throw new Error("Selecione um arquivo CSV ou XLSX.");
}
