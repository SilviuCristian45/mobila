// Scrierea fișierului Excel (.xlsx) pentru fișa de debitare. Modul încărcat leneș la cerere,
// ca `write-excel-file` să nu intre în pachetul inițial. Foile vin din domeniul pur (`cutListToXlsxSheets`).
import writeXlsxFile from 'write-excel-file/browser';
import {
  cutListToXlsxSheets,
  projectCutListToXlsxSheets,
  type CutListSummary,
  type ObjectSize,
  type ProjectCutListSummary,
} from '@/domain';

export async function cutListXlsxBlob(
  pieceName: string,
  size: ObjectSize,
  cutList: CutListSummary,
  currency: string,
): Promise<Blob> {
  return writeXlsxFile(cutListToXlsxSheets(pieceName, size, cutList, currency)).toBlob();
}

export async function projectCutListXlsxBlob(
  projectName: string,
  summary: ProjectCutListSummary,
  currency: string,
): Promise<Blob> {
  return writeXlsxFile(projectCutListToXlsxSheets(projectName, summary, currency)).toBlob();
}
