import { earlyTeams } from '../support/nights.ts'
import { teamSizes } from '../support/team.ts'
import { winEveryNight } from '../support/winning.ts'

winEveryNight(earlyTeams(teamSizes))
