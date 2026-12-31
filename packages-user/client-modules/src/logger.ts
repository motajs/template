import { createLogger } from '@motajs/common';
import logInfo from './logger.json';

export const clientModulesLogger = createLogger('client-modules', logInfo);
