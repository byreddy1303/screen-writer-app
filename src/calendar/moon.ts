/** The Moon as it looks, from how far it is ahead of the Sun. Lit on the right as it grows, on the left as it shrinks. */
export function moonSvg(lead: number, size: number, big = false): string {
  const r = 46, a = (lead * Math.PI) / 180, x = Math.cos(a) * r, grow = lead < 180
  const lit = `M0 ${-r}A${r} ${r} 0 0 ${grow ? 1 : 0} 0 ${r}A${Math.abs(x).toFixed(2)} ${r} 0 0 ${(grow ? x > 0 : x < 0) ? 0 : 1} 0 ${-r}Z`
  // The dark seas of the near side, simplified: enough to be recognised.
  const seas = big ? `<g fill="#b9b08c" opacity=".55" clip-path="url(#ml)"><ellipse cx="-14" cy="-19" rx="15" ry="11"/><ellipse cx="12" cy="-15" rx="10" ry="9"/><ellipse cx="22" cy="-2" rx="11" ry="9" transform="rotate(20 22 -2)"/><ellipse cx="-26" cy="2" rx="12" ry="19"/><ellipse cx="-9" cy="20" rx="11" ry="8"/><circle cx="33" cy="-15" r="4.5"/></g><clipPath id="ml"><path d="${lit}"/></clipPath>` : ''
  return `<svg class="moon" width="${size}" height="${size}" viewBox="-50 -50 100 100" aria-hidden="true"><circle r="${r}" fill="var(--unlit)"/><path d="${lit}" fill="var(--lit)"/>${seas}<circle r="${r}" fill="none" stroke="var(--limb)" stroke-width="${big ? 1.4 : 4}"/></svg>`
}
