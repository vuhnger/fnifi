import { earlyTeams } from '../support/nights.ts'
import { teamSizes } from '../support/team.ts'
import { winHunted } from '../support/winning.ts'

winHunted(earlyTeams(teamSizes))
