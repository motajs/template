import { generateSidebar } from './api';
import { generateLoggerDocs } from './logger';

(async () => {
    await generateSidebar();
    await generateLoggerDocs();
})();
