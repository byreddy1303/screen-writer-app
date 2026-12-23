import { bathukamma } from './bathukamma'
import { blocks } from './blocks'
import { brahmi } from './brahmi'
import { cards } from './cards'
import { ceiling } from './ceiling'
import { checks } from './checks'
import { drum } from './drum'
import { dyebench } from './dyebench'
import { echo } from './echo'
import { emboss } from './emboss'
import { ikat } from './ikat'
import { lathe } from './lathe'
import { leaf } from './leaf'
import { lostwax } from './lostwax'
import { metre } from './metre'
import { oneline } from './oneline'
import { pickle } from './pickle'
import { quake } from './quake'
import { ricepaper } from './ricepaper'
import { shadow } from './shadow'
import { span } from './span'
import { tala } from './tala'
import { tastes } from './tastes'
import { thread } from './thread'
import { toy } from './toy'
import { veena } from './veena'

/** Things to try with your own hands, by the name a story calls them. */
export const TRY: Record<string, () => HTMLElement> = {
  bathukamma, blocks, brahmi, ceiling, drum, dyebench, echo, emboss, lathe, leaf, lostwax, oneline, pickle, quake, ricepaper, shadow, span, tala, tastes, toy, veena,
  checks: () => checks('checks'), shot: () => checks('shot'),
  ikat: () => ikat(), telia: () => ikat(true), maid: () => cards('maid'), jamdani: () => cards('mango'), vemana: () => metre('vemana'), pothana: () => metre('pothana'), spin: () => thread('cotton'), wire: () => thread('silver'),
}
