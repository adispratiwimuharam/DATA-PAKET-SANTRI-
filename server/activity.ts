import { query } from './db.ts';

export async function logActivity(params: {
  userId?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  description: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}): Promise<void> {
  try {
    await query(
      `
      INSERT INTO simpak.activity_logs (user_id, action, entity_type, entity_id, description, metadata, ip_address)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7);
      `,
      [
        params.userId ?? null,
        params.action,
        params.entityType ?? null,
        params.entityId ?? null,
        params.description,
        JSON.stringify(params.metadata ?? {}),
        params.ipAddress ?? null,
      ]
    );
  } catch {
    // Log aktivitas bersifat audit sekunder, jangan memblokir alur utama jika gagal sementara
  }
}
