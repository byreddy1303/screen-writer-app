import { instance, type Viz } from '@viz-js/viz'
import mermaid from 'mermaid'

/**
 * The two programs that turn a diagram's code into a drawing. They are large,
 * so they are kept in a file of their own and fetched the first time a note
 * has a diagram in it.
 */
const DAY = { ink: '#1b2142', line: '#4a5490', fill: '#eef1fb', edge: '#2b3fa0', two: '#fcedf4', three: '#fdf4e0', page: '#ffffff', note: '#fff3c9' }
const NIGHT = { ink: '#e9ebf7', line: '#a7b0e2', fill: '#28305a', edge: '#8f9ce6', two: '#4a2540', three: '#453a1c', page: '#1d2135', note: '#4a4326' }
const PIES = ['#5a6cc4', '#d3578f', '#57a06c', '#e39a4e', '#3f9fab', '#9a6bbd', '#d9655f', '#c9a13a', '#7d8bd6', '#e28fb5', '#8cc39c', '#f0bd86']
const FACE = '"Anek Latin Variable", "Anek Telugu Variable", "Helvetica Neue", Arial, sans-serif'

let n = 0, viz: Promise<Viz> | undefined
export interface Wish { night?: boolean; /** Drawn as if by hand. */ hand?: boolean }

export async function drawMermaid(code: string, o: Wish = {}): Promise<string> {
  const c = o.night ? NIGHT : DAY
  mermaid.initialize({
    startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true, htmlLabels: false, theme: 'base', look: o.hand ? 'handDrawn' : 'classic', fontFamily: FACE, fontSize: 15, maxTextSize: 200000, maxEdges: 2000,
    flowchart: { curve: 'basis', padding: 12, nodeSpacing: 36, rankSpacing: 42 }, sequence: { mirrorActors: false, useMaxWidth: true }, er: { useMaxWidth: true }, gantt: { useMaxWidth: true, useWidth: 760 },
    themeVariables: {
      darkMode: !!o.night, background: c.page, fontFamily: FACE, fontSize: '15px', primaryColor: c.fill, primaryTextColor: c.ink, primaryBorderColor: c.edge, secondaryColor: c.two, secondaryBorderColor: '#b0135a', secondaryTextColor: c.ink, tertiaryColor: c.three, tertiaryBorderColor: '#c96a12', tertiaryTextColor: c.ink,
      lineColor: c.line, textColor: c.ink, mainBkg: c.fill, nodeBorder: c.edge, clusterBkg: c.three, clusterBorder: '#d9b36a', edgeLabelBackground: c.page, titleColor: c.ink, noteBkgColor: c.note, noteTextColor: c.ink, noteBorderColor: '#d9b36a', actorBkg: c.fill, actorBorder: c.edge, actorTextColor: c.ink, signalColor: c.ink, signalTextColor: c.ink, labelBoxBkgColor: c.fill, labelTextColor: c.ink, loopTextColor: c.ink,
      ...Object.fromEntries(PIES.map((p, i) => [`pie${i + 1}`, p])), ...Object.fromEntries(PIES.map((p, i) => [`cScale${i}`, p])), pieTitleTextColor: c.ink, pieSectionTextColor: '#fff', pieLegendTextColor: c.ink, pieStrokeColor: c.page, pieOuterStrokeColor: c.line,
    },
  })
  await mermaid.parse(code)
  return (await mermaid.render(`drawn-${++n}`, code)).svg
}

export async function drawDot(code: string, o: Wish = {}): Promise<string> {
  const c = o.night ? NIGHT : DAY, v = await (viz ??= instance()), r = v.render(code, {
    format: 'svg_inline',
    graphAttributes: { bgcolor: 'transparent', fontname: 'Anek Latin Variable', fontcolor: c.ink, color: c.line, pad: 0.12 },
    nodeAttributes: { fontname: 'Anek Latin Variable', fontsize: 13, fontcolor: c.ink, color: c.edge, fillcolor: c.fill, style: 'filled', penwidth: 1.4 }, edgeAttributes: { fontname: 'Anek Latin Variable', fontsize: 12, fontcolor: c.ink, color: c.line, penwidth: 1.3, arrowsize: 0.8 },
  })
  if (r.status !== 'success') throw new Error(r.errors.map(e => e.message).join(' '))
  return r.output.replace(/font-family="Anek Latin Variable[^"]*"/g, `font-family="${FACE.replace(/"/g, "'")}"`)
}
