import { Inflate, strFromU8 } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { Chapter } from "./models";

// Independent of the metadata validator: never trust ZIP size declarations alone.
const MAX_ARCHIVE_BYTES = 100 * 1024 * 1024;
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;
const MAX_TOTAL_BYTES = 128 * 1024 * 1024;
const MAX_ENTRIES = 10_000;
const INFLATE_CHUNK_BYTES = 1024;

type XmlNode = Record<string, unknown>;
type ZipEntry = {
  name: string;
  offset: number;
  compressedSize: number;
  originalSize: number;
  compression: number;
  crc: number;
};

function invalidZip(): never {
  throw new Error("Archive ZIP EPUB invalide, corrompue ou tronquée.");
}

function unsafePath(): never {
  throw new Error("Référence EPUB interdite : chemin externe ou sortant de l’archive.");
}

function checkPath(value: string): void {
  if (!value || /[\\\u0000-\u001f\u007f]/.test(value) || value.startsWith("/") || /^[a-z][a-z\d+.-]*:/i.test(value)) {
    unsafePath();
  }
}

/** Resolve URI paths within the ZIP root; ../ is valid inside that root. */
function resolvePath(base: string, reference: string): string {
  let path: string;
  try {
    path = decodeURIComponent(reference.split(/[?#]/, 1)[0]);
  } catch {
    unsafePath();
  }
  checkPath(path);
  const parts = base ? base.split("/").slice(0, -1) : [];
  for (const part of path.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) unsafePath();
      parts.pop();
    } else {
      parts.push(part);
    }
  }
  if (!parts.length) unsafePath();
  return parts.join("/");
}

function archivePath(name: string): string {
  checkPath(name);
  // ZIP entry names are not URIs. Also reject URI-encoded traversal aliases.
  let decoded: string;
  try {
    decoded = decodeURIComponent(name);
  } catch {
    decoded = name;
  }
  checkPath(decoded);
  if (name.split("/").includes("..") || decoded.split("/").includes("..")) unsafePath();
  return name.split("/").filter((part) => part && part !== ".").join("/");
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** Validate central/local headers before inflating anything. No filesystem APIs. */
function openArchive(bytes: Uint8Array): (name: string) => Uint8Array | undefined {
  if (bytes.byteLength > MAX_ARCHIVE_BYTES) throw new Error("Le fichier EPUB dépasse la limite de 100 Mio.");
  if (bytes.byteLength < 22) invalidZip();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = (at: number) => view.getUint16(at, true);
  const u32 = (at: number) => view.getUint32(at, true);
  let end = bytes.length - 22;
  const minimum = Math.max(0, end - 65535);
  while (end >= minimum && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < minimum) invalidZip();
  const count = u16(end + 10);
  const centralSize = u32(end + 12);
  const centralOffset = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count) invalidZip();
  if (count === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) {
    throw new Error("Les archives EPUB ZIP64 ne sont pas prises en charge.");
  }
  if (count > MAX_ENTRIES) throw new Error("Archive EPUB trop volumineuse : trop d’entrées ZIP.");
  if (centralOffset + centralSize !== end) invalidZip();
  const entries = new Map<string, ZipEntry>();
  const ranges: { start: number; end: number }[] = [];
  let cursor = centralOffset;
  let declaredTotal = 0;
  for (let index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) invalidZip();
    const flags = u16(cursor + 8);
    const compression = u16(cursor + 10);
    const crc = u32(cursor + 16);
    const compressedSize = u32(cursor + 20);
    const originalSize = u32(cursor + 24);
    const nameLength = u16(cursor + 28);
    const next = cursor + 46 + nameLength + u16(cursor + 30) + u16(cursor + 32);
    const local = u32(cursor + 42);
    if (next > end || u16(cursor + 34) || local + 30 > centralOffset || compressedSize === 0xffffffff || originalSize === 0xffffffff) invalidZip();
    if (flags & 1) throw new Error("Les fichiers EPUB chiffrés ne sont pas pris en charge.");
    if (compression !== 0 && compression !== 8) throw new Error("Méthode de compression ZIP EPUB non prise en charge.");
    if (originalSize > MAX_ENTRY_BYTES) throw new Error("Archive EPUB trop volumineuse : une entrée dépasse 16 Mio décompressés.");
    declaredTotal += originalSize;
    if (declaredTotal > MAX_TOTAL_BYTES) throw new Error("Archive EPUB trop volumineuse : le total décompressé dépasse 128 Mio.");
    const rawName = strFromU8(bytes.subarray(cursor + 46, cursor + 46 + nameLength), !(flags & 0x800));
    const name = archivePath(rawName);
    if (!name || entries.has(name)) invalidZip();
    if (u32(local) !== 0x04034b50 || u16(local + 6) !== flags || u16(local + 8) !== compression) invalidZip();
    const localNameLength = u16(local + 26);
    const offset = local + 30 + localNameLength + u16(local + 28);
    if (offset + compressedSize > centralOffset) invalidZip();
    const localName = strFromU8(bytes.subarray(local + 30, local + 30 + localNameLength), !(flags & 0x800));
    if (localName !== rawName) invalidZip();
    if (!(flags & 8) && (u32(local + 14) !== crc || u32(local + 18) !== compressedSize || u32(local + 22) !== originalSize)) invalidZip();
    if (compression === 0 && compressedSize !== originalSize) invalidZip();
    ranges.push({ start: local, end: offset + compressedSize });
    entries.set(name, { name, offset, compressedSize, originalSize, compression, crc });
    cursor = next;
  }
  if (cursor !== end) invalidZip();
  ranges.sort((a, b) => a.start - b.start);
  for (let index = 1; index < ranges.length; index++) {
    if (ranges[index].start < ranges[index - 1].end) invalidZip();
  }
  let actualTotal = 0;
  const cache = new Map<string, Uint8Array>();
  return (name) => {
    const cached = cache.get(name);
    if (cached) return cached;
    const entry = entries.get(name);
    if (!entry) return undefined;
    const compressed = bytes.subarray(entry.offset, entry.offset + entry.compressedSize);
    let output: Uint8Array;
    if (entry.compression === 0) {
      output = compressed;
      actualTotal += output.length;
    } else {
      const chunks: Uint8Array[] = [];
      let size = 0;
      const inflater = new Inflate((chunk) => {
        size += chunk.length;
        actualTotal += chunk.length;
        // Enforce ACTUAL sizes, even when a malicious ZIP understates them.
        if (size > MAX_ENTRY_BYTES) throw new Error("Archive EPUB trop volumineuse : une entrée dépasse 16 Mio décompressés.");
        if (actualTotal > MAX_TOTAL_BYTES) throw new Error("Archive EPUB trop volumineuse : le total décompressé dépasse 128 Mio.");
        if (size > entry.originalSize) invalidZip();
        chunks.push(chunk);
      });
      try {
        if (!compressed.length) invalidZip();
        for (let at = 0; at < compressed.length; at += INFLATE_CHUNK_BYTES) {
          inflater.push(compressed.subarray(at, at + INFLATE_CHUNK_BYTES), at + INFLATE_CHUNK_BYTES >= compressed.length);
        }
      } catch (error) {
        if (error instanceof Error && /^(Archive EPUB|Archive ZIP EPUB)/.test(error.message)) throw error;
        invalidZip();
      }
      if (size !== entry.originalSize) invalidZip();
      output = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) {
        output.set(chunk, at);
        at += chunk.length;
      }
    }
    if (actualTotal > MAX_TOTAL_BYTES) throw new Error("Archive EPUB trop volumineuse : le total décompressé dépasse 128 Mio.");
    if (crc32(output) !== entry.crc) invalidZip();
    cache.set(name, output);
    return output;
  };
}

const ENTITIES: Readonly<Record<string, string>> = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0",
  ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", bull: "•", middot: "·",
  copy: "©", reg: "®", trade: "™", euro: "€", pound: "£", yen: "¥",
  ensp: "\u2002", emsp: "\u2003", thinsp: "\u2009",
  eacute: "é", Eacute: "É", egrave: "è", Egrave: "È", ecirc: "ê", Ecirc: "Ê",
  agrave: "à", Agrave: "À", acirc: "â", Acirc: "Â", ugrave: "ù", Ugrave: "Ù",
  ucirc: "û", Ucirc: "Û", icirc: "î", Icirc: "Î", iuml: "ï", Iuml: "Ï",
  ocirc: "ô", Ocirc: "Ô", ccedil: "ç", Ccedil: "Ç", auml: "ä", ouml: "ö", uuml: "ü",
  oelig: "œ", OElig: "Œ", aelig: "æ", AElig: "Æ",
};

/** One pass only: no recursive entities, DTD expansion, URL loading or evaluation. */
function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]+);/gi, (match, entity: string) => {
    if (!entity.startsWith("#")) return Object.prototype.hasOwnProperty.call(ENTITIES, entity) ? ENTITIES[entity] : match;
    const hex = entity[1].toLowerCase() === "x";
    const value = Number.parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (!Number.isFinite(value) || value <= 0 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff) || (value < 32 && ![9, 10, 13].includes(value))) return "\ufffd";
    return String.fromCodePoint(value);
  });
}

function normalize(text: string): string {
  return text.replace(/\r\n?/g, "\n").split("\n").map((line) => line.replace(/[^\S\n]+/g, " ").trim()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function tag(node: XmlNode): string {
  return Object.keys(node).find((key) => key !== ":@") ?? "";
}

function children(node: XmlNode): XmlNode[] {
  const value = node[tag(node)];
  return Array.isArray(value) ? value as XmlNode[] : [];
}

function attribute(node: XmlNode, name: string): string {
  const attrs = node[":@"] as Record<string, unknown> | undefined;
  return decodeEntities(String(attrs?.[`@_${name}`] ?? ""));
}

function child(node: XmlNode, name: string): XmlNode | undefined {
  return children(node).find((item) => tag(item) === name);
}

function parseXml(bytes: Uint8Array, path: string): XmlNode[] {
  let xml = strFromU8(bytes).replace(/^\ufeff/, "");
  // UTF-16 is permitted in XML and can be decoded without TextDecoder (Hermes).
  if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) {
    if (bytes.length % 2) throw new Error(`XML EPUB mal formé : ${path}.`);
    const littleEndian = bytes[0] === 0xff;
    const parts: string[] = [];
    for (let at = 2; at < bytes.length; at += 2) parts.push(String.fromCharCode(littleEndian ? bytes[at] | bytes[at + 1] << 8 : bytes[at] << 8 | bytes[at + 1]));
    xml = parts.join("");
  }
  if (/<!ENTITY\b/i.test(xml) || /<!DOCTYPE\b[^>]*\[/i.test(xml)) {
    throw new Error(`Déclarations d’entités XML interdites dans l’EPUB : ${path}.`);
  }
  try {
    if (XMLValidator.validate(xml) !== true) throw new Error("invalid");
    return new XMLParser({
      preserveOrder: true, ignoreAttributes: false, removeNSPrefix: true,
      trimValues: false, parseTagValue: false, parseAttributeValue: false,
      processEntities: false, maxNestedTags: 256,
    }).parse(xml) as XmlNode[];
  } catch {
    throw new Error(`XML EPUB mal formé : ${path}.`);
  }
}

const SKIP_TAGS = new Set(["script", "style", "nav", "noscript", "svg", "math", "iframe", "object", "template"]);
const BLOCK_TAGS = new Set(["p", "div", "section", "article", "blockquote", "li", "ul", "ol", "pre", "h1", "h2", "h3", "h4", "h5", "h6", "figcaption", "figure", "dd", "dt", "dl", "address", "table", "tr"]);

function ignored(node: XmlNode): boolean {
  const attrs = node[":@"] as Record<string, unknown> | undefined;
  return SKIP_TAGS.has(tag(node)) || !!attrs && Object.prototype.hasOwnProperty.call(attrs, "@_hidden") || attribute(node, "aria-hidden") === "true";
}

function inlineText(node: XmlNode): string {
  if (tag(node) === "#text") return decodeEntities(String(node["#text"] ?? ""));
  if (ignored(node)) return "";
  if (tag(node) === "br") return "\n";
  return children(node).map(inlineText).join("");
}

function findTitle(node: XmlNode, name: string): string | undefined {
  if (ignored(node)) return undefined;
  if (tag(node) === name) {
    const text = normalize(inlineText(node)).replace(/\s+/g, " ");
    if (text) return text;
  }
  for (const item of children(node)) {
    const text = findTitle(item, name);
    if (text) return text;
  }
  return undefined;
}

function extractText(html: XmlNode): { paragraphs: string[]; substantive: boolean } {
  const body = child(html, "body");
  if (!body) return { paragraphs: [], substantive: false };
  const paragraphs: string[] = [];
  let buffer = "";
  let substantive = false;
  const flush = (heading: boolean) => {
    const text = normalize(buffer);
    if (text) {
      paragraphs.push(text);
      if (!heading && /[\p{L}\p{N}]/u.test(text)) substantive = true;
    }
    buffer = "";
  };
  const visit = (node: XmlNode, heading: boolean) => {
    const name = tag(node);
    if (ignored(node)) return;
    if (name === "#text") { buffer += decodeEntities(String(node["#text"] ?? "")); return; }
    if (name === "br") { buffer += "\n"; return; }
    const block = BLOCK_TAGS.has(name);
    if (block) flush(heading);
    const isHeading = heading || /^h[1-6]$/.test(name);
    for (const item of children(node)) visit(item, isHeading);
    if (name === "td" || name === "th") buffer += " ";
    if (block) flush(isHeading);
  };
  visit(body, false);
  flush(false);
  return { paragraphs, substantive };
}

/** Extract real EPUB text in spine order. Synchronous and React Native compatible. */
export function extractEpub(bytes: Uint8Array, bookId: string): {
  chapters: Chapter[];
  metadata: { title?: string; author?: string };
  warnings: string[];
} {
  const read = openArchive(bytes);
  const warnings: string[] = [];
  const mime = read("mimetype");
  if (mime && strFromU8(mime).trim() !== "application/epub+zip") throw new Error("Ce fichier ZIP n’est pas un EPUB (type MIME incorrect).");
  const containerBytes = read("META-INF/container.xml");
  if (!containerBytes) throw new Error("Ce fichier n’est pas un EPUB : META-INF/container.xml est absent.");
  if (!mime) warnings.push("Le fichier mimetype est absent ; l’EPUB a été identifié par son conteneur.");
  const container = parseXml(containerBytes, "META-INF/container.xml").find((node) => tag(node) === "container");
  const rootfiles = container && child(container, "rootfiles");
  const roots = rootfiles ? children(rootfiles).filter((node) => tag(node) === "rootfile") : [];
  const root = roots.find((node) => attribute(node, "media-type") === "application/oebps-package+xml") ?? roots[0];
  if (!root) throw new Error("EPUB invalide : fichier OPF absent du conteneur.");
  if (roots.length > 1) warnings.push("L’EPUB contient plusieurs éditions ; seule la première édition OPF compatible est lue.");
  const opfPath = resolvePath("", attribute(root, "full-path"));
  const opfBytes = read(opfPath);
  if (!opfBytes) throw new Error(`EPUB invalide : fichier OPF introuvable (${opfPath}).`);
  const packageNode = parseXml(opfBytes, opfPath).find((node) => tag(node) === "package");
  if (!packageNode) throw new Error("EPUB invalide : document OPF mal formé, package absent.");
  const metadata: { title?: string; author?: string } = {};
  const metadataNode = child(packageNode, "metadata");
  if (metadataNode) {
    const title = findTitle(metadataNode, "title");
    const authors = children(metadataNode).filter((node) => tag(node) === "creator").map((node) => normalize(inlineText(node))).filter(Boolean);
    if (title) metadata.title = title;
    if (authors.length) metadata.author = authors.join(", ");
  }
  const manifest = child(packageNode, "manifest");
  const spine = child(packageNode, "spine");
  const refs = spine ? children(spine).filter((node) => tag(node) === "itemref") : [];
  if (!spine || !refs.length) throw new Error("EPUB invalide : ordre de lecture (spine) absent ou vide.");
  if (!manifest) throw new Error("EPUB invalide : manifeste OPF absent.");
  const items = new Map<string, { path: string; type: string; nav: boolean }>();
  for (const item of children(manifest).filter((node) => tag(node) === "item")) {
    const id = attribute(item, "id");
    if (!id || items.has(id)) throw new Error("EPUB invalide : identifiant du manifeste absent ou dupliqué.");
    items.set(id, { path: resolvePath(opfPath, attribute(item, "href")), type: attribute(item, "media-type"), nav: attribute(item, "properties").split(/\s+/).includes("nav") });
  }
  const chapters: Chapter[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    const id = attribute(ref, "idref");
    const item = items.get(id);
    if (!item) throw new Error(`EPUB invalide : référence du spine inconnue (${id || "sans identifiant"}).`);
    if (attribute(ref, "linear").toLowerCase() === "no" || item.nav) continue;
    if (item.type !== "application/xhtml+xml" && item.type !== "text/html") {
      warnings.push(`Fichier du spine ignoré : format non textuel (${item.path}).`);
      continue;
    }
    if (seen.has(item.path)) { warnings.push(`Fichier répété dans le spine, lu une seule fois : ${item.path}.`); continue; }
    seen.add(item.path);
    const content = read(item.path);
    if (!content) throw new Error(`EPUB invalide : fichier de chapitre introuvable (${item.path}).`);
    const html = parseXml(content, item.path).find((node) => tag(node) === "html");
    if (!html) throw new Error(`XHTML EPUB mal formé : élément html absent (${item.path}).`);
    const extracted = extractText(html);
    if (!extracted.substantive) { warnings.push(`Fichier sans texte substantiel ignoré : ${item.path}.`); continue; }
    const index = chapters.length;
    const body = child(html, "body");
    const head = child(html, "head");
    const title = (body && (findTitle(body, "h1") || findTitle(body, "h2"))) || (head && findTitle(head, "title")) || `Chapitre ${index + 1}`;
    chapters.push({ id: `${bookId}:epub:${index}`, bookId, index, title, text: extracted.paragraphs.join("\n\n"), paragraphs: extracted.paragraphs });
  }
  if (!chapters.length) throw new Error("Aucun texte lisible trouvé dans l’EPUB. Les livres composés uniquement d’images ou protégés ne sont pas pris en charge.");
  return { chapters, metadata, warnings };
}
