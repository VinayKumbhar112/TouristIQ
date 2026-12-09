import { InMemorySafetyDatabase, type LocalSafetyDatabase } from './databaseTypes';

export const localSafetyDb: LocalSafetyDatabase = new InMemorySafetyDatabase();
export { InMemorySafetyDatabase, type LocalSafetyDatabase };
