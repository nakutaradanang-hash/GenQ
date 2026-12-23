import { and, desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { projects, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName?: string | null) {
  try {
    const result = await db
      .insert(users)
      .values({
        uid,
        email: email || `${uid}@users.local`,
        displayName: displayName ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: email || `${uid}@users.local`,
          displayName: displayName ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Could not sync account right now.', { cause: error });
  }
}

export async function listUserProjects(uid: string) {
  try {
    return await db
      .select({
        id: projects.id,
        localId: projects.localId,
        title: projects.title,
        kind: projects.kind,
        prompt: projects.prompt,
        summary: projects.summary,
        engine: projects.engine,
        payload: projects.payload,
        driveFileId: projects.driveFileId,
        createdAt: projects.createdAt,
        updatedAt: projects.updatedAt,
      })
      .from(projects)
      .innerJoin(users, eq(projects.userId, users.id))
      .where(eq(users.uid, uid))
      .orderBy(desc(projects.updatedAt))
      .limit(100);
  } catch (error) {
    console.error('Database list projects failed:', error);
    throw new Error('Could not load saved projects.', { cause: error });
  }
}

export interface UpsertProjectInput {
  localId: string;
  title: string;
  kind: string;
  prompt: string;
  summary: string;
  engine: string;
  payload: Record<string, unknown>;
  driveFileId?: string | null;
}

export async function upsertUserProject(uid: string, email: string, input: UpsertProjectInput, displayName?: string | null) {
  try {
    const user = await getOrCreateUser(uid, email, displayName);
    const existing = await db
      .select({ id: projects.id, userId: projects.userId })
      .from(projects)
      .where(eq(projects.localId, input.localId))
      .limit(1);

    if (existing.length > 0 && existing[0].userId !== user.id) {
      throw new Error('Permission denied for this project.');
    }

    const result = await db
      .insert(projects)
      .values({
        localId: input.localId,
        userId: user.id,
        title: input.title,
        kind: input.kind,
        prompt: input.prompt,
        summary: input.summary,
        engine: input.engine,
        payload: input.payload,
        driveFileId: input.driveFileId ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: projects.localId,
        set: {
          title: input.title,
          kind: input.kind,
          prompt: input.prompt,
          summary: input.summary,
          engine: input.engine,
          payload: input.payload,
          driveFileId: input.driveFileId ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    if (error instanceof Error && error.message === 'Permission denied for this project.') {
      throw error;
    }
    console.error('Database upsert project failed:', error);
    throw new Error('Could not save project to cloud.', { cause: error });
  }
}

export async function deleteUserProject(uid: string, localId: string) {
  try {
    const foundUser = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);
    if (foundUser.length === 0) return false;
    const deleted = await db
      .delete(projects)
      .where(and(eq(projects.userId, foundUser[0].id), eq(projects.localId, localId)))
      .returning({ id: projects.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Database delete project failed:', error);
    throw new Error('Could not delete project from cloud.', { cause: error });
  }
}
