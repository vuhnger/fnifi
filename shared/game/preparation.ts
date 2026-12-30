import { prepareCrawlways } from '../map/crawlways.ts'
import { prepareObjectives } from '../objectives/objectives.ts'

export const prepareBuilding = () => prepareObjectives() && prepareCrawlways()
