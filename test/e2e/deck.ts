import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'

/** A lecture like the ones on GO Classes: wide black slides with coloured titles. */
export async function deck(title: string, topics: string[]): Promise<Uint8Array> {
  const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.TimesRomanBold), g = await d.embedFont(StandardFonts.Helvetica)
  d.setTitle(title)
  topics.forEach((t, i) => {
    const p = d.addPage([960, 540])
    p.drawRectangle({ x: 0, y: 0, width: 960, height: 540, color: rgb(0, 0, 0) }); p.drawRectangle({ x: 0, y: 492, width: 960, height: 48, color: rgb(0.45, 0.12, 0.2) })
    p.drawText(title, { x: 340, y: 507, size: 24, font: f, color: rgb(1, 1, 1) }); p.drawText(t, { x: 200, y: 440, size: 32, font: f, color: rgb(1, 0.93, 0.25) })
    p.drawText(`${t}: the idea in one line, then a worked case.`, { x: 60, y: 380, size: 20, font: g, color: rgb(0.9, 0.9, 0.95) })
    p.drawText(String(i + 1), { x: 920, y: 18, size: 14, font: g, color: rgb(0.7, 0.7, 0.75) })
  })
  return d.save()
}
