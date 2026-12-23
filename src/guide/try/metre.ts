import { h } from '../../app/ui'
import { fit, scan, type Fit, type Syl } from './verse'
import { box, ears, H, note, pick, press, row, strike, table, W, write } from './kit'

const POEMS: Record<string, [string, string]> = {
  vemana: ['ఉప్పు కప్పురంబు నొక్కపోలిక నుండు\nచూడ చూడ రుచుల జాడ వేరు\nపురుషులందు పుణ్య పురుషులు వేరయ\nవిశ్వదాభిరామ వినురవేమ', 'Salt and camphor look the same, and only the taste tells them apart. So it is with people, says Vemana.'],
  rule: ['ఇనగణత్రయంబు నింద్రద్వయంబును\nహంసపంచకంబు నాటవెలది', 'The rule for this metre, said in the metre itself: three suns and two Indras, then five suns.'],
  pothana: ['ఇమ్మనుజేశ్వరాధములకిచ్చి పురంబులు వాహనంబులున్\nసొమ్ములు గొన్ని పుచ్చుకొని సొక్కి శరీరము వాసి కాలుచే', 'Pothana refuses to sell his book to a king. Two lines of the verse.'],
}
/** A verse laid out by its beats. The rules are in verse.ts. */
export function metre(first: 'vemana' | 'pothana' = 'vemana'): HTMLElement {
  const t = table('The beats of a Telugu verse', '#f6eedb'), { x } = t; let text = POEMS[first][0], lines: Syl[][] = [], got: Fit | null = null, at = -1
  const read = () => { lines = text.split('\n').map(l => scan(l)).filter(l => l.length).slice(0, 4); got = fit(lines) }
  const TINT = ['#c8553d', '#2f6d86', '#c98a1f', '#4d7a4a', '#7c4a86']
  function draw() {
    x.fillStyle = '#f6eedb'; x.fillRect(0, 0, W, H); const most = Math.max(12, ...lines.map(l => l.reduce((n, s) => n + (s.heavy ? 2 : 1), 0))), u = Math.min(30, 584 / most), rowH = Math.min(92, 372 / Math.max(1, lines.length)); let k = 0
    lines.forEach((l, r) => {
      let px = 18; const y = 24 + r * rowH, feet = got?.feet[r]; let f = 0, left = feet?.[0]?.[1] ?? 99
      l.forEach(s => { if (left === 0 && feet) { f++; left = feet[f]?.[1] ?? 99 } const w = (s.heavy ? 2 : 1) * u, c = feet ? TINT[f % 5] : '#8b7a63', on = k === at; if (feet && left === feet[f][1]) { write(x, feet[f][0], px + 2, y + 66, { size: 13.5, te: true, color: c }); } x.fillStyle = c; x.globalAlpha = on ? 1 : s.heavy ? 0.26 : 0.13; box(x, px + 1, y, w - 2, 34, 6); x.fill(); x.globalAlpha = 1; x.font = '500 18px "Anek Telugu Variable"'; const tw = x.measureText(s.s).width; write(x, s.s, px + w / 2, y + 23, { size: Math.min(18, (18 * (w - 4)) / Math.max(1, tw)), te: true, mid: true, color: on ? '#fff' : '#2b211a' }); x.strokeStyle = c; x.lineWidth = 2; x.beginPath(); if (s.heavy) { x.moveTo(px + w / 2 - 7, y + 41); x.quadraticCurveTo(px + w / 2, y + 53, px + w / 2 + 7, y + 41) } else { x.moveTo(px + w / 2, y + 40); x.lineTo(px + w / 2, y + 49) } x.stroke(); px += w; left--; k++ })
    })
    write(x, got ? got.te : '?', 18, 424, { size: 24, te: true, bold: true, color: got ? '#a3341f' : '#8b7a63' }); x.font = '600 24px "Anek Telugu Variable"'; const w = got ? x.measureText(got.te).width : 14; write(x, got ? got.en : 'This fits none of the seven patterns known here', 18 + w + 14, 423, { size: 16 })
  }
  const tell = (more = '') => t.say(`${more ? more + ' ' : ''}${got ? (got.en === 'Ataveladi' ? 'Ataveladi, “the dancing girl”: lines of three short feet and two longer ones, then five short ones.' : got.en === 'Utpalamala' ? 'Utpalamala, “a garland of blue lotuses”: twenty syllables, and every one of them has its place.' : `${got.en}.`) : ''}`)
  const all = () => lines.flat()
  const clap = () => { const a = ears(), step = 0.2, zero = a.currentTime + 0.2, list = all(); let n = 0; const when: number[] = []; list.forEach(s => { when.push(n); strike({ f: s.heavy ? 150 : 330, len: s.heavy ? 0.3 : 0.12, loud: s.heavy ? 0.6 : 0.32, snap: 0.16, at: 0.2 + n * step }); n += s.heavy ? 2 : 1 }); t.loop(() => { const now = (a.currentTime - zero) / step; at = when.findIndex((q, i) => now >= q && now < (when[i + 1] ?? n)); draw(); if (now > n + 1) { at = -1; draw(); return false } return true }) }
  const area = h('textarea', { rows: 4, spellcheck: false, 'aria-label': 'The verse, one line to a line', lang: 'te', oninput: () => { text = area.value; read(); draw(); t.say(got ? `It fits: ${got.en}.` : 'Marked. It doesn’t fit any of the seven patterns yet.') }, onkeydown: (e: KeyboardEvent) => e.stopPropagation() }) as HTMLTextAreaElement
  area.className = 'verse'; area.value = text; const load = (k: string) => { text = area.value = POEMS[k][0]; read(); at = -1; draw(); tell(POEMS[k][1]) }
  void document.fonts.load('500 18px "Anek Telugu Variable"', 'అ').then(() => draw()); read(); draw(); tell(POEMS[first][1])
  return t.done(pick('A verse', [['vemana', 'Vemana'], ['rule', 'The rule itself'], ['pothana', 'Pothana']], first as string, load), area, row(press('Clap it', clap, true)), note('A cup under a syllable means long, two beats. A stroke means short, one beat. The colours show the feet.'), note('Type any verse in Telugu letters. Known here: ataveladi, tetagiti, kandam, utpalamala, champakamala, sardulam and mattebham.'))
}
