import webpush from 'web-push';
import 'server-only';
import db from './db';

const vapidPublicKey = process.env.VAPID_PUBLIC_KEY || '';
const vapidPrivateKey = process.env.VAPID_PRIVATE_KEY || '';
const vapidConfigured = Boolean(vapidPublicKey && vapidPrivateKey);

if (vapidConfigured) {
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
    vapidPublicKey,
    vapidPrivateKey
  );
} else {
  console.warn('[Push] VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY belum diset, notifikasi push dinonaktifkan.');
}

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  image?: string;
}

interface PushSubscriptionRow {
  id: number;
  endpoint: string;
  p256dh: string;
  auth: string;
}

async function sendToSubscription(sub: PushSubscriptionRow, payload: PushPayload): Promise<boolean> {
  try {
    await webpush.sendNotification(
      { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      JSON.stringify(payload)
    );
    return true;
  } catch (error: unknown) {
    const pushError = error as { statusCode?: number; body?: string; message?: string } | null;
    if (pushError?.statusCode === 404 || pushError?.statusCode === 410) {
      await db.query('DELETE FROM hc_push_subscriptions WHERE id = ?', [sub.id]);
    } else {
      console.error(
        '[Push] Gagal kirim notifikasi:',
        pushError?.statusCode,
        pushError?.body || pushError?.message || error
      );
    }
    return false;
  }
}

export class PushBroadcastError extends Error {}

export async function sendPushBroadcast(payload: PushPayload): Promise<number> {
  return sendPushPerPerangkat(() => payload);
}

/**
 * Kirim push ke perangkat terdaftar dengan isi per karyawan (mis. hanya karyawan sasaran pengumuman).
 * `buatPayload` mengembalikan null = perangkat itu dilewati. Melempar PushBroadcastError seperti broadcast.
 */
export async function sendPushPerPerangkat(
  buatPayload: (karyawanId: number | null) => PushPayload | null,
  pesanTanpaPenerima = 'Belum ada perangkat terdaftar untuk notifikasi. Minta karyawan mengaktifkan notifikasi di Great.'
): Promise<number> {
  if (!vapidConfigured) {
    throw new PushBroadcastError('Konfigurasi push di server dashboard belum lengkap. Hubungi admin untuk memeriksa VAPID_PUBLIC_KEY dan VAPID_PRIVATE_KEY.');
  }

  try {
    const [subs] = await db.query('SELECT id, endpoint, p256dh, auth, karyawan_id FROM hc_push_subscriptions');
    const kiriman = (subs as (PushSubscriptionRow & { karyawan_id: number | null })[])
      .map((sub) => ({ sub, payload: buatPayload(sub.karyawan_id ?? null) }))
      .filter((item): item is { sub: PushSubscriptionRow & { karyawan_id: number | null }; payload: PushPayload } => item.payload !== null);
    if (kiriman.length === 0) {
      throw new PushBroadcastError(pesanTanpaPenerima);
    }
    const results = await Promise.all(kiriman.map(({ sub, payload }) => sendToSubscription(sub, payload)));
    const sent = results.filter(Boolean).length;
    if (sent === 0) {
      throw new PushBroadcastError('Notifikasi gagal dikirim ke semua perangkat. Subscription mungkin kedaluwarsa atau layanan push menolak pengiriman. Periksa log server dan aktifkan ulang notifikasi di Great.');
    }
    return sent;
  } catch (error: unknown) {
    if (error instanceof PushBroadcastError) throw error;
    console.error('[Push] sendPushBroadcast gagal:', error);
    throw new PushBroadcastError('Terjadi kesalahan server saat mengirim notifikasi. Periksa koneksi database dan log server sebelum mencoba lagi.');
  }
}

// Push ke satu karyawan (semua perangkat yang ia daftarkan di Great). Berbeda
// dengan broadcast: tidak melempar error, karena notifikasi hanya efek samping
// dari aksi utama (mis. minta revisi legalitas). Mengembalikan jumlah terkirim.
export async function sendPushToKaryawan(karyawanId: number, payload: PushPayload): Promise<number> {
  if (!vapidConfigured) return 0;

  try {
    const [subs] = await db.query(
      'SELECT id, endpoint, p256dh, auth FROM hc_push_subscriptions WHERE karyawan_id = ?',
      [karyawanId]
    );
    const results = await Promise.all((subs as PushSubscriptionRow[]).map((sub) => sendToSubscription(sub, payload)));
    return results.filter(Boolean).length;
  } catch (error: unknown) {
    console.error('[Push] sendPushToKaryawan gagal:', error);
    return 0;
  }
}
