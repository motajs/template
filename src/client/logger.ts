import { createLogger } from '@motajs/common';
import logInfo from './logger.json';

export const clientLogger = createLogger('client', logInfo);
