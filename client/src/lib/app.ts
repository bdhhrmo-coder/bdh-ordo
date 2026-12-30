// The system's name and version as staff see them. Change them here only.
// The internal code name stays "ordo" (database, roles, Windows service, folders, request header).
export const HOSPITAL = 'Bataraza District Hospital';
export const APP_SHORT = 'Atiman';
export const APP_NAME = 'BDH Atiman';
export const APP_FULL_NAME = 'Atiman: BDH Document and Quality Monitoring System';

/** Comes from "version" in client/package.json when the client is built. */
export const APP_VERSION: string = __APP_VERSION__;

/** Year follows the PC's clock, so the notice never goes stale. */
export const YEAR = new Date().getFullYear();
export const COPYRIGHT = `Copyright © ${YEAR}. All rights reserved.`;
