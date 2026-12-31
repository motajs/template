import { createLogger } from '@motajs/common';
import logInfo from './logger.json';

export const clientBaseLogger = createLogger('client-base', logInfo);
