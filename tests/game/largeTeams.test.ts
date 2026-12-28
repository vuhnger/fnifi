import { earlyTeams } from '../support/nights.ts'
import { largeTeams } from '../support/team.ts'
import { winEveryNight } from '../support/winning.ts'

winEveryNight(earlyTeams(largeTeams))
