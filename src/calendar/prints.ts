import { motifPath, type Motif } from '../core/cloth'
import type { Kind, Occasion } from './festivals'

/** The block print that belongs to a festival: what is carried, lit, offered or looked out for on the day. */
const OF: Record<string, Motif> = {
  // The bonfire, the threshold, the harvest
  bhogi: 'diya', sankranti: 'muggu', kanuma: 'sprig', mukkanuma: 'sprig', eruvaka: 'sprig', polala: 'sprig',
  // Saraswati's instrument on her two days, the Sun on his, the crescent Siva wears
  sripanchami: 'veena', moola: 'veena', rathasaptami: 'sun', sivaratri: 'moon', masasivaratri: 'moon',
  // Leaves of the forest at Medaram, twenty-one leaves for Ganesha, tulasi's wedding
  medaram: 'sprig', medaramchinna: 'sprig', vinayaka: 'sprig', undralla: 'sprig', chiluku: 'sprig', toliekadasi: 'sprig',
  // Raw mango in the pachadi
  ugadi: 'mango', holi: 'marigold',
  // Festivals of a great temple
  ramanavami: 'gopuram', hanuman: 'gopuram', hanumanvijaya: 'gopuram', annavaram: 'gopuram', narasimha: 'gopuram', rathayatra: 'gopuram', sirimanu: 'gopuram', akshaya: 'gopuram', mukkoti: 'gopuram',
  bonalu: 'bonam', krishna: 'feather', subrahmanya: 'feather', dasara: 'palapitta', mahanavami: 'star', atlataddi: 'moon', nagula: 'muggu', nagapanchami: 'muggu', dhanurmasam: 'muggu',
  // Lamps
  dhanteras: 'diya', naraka: 'diya', deepavali: 'diya', karthikam: 'diya', somavaram: 'diya', karthikapournami: 'diya', poli: 'diya', chukkala: 'diya',
  suryagrahanam: 'sun', telangana: 'thoranam', andhra: 'jasmine',
}
const USUAL: Record<Kind, Motif> = { feast: 'lotus', vow: 'lotus', sun: 'sun', birth: 'lotus', folk: 'marigold', civil: 'star', moon: 'moon' }
export const printOf = (o: Pick<Occasion, 'id' | 'kind'>): Motif => OF[o.id] ?? (o.id.startsWith('bathukamma') ? 'bathukamma' : USUAL[o.kind])
export const printSvg = (m: Motif) => `<svg viewBox="-52 -52 104 104" aria-hidden="true"><path d="${motifPath(m)}" fill="currentColor" fill-rule="evenodd"/></svg>`
