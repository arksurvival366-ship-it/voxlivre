import { describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { extractEpub } from "../domain/epub";

function makeEpub(entries: Record<string, string>): Uint8Array {
  return zipSync({
    mimetype: strToU8("application/epub+zip"),
    "META-INF/container.xml": strToU8(`<?xml version="1.0"?><container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`),
    "OPS/book.opf": strToU8(`<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Le Roman Test</dc:title><dc:creator>Une autrice</dc:creator></metadata><manifest>${Object.keys(entries).map((path, i) => `<item id="c${i}" href="${path}" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine>${Object.keys(entries).map((_, i) => `<itemref idref="c${i}"/>`).join("")}</spine></package>`),
    ...Object.fromEntries(Object.entries(entries).map(([path, html]) => [`OPS/${path}`, strToU8(html)])),
  });
}

describe("extraction EPUB locale", () => {
  it("lit les chapitres dans l’ordre spine, extrait les paragraphes et métadonnées", () => {
    const bytes = makeEpub({
      "first.xhtml": `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapitre I</title></head><body><h1>Chapitre I</h1><p>Bonjour <em>à toutes</em>.</p><p>— Entrez !</p><script>ne pas lire</script></body></html>`,
      "second.xhtml": `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapitre II</title></head><body><h2>Chapitre II</h2><p>La suite &amp; la fin.</p></body></html>`,
    });
    const result = extractEpub(bytes, "book-1");
    expect(result.metadata).toEqual({ title: "Le Roman Test", author: "Une autrice" });
    expect(result.chapters.map((chapter) => chapter.title)).toEqual(["Chapitre I", "Chapitre II"]);
    expect(result.chapters[0].paragraphs).toEqual(["Chapitre I", "Bonjour à toutes.", "— Entrez !"]);
    expect(result.chapters[0].text).not.toContain("ne pas lire");
    expect(result.chapters[1].text).toContain("& la fin.");
  });

  it("rejette un fichier qui n’est pas une archive EPUB valide", () => {
    expect(() => extractEpub(strToU8("pas un zip"), "b")).toThrow(/ZIP EPUB/);
  });

  it("rejette un EPUB dépourvu de conteneur", () => {
    const bytes = zipSync({ mimetype: strToU8("application/epub+zip") });
    expect(() => extractEpub(bytes, "b")).toThrow(/container.xml/);
  });
});
