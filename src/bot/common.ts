import { Context, Markup } from 'telegraf';

export interface Session {
  step?: string;
  data?: Record<string, string>;
}

export type Ctx = Context & { session: Session };

export const REGIONS = [
  'Toshkent shahri', 'Toshkent viloyati', 'Andijon', 'Buxoro', "Farg'ona",
  'Jizzax', 'Xorazm', 'Namangan', 'Navoiy', 'Qashqadaryo',
  "Qoraqalpog'iston", 'Samarqand', 'Sirdaryo', 'Surxondaryo',
];

export const BTN = {
  check: '📝 Testni tekshirish',
  cert: '🏆 Sertifikat',
  add: "➕ Test qo'shish",
  del: "🗑 Testni o'chirish",
  edit: '✏️ Testni yangilash',
  admin: "👤 Admin qo'shish",
  rating: '📊 Studentlar reytingi',
  question: '📢 Savol tashlash',
  cancel: '❌ Bekor qilish',
};

export const studentMenu = Markup.keyboard([[BTN.check, BTN.cert]]).resize();

export const adminMenu = Markup.keyboard([
  [BTN.add, BTN.del],
  [BTN.edit, BTN.admin],
  [BTN.rating, BTN.question],
]).resize();

export const cancelMenu = Markup.keyboard([[BTN.cancel]]).resize();

// "2026-12-16" + "12:00" -> Toshkent vaqti (UTC+5)
export function toDate(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const result = new Date(`${date}T${time}:00+05:00`);
  if (isNaN(result.getTime())) return null;
  // 2026-02-30 kabi mavjud bo'lmagan sanalarni rad etish
  const local = new Date(result.getTime() + 5 * 3600_000).toISOString();
  return local.startsWith(`${date}T${time}`) ? result : null;
}

export function format(date: Date) {
  return date.toLocaleString('ru-RU', { timeZone: 'Asia/Tashkent' });
}
