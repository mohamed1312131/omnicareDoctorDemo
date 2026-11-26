export interface PageField {
  readonly key: string;
  readonly label: string;
  readonly type: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

const WIDTH = 1240;
const HEIGHT = 1754;

/**
 * A4 PNG of the imported sick-leave form. We cannot render the doctor's real PDF in the demo, so
 * every template shows a clean generic form whose labels sit next to the default field zones.
 */
export function drawTemplatePage(name: string, fields: readonly PageField[], page: number, pageCount: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d');
  if (context === null) return Promise.resolve(new Blob([], { type: 'image/png' }));
  const font = (size: number, bold = false) => `${bold ? 'bold ' : ''}${size}px Helvetica, Arial, sans-serif`;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, WIDTH, HEIGHT);

  context.fillStyle = '#12856e';
  context.fillRect(0, 0, WIDTH, 14);
  context.fillStyle = '#1b1f1e';
  context.font = font(34, true);
  context.fillText('Cabinet médical', 90, 100);
  context.font = font(24);
  context.fillStyle = '#5b6663';
  context.fillText(name.slice(0, 60), 90, 140);

  context.fillStyle = '#1b1f1e';
  context.font = font(46, true);
  context.textAlign = 'center';
  context.fillText('CERTIFICAT D’ARRÊT DE TRAVAIL', WIDTH / 2, 280);
  context.textAlign = 'left';
  context.strokeStyle = '#12856e';
  context.lineWidth = 3;
  context.beginPath();
  context.moveTo(90, 310);
  context.lineTo(WIDTH - 90, 310);
  context.stroke();

  const section = (title: string, yPercent: number): void => {
    context.fillStyle = '#12856e';
    context.font = font(26, true);
    context.fillText(title.toUpperCase(), 90, (yPercent / 100) * HEIGHT);
  };
  section('Patient', 21.5);
  section('Arrêt prescrit', 37.5);
  section('Médecin', 57.5);

  for (const field of fields) {
    const x = (field.x / 100) * WIDTH;
    const y = (field.y / 100) * HEIGHT;
    const w = (field.w / 100) * WIDTH;
    const h = (field.h / 100) * HEIGHT;
    if (field.type === 'QR_CODE') continue;
    if (field.type === 'SIGNATURE_AREA') {
      context.strokeStyle = '#a9b3b0';
      context.setLineDash([10, 8]);
      context.lineWidth = 2;
      context.strokeRect(x, y, w, h);
      context.setLineDash([]);
      context.fillStyle = '#8a9592';
      context.font = font(22);
      context.fillText('Signature et cachet du médecin', x + 16, y - 12);
      continue;
    }
    context.fillStyle = '#5b6663';
    context.font = font(21);
    context.fillText(field.label, x, y - 10);
    context.strokeStyle = '#c9d1ce';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(x, y + h);
    context.lineTo(x + w, y + h);
    context.stroke();
  }

  context.fillStyle = '#8a9592';
  context.font = font(22);
  context.fillText(`Page ${page} / ${pageCount} · Modèle de démonstration`, 90, HEIGHT - 70);
  return new Promise((resolve) =>
    canvas.toBlob((blob) => resolve(blob ?? new Blob([], { type: 'image/png' })), 'image/png'),
  );
}
