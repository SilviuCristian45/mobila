// Scrierea fișierului Excel (.xlsx) pentru fișa de debitare. Modul încărcat leneș la cerere,
// ca `write-excel-file` să nu intre în pachetul inițial. Foile vin din domeniul pur (`cutListToXlsxSheets`).
import writeXlsxFile from 'write-excel-file/browser';
import { cutListToXlsxSheets, type CutListSummary, type ObjectSize } from '@/domain';

export async function cutListXlsxBlob(
  pieceName: string,
  size: ObjectSize,
  cutList: CutListSummary,
  currency: string,
): Promise<Blob> {
  return writeXlsxFile(cutListToXlsxSheets(pieceName, size, cutList, currency)).toBlob();
}
