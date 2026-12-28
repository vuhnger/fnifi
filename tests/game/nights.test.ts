import { earlyTeams } from '../support/nights.ts'
import { smallTeams } from '../support/team.ts'
import { winEveryNight } from '../support/winning.ts'

winEveryNight(earlyTeams(smallTeams))
