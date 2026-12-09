import fs from 'node:fs';
import path from 'node:path';
import { parseProductsCsv } from '../../../common/import/csv-import';

describe('csv-import', () => {
  const csvPath = path.resolve(__dirname, '../../../../../../data/productos.csv');

  it('parses the real data/productos.csv with exact valid/rejected counts and preserves edge cases', () => {
    const csvContent = fs.readFileSync(csvPath, 'utf8');
    const result = parseProductsCsv(csvContent);

    expect(result.summary.totalRows).toBe(120);
    expect(result.summary.validRows).toBe(106);
    expect(result.summary.rejectedRows).toBe(14);
    expect(result.categories).toEqual(['BEB', 'LAC', 'SNK', 'LIM', 'PAN']);

    // Leading zero preserved (Id=102, line 24)
    const leadingZeroProduct = result.products.find(
      (product) => product.upcCode === '010433218194',
    );
    expect(leadingZeroProduct).toBeDefined();
    expect(leadingZeroProduct?.sourceId).toBe(102);

    // Both valid products sharing sourceId=50 are kept (lines 59 and 96)
    const id50Products = result.products.filter(
      (product) => product.sourceId === 50,
    );
    expect(id50Products).toHaveLength(2);
    expect(id50Products.map((product) => product.upcCode)).toEqual([
      '779694383828',
      '641395376723',
    ]);

    // Id=107 whitespace-trimmed UPC kept
    expect(
      result.products.find((product) => product.sourceId === 107)?.upcCode,
    ).toBe('863794026546');

    // Id=108 lowercase category/subcategory codes normalized to uppercase & kept
    const id108 = result.products.find((product) => product.sourceId === 108);
    expect(id108?.categoryCode).toBe('LAC');
    expect(id108?.subCategoryCode).toBe('LAC-YOG');

    // Id=109 RFC-4180 quoted comma description kept
    const id109 = result.products.find((product) => product.sourceId === 109);
    expect(id109?.upcDescription).toBe('Galletas de Avena, Pasas y Miel 300g');

    // Id=110 RFC-4180 escaped quotes description kept
    const id110 = result.products.find((product) => product.sourceId === 110);
    expect(id110?.upcDescription).toBe('Agua "Premium" Alcalina 600ml');

    // Every planted invalid row is rejected with exact line number & specific reason
    const rejectedByLine = new Map(
      result.rejected.map((row) => [row.line, row]),
    );
    expect(Array.from(rejectedByLine.keys()).sort((a, b) => a - b)).toEqual([
      11, 17, 32, 39, 45, 49, 76, 81, 86, 91, 101, 106, 111, 116,
    ]);

    expect(rejectedByLine.get(11)?.reason).toMatch(/duplicate/i);
    expect(rejectedByLine.get(17)?.reason).toMatch(/duplicate/i);
    expect(rejectedByLine.get(32)?.reason).toMatch(/12/);
    expect(rejectedByLine.get(39)?.reason).toMatch(/12/);
    expect(rejectedByLine.get(45)?.reason).toMatch(/12/);
    expect(rejectedByLine.get(49)?.reason).toMatch(/check digit/i);
    expect(rejectedByLine.get(76)?.reason).toMatch(/UpcDescription/i);
    expect(rejectedByLine.get(81)?.reason).toMatch(/mismatch/i);
    expect(rejectedByLine.get(86)?.reason).toMatch(/CategoryCode/i);
    expect(rejectedByLine.get(91)?.reason).toMatch(/SubCategoryCode/i);
    expect(rejectedByLine.get(101)?.reason).toMatch(/DateAdded/i);
    expect(rejectedByLine.get(106)?.reason).toMatch(/DateAdded/i);
    expect(rejectedByLine.get(111)?.reason).toMatch(/UpdatedDate/i);
    expect(rejectedByLine.get(116)?.reason).toMatch(/9 columns/i);
  });

  it('rejects a CSV whose header does not match the expected 9 columns', () => {
    const badHeaderCsv = 'Id,Name,Upc\n1,Test,010433218194\n';
    expect(() => parseProductsCsv(badHeaderCsv)).toThrow(/header/i);
  });

  it('rejects a subcategory mapped to conflicting category codes across rows', () => {
    const conflictCsv = [
      'Id,UpcDescription,UpcCode,CategoryCode,SubCategoryCode,DateAdded,UpdatedDate,AddedBy,ModifiedBy',
      '1,Producto Uno,010433218194,BEB,BEB-AGU,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,mrivera,mrivera',
      '2,Producto Dos,863794026546,SNK,BEB-AGU,2026-03-10T15:20:00Z,2026-04-02T18:45:00Z,mrivera,mrivera',
    ].join('\n');

    const result = parseProductsCsv(conflictCsv);
    expect(result.products).toHaveLength(1);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]?.line).toBe(3);
  });
});
