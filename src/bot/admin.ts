import { Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { BTN, Ctx, adminMenu, cancelMenu, format, toDate } from './common';
import { PrismaService } from './prisma.service';

export async function isAdmin(ctx: Ctx, prisma: PrismaService) {
  if (String(ctx.from!.id) === process.env.ADMIN_ID) return true;
  const admin = await prisma.admin.findUnique({
    where: { telegramId: BigInt(ctx.from!.id) },
  });
  return !!admin;
}

export function registerAdmin(bot: Telegraf<Ctx>, prisma: PrismaService) {
  const begin = (button: string, step: string, question: string) =>
    bot.hears(button, async (ctx, next) => {
      if (!(await isAdmin(ctx, prisma))) return next();
      ctx.session = { step, data: {} };
      await ctx.reply(question, cancelMenu);
    });

  begin(BTN.add, 'add:code', 'Yangi test ID sini kiriting:');
  begin(BTN.edit, 'edit:code', 'Yangilanadigan test ID sini kiriting:');
  begin(BTN.del, 'del', "O'chiriladigan test ID sini kiriting:");
  begin(BTN.admin, 'admin', 'Yangi adminning Telegram ID sini kiriting:');
  begin(BTN.rating, 'rating', 'Test ID sini kiriting:');
  begin(BTN.question, 'question', 'Savolni yuboring (matn, rasm yoki fayl):');

  bot.on(message(), async (ctx, next) => {
    const { step, data = {} } = ctx.session;
    const isAdminStep = /^(add|edit):|^(del|admin|rating|question)$/.test(step ?? '');
    if (!isAdminStep || !(await isAdmin(ctx, prisma))) return next();

    const done = (text: string) => {
      ctx.session = {};
      return ctx.reply(text, adminMenu);
    };

    if (step === 'question') {
      const students = await prisma.student.findMany({ select: { telegramId: true } });
      let sent = 0;
      for (const s of students) {
        try {
          await ctx.telegram.copyMessage(Number(s.telegramId), ctx.chat.id, ctx.message.message_id);
          sent++;
        } catch {}
        await new Promise((r) => setTimeout(r, 50));
      }
      return done(`Yuborildi: ${sent}/${students.length}`);
    }

    if (!('text' in ctx.message)) return ctx.reply('Matn yuboring.');
    const text = ctx.message.text.trim();
    const [action, field] = step!.split(':');

    if (step === 'del') {
      const { count } = await prisma.test.deleteMany({ where: { code: text } });
      return done(count ? "Test o'chirildi." : 'Test topilmadi.');
    }

    if (step === 'admin') {
      if (!/^\d{5,15}$/.test(text)) return ctx.reply('Faqat raqam kiriting.');
      const telegramId = BigInt(text);
      await prisma.admin.upsert({ where: { telegramId }, update: {}, create: { telegramId } });
      return done("Admin qo'shildi.");
    }

    if (step === 'rating') {
      const test = await prisma.test.findUnique({ where: { code: text } });
      if (!test) return done('Test topilmadi.');
      const results = await prisma.result.findMany({
        where: { testId: test.id },
        include: { student: true },
        orderBy: [{ correct: 'desc' }, { createdAt: 'asc' }],
        take: 30,
      });
      const list = results.map(
        (r, i) =>
          `${i + 1}. ${r.student.fullName} (${r.student.school}, ${r.student.grade}-sinf) — ${r.correct}/${r.total}`,
      );
      return done(list.join('\n') || "Hali natija yo'q.");
    }

    
    if (field === 'code') {
      if (!/^\w{1,20}$/.test(text)) return ctx.reply('ID faqat harf va raqamdan iborat bo\'lsin.');
      const exists = await prisma.test.findUnique({ where: { code: text } });
      if (action === 'add' && exists) return ctx.reply('Bu ID band, boshqasini kiriting.');
      if (action === 'edit' && !exists) return ctx.reply('Test topilmadi, qayta kiriting.');
      data.code = text;
      ctx.session.step = `${action}:answers`;
      return ctx.reply('Test javoblarini kiriting (masalan: aaabbdd):');
    }

    if (field === 'answers') {
      if (!/^[a-zA-Z]+$/.test(text)) return ctx.reply('Faqat lotin harflari.');
      data.answers = text.toLowerCase();
      ctx.session.step = `${action}:date`;
      return ctx.reply('Boshlanish sanasi (2026-12-16):');
    }

    if (field === 'date') {
      if (!toDate(text, '00:00')) return ctx.reply("Sana noto'g'ri. Masalan: 2026-12-16");
      data.date = text;
      ctx.session.step = `${action}:start`;
      return ctx.reply('Boshlanish soati (12:00):');
    }

    if (field === 'start') {
      if (!toDate(data.date, text)) return ctx.reply("Vaqt noto'g'ri. Masalan: 12:00");
      data.start = text;
      ctx.session.step = `${action}:end`;
      return ctx.reply('Tugash soati (14:00):');
    }

    const startAt = toDate(data.date, data.start)!;
    const endAt = toDate(data.date, text);
    if (!endAt || endAt <= startAt)
      return ctx.reply("Tugash vaqti boshlanishdan keyin bo'lsin (masalan: 14:00).");

    const values = { answers: data.answers, startAt, endAt };
    await prisma.test.upsert({
      where: { code: data.code },
      update: values,
      create: { code: data.code, ...values },
    });
    return done(`✅ Test ${data.code} saqlandi.\n${format(startAt)} — ${format(endAt)}`);
  });
}
