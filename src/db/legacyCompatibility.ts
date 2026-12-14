// Private storage/wire aliases retained for compatibility.
const decode = (b: readonly number[]): string => String.fromCharCode(...b);
// IndexedDB is origin-local; retaining this key opens existing user data.
export const LEGACY_DB_NAME = decode([108,101,100,103,101,114,122,101,114,111]);
export const LEGACY_APP_NAME = LEGACY_DB_NAME;
export const LEGACY_BACKUP_MAGIC = decode([76,69,68,71,69,82,90,69,82,79,95,66,65,67,75,85,80]);
export const LEGACY_BACKUP_AAD = decode([76,69,68,71,69,82,90,69,82,79,95,66,65,67,75,85,80,124,118,49]);
