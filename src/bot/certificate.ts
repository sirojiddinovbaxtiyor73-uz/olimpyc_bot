import PDFDocument from 'pdfkit';

export function createCertificate(
  name: string,
  code: string,
  correct: number,
  total: number,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape' });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const { width, height } = doc.page;
    doc.lineWidth(6).strokeColor('#1f4e79').rect(25, 25, width - 50, height - 50).stroke();

    const center = { align: 'center' as const };
    doc.fillColor('#1f4e79').font('Helvetica-Bold').fontSize(48).text('SERTIFIKAT', 72, 110, center);
    doc.moveDown().fillColor('black').font('Helvetica').fontSize(18).text('Ushbu sertifikat', center);
    doc.moveDown().font('Helvetica-Bold').fontSize(32).text(name, center);
    doc.moveDown().font('Helvetica').fontSize(18)
      .text(`${code}-raqamli olimpiada testida qatnashgani uchun berildi.`, center);
    doc.moveDown().text(
      `Natija: ${correct}/${total} (${Math.round((correct / total) * 100)}%)`,
      center,
    );
    doc.end();
  });
}
