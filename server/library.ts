import { join, resolve } from 'node:path';
import { connector, databaseConfig } from './database';
import { ProjectStore } from './projects';

/** Where books were stored before MariaDB; now only the default source for `npm run db:import`. */
export const legacyDirectory = (root: string) => process.env.LOREDNA_PROJECTS_DIR ? resolve(process.env.LOREDNA_PROJECTS_DIR) : join(root, 'projects');

/** The app and the MCP process open the same library from the checkout's .env. */
export const openLibrary = (root: string) => new ProjectStore(connector(() => databaseConfig(join(root, '.env'))), legacyDirectory(root));
