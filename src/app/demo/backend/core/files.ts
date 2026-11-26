/**
 * Generated files for the demo: real (small) PDF documents and PNG page previews, so every
 * « Télécharger » and « Aperçu » button produces a readable document.
 */

export interface PdfSection {
  readonly heading?: string;
  readonly lines: readonly string[];
}

export interface PdfDocumentSpec {
  readonly title: string;
  readonly subtitle?: string;
  readonly header: readonly string[];
  readonly sections: readonly PdfSection[];
  readonly footer?: readonly string[];
}

const WIN_ANSI_EXTRA: Readonly<Record<string, number>> = {
  '€': 0x80, '‚': 0x82, 'ƒ': 0x83, '„': 0x84, '…': 0x85, '‰': 0x89, '‹': 0x8b, 'Œ': 0x8c,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '›': 0x9b,
  'œ': 0x9c, 'Ÿ': 0x9f, '\u202f': 0x20,
};

function toWinAnsi(text: string): number[] {
  const bytes: number[] = [];
  for (const char of text) {
    const code = char.codePointAt(0) ?? 63;
    if (code < 0x80 || (code >= 0xa0 && code <= 0xff)) bytes.push(code);
    else bytes.push(WIN_ANSI_EXTRA[char] ?? 63);
  }
  return bytes;
}

function pdfString(text: string): number[] {
  const out: number[] = [0x28];
  for (const byte of toWinAnsi(text)) {
    if (byte === 0x28 || byte === 0x29 || byte === 0x5c) out.push(0x5c);
    out.push(byte);
  }
  out.push(0x29);
  return out;
}

function wrap(text: string, max: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if ((current + ' ' + word).trim().length > max) {
      if (current) lines.push(current);
      current = word;
    } else current = (current + ' ' + word).trim();
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

/** One A4 page PDF (Helvetica, WinAnsi so French accents print correctly). */
export function makePdf(spec: PdfDocumentSpec): Blob {
  const ops: number[] = [];
  const push = (text: string) => ops.push(...toWinAnsi(text));
  const textAt = (x: number, y: number, size: number, bold: boolean, text: string) => {
    push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td `);
    ops.push(...pdfString(text));
    push(' Tj ET\n');
  };
  let y = 800;
  push('0.07 0.52 0.43 rg 0 812 595 30 re f 0 0 0 rg\n');
  textAt(50, 822, 11, true, 'OmniCare');
  for (const line of spec.header) {
    textAt(50, y - 16, 10, false, line);
    y -= 14;
  }
  y -= 26;
  textAt(50, y, 18, true, spec.title);
  y -= 18;
  if (spec.subtitle) {
    textAt(50, y, 10, false, spec.subtitle);
    y -= 14;
  }
  push(`0.8 0.8 0.8 RG 50 ${y - 4} m 545 ${y - 4} l S\n`);
  y -= 24;
  for (const section of spec.sections) {
    if (y < 120) break;
    if (section.heading) {
      textAt(50, y, 12, true, section.heading);
      y -= 18;
    }
    for (const line of section.lines) {
      for (const part of wrap(line, 92)) {
        if (y < 110) break;
        textAt(60, y, 10, false, part);
        y -= 14;
      }
    }
    y -= 10;
  }
  let footerY = 80;
  for (const line of spec.footer ?? []) {
    textAt(50, footerY, 8, false, line);
    footerY -= 11;
  }
  textAt(50, 40, 7, false, 'Document de démonstration OmniCare. Sans valeur médicale ni légale.');

  const encoder = (text: string) => toWinAnsi(text);
  const objects: number[][] = [];
  objects.push(encoder('<< /Type /Catalog /Pages 2 0 R >>'));
  objects.push(encoder('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  objects.push(
    encoder(
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R ' +
        '/Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
    ),
  );
  objects.push([...encoder(`<< /Length ${ops.length} >>\nstream\n`), ...ops, ...encoder('\nendstream')]);
  objects.push(encoder('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'));
  objects.push(encoder('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'));

  const bytes: number[] = [...encoder('%PDF-1.4\n%âãÏÓ\n')];
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(bytes.length);
    bytes.push(...encoder(`${index + 1} 0 obj\n`), ...object, ...encoder('\nendobj\n'));
  });
  const xref = bytes.length;
  bytes.push(...encoder(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`));
  for (const offset of offsets) bytes.push(...encoder(`${String(offset).padStart(10, '0')} 00000 n \n`));
  bytes.push(...encoder(`trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`));
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
}

export interface PreviewSpec {
  readonly title: string;
  readonly subtitle?: string;
  readonly lines: readonly string[];
  readonly page?: number;
  readonly pageCount?: number;
  /** Visual style: a scanned lab sheet, an imaging report, a letter. */
  readonly kind?: 'document' | 'lab' | 'imaging';
}

/** A4-ratio PNG preview of a document page, drawn on a canvas. */
export function makePreviewPng(spec: PreviewSpec): Promise<Blob> {
  const width = 1240;
  const height = 1754;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (context === null) return Promise.resolve(new Blob([], { type: 'image/png' }));
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  context.fillStyle = '#12856e';
  context.fillRect(0, 0, width, 110);
  context.fillStyle = '#ffffff';
  context.font = 'bold 44px Helvetica, Arial, sans-serif';
  context.fillText(spec.kind === 'lab' ? 'Laboratoire d’analyses médicales' : spec.kind === 'imaging' ? 'Centre d’imagerie médicale' : 'Document médical', 80, 72);
  context.fillStyle = '#1b1f1e';
  context.font = 'bold 56px Helvetica, Arial, sans-serif';
  context.fillText(spec.title.slice(0, 38), 80, 240);
  context.font = '34px Helvetica, Arial, sans-serif';
  context.fillStyle = '#5b6663';
  if (spec.subtitle) context.fillText(spec.subtitle.slice(0, 60), 80, 300);
  context.strokeStyle = '#d5dbd9';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(80, 340);
  context.lineTo(width - 80, 340);
  context.stroke();
  context.fillStyle = '#1b1f1e';
  context.font = '34px Helvetica, Arial, sans-serif';
  let y = 420;
  for (const line of spec.lines) {
    for (const part of wrap(line, 58)) {
      if (y > height - 200) break;
      context.fillText(part, 80, y);
      y += 54;
    }
    y += 12;
  }
  context.fillStyle = '#8a9592';
  context.font = '26px Helvetica, Arial, sans-serif';
  context.fillText(`Page ${spec.page ?? 1} / ${spec.pageCount ?? 1} · Document de démonstration`, 80, height - 80);
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob ?? new Blob([], { type: 'image/png' })), 'image/png'),
  );
}

/** Small SVG data URL used for gallery photos, avatars and template backgrounds. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
