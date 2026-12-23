#!/usr/bin/env node
// Stands in for the program that reads handwriting for Chrome (src/mac/chrome.swift). Every message is its length in four
// bytes and then JSON. What it answers is in says.json beside it, one thing for each question, and what it was asked goes into
// asked.jsonl.
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const here = dirname(process.argv[1])
let all = Buffer.alloc(0)
process.stdin.on('data', d => {
  all = Buffer.concat([all, d])
  while (all.length > 4 && all.length >= 4 + all.readUInt32LE(0)) { const n = 4 + all.readUInt32LE(0), m = JSON.parse(all.subarray(4, n)); all = all.subarray(n); answer(m) }
}).on('end', () => process.exit())

function answer({ id, quiet, lines }) {
  appendFileSync(join(here, 'asked.jsonl'), JSON.stringify({ from: process.argv[2], pid: process.pid, quiet, lines: lines.map(l => l.length) }) + '\n')
  const says = JSON.parse(readFileSync(join(here, 'says.json'), 'utf8')), next = says.shift()
  writeFileSync(join(here, 'says.json'), JSON.stringify(says))
  if (next === 'stop') process.exit(1)
  const { refused, ...said } = Array.isArray(next) ? { lines: next } : next
  const text = Buffer.from(JSON.stringify({ id, said: { lines: said.lines.map(l => (typeof l === 'string' ? { text: l, others: [l], picture: l } : l)), by: quiet || refused ? 'picture' : 'strokes', ...(refused && { refused }) } })), head = Buffer.alloc(4)
  head.writeUInt32LE(text.length); process.stdout.write(Buffer.concat([head, text]))
}
