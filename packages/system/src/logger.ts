import { createLogger } from '@motajs/common';
import logInfo from './logger.json';

export const systemLogger = createLogger('system', logInfo);
