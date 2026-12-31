import { Markup, Telegraf } from 'telegraf';
import { message } from 'telegraf/filters';
import { BTN, Ctx, REGIONS, format, studentMenu } from './common';
import { createCertificate } from './certificate';
import { PrismaService } from './prisma.service';

async function isSubscribed(ctx: Ctx) {
  const channel = process.env.CHANNEL_USERNAME;
  if (!channel) return true;
  const member = await ctx.telegram.getChatMember(channel, ctx.from!.id);
  return !['left', 'kicked'].includes(member.status);
}

async function askSubscribe(ctx: Ctx) {
  const name = process.env.CHANNEL_USERNAME!.replace('@', '');
  await ctx.reply(
    "Botdan foydalanish uchun kanalga obuna bo'ling:",
    Markup.inlineKeyboard([
      [Markup.button.url('Kanalga kirish', `https://t.me/${name}`)],
      [Markup.button.callback('✅ Tekshirish', 'check_sub')],
    ]),
  );
}

export async function startStudent(ctx: Ctx, prisma: PrismaService) {
  ctx.session = {};
  if (!(await isSubscribed(ctx))) return askSubscribe(ctx);

  const student = await prisma.student.findUnique({
    where: { telegramId: BigInt(ctx.from!.id) },
  });
  if (student) return ctx.reply('Menyu:', studentMenu);

  ctx.session = { step: 'reg:name', data: {} };
  await ctx.reply('Ism va familiyangizni lotin harflarida kiriting:', Markup.removeKeyboard());
}

export function registerStudent(bot: Telegraf<Ctx>, prisma: PrismaService) {
  const findStudent = (ctx: Ctx) =>
    prisma.student.findUnique({ where: { telegramId: BigInt(ctx.from!.id) } });

  bot.action('check_sub', async (ctx) => {
    await ctx.answerCbQuery();
    await startStudent(ctx, prisma);
  });

  bot.hears(BTN.check, async (ctx) => {
    if (!(await isSubscribed(ctx))) return askSubscribe(ctx);
    if (!(await findStudent(ctx))) return startStudent(ctx, prisma);
    ctx.session = { step: 'check' };
    await ctx.reply('Test ID va javoblarni yuboring.\nMasalan: 77-abdbabababbbdba');
  });

  bot.hears(BTN.cert, async (ctx) => {
    ctx.session = {};
    const student = await findStudent(ctx);
    if (!student) return startStudent(ctx, prisma);

    // sertifikat faqat tugagan testlar uchun
    const results = await prisma.result.findMany({
      where: { studentId: student.id, test: { endAt: { lt: new Date() } } },
      include: { test: true },
      orderBy: { createdAt: 'desc' },
      take: 10,
    });
    if (!results.length) return ctx.reply("Hozircha sertifikat yo'q. Test tugashini kuting.");

    await ctx.reply(
      'Qaysi test uchun?',
      Markup.inlineKeyboard(
        results.map((r) => [Markup.button.callback(`Test ${r.test.code}`, `cert:${r.id}`)]),
      ),
    );
  });

  bot.action(/^cert:(\d+)$/, async (ctx) => {
    await ctx.answerCbQuery();
    const result = await prisma.result.findFirst({
      where: {
        id: Number(ctx.match[1]),
        student: { telegramId: BigInt(ctx.from.id) },
        test: { endAt: { lt: new Date() } },
      },
      include: { student: true, test: true },
    });
    if (!result) return ctx.reply('Natija topilmadi.');

    const pdf = await createCertificate(
      result.student.fullName, result.test.code, result.correct, result.total,
    );
    await ctx.replyWithDocument({ source: pdf, filename: `sertifikat-${result.test.code}.pdf` });
  });

  bot.on(message('contact'), async (ctx, next) => {
    if (ctx.session.step !== 'reg:phone') return next();
    const { contact } = ctx.message;
    if (contact.user_id !== ctx.from.id) return ctx.reply("O'zingizning raqamingizni yuboring.");
    ctx.session.data!.phone = contact.phone_number;
    ctx.session.step = 'reg:region';
    await ctx.reply('Viloyatingizni tanlang:', Markup.keyboard(REGIONS, { columns: 2 }).resize());
  });

  bot.on(message('text'), async (ctx, next) => {
    const { step, data = {} } = ctx.session;
    const text = ctx.message.text.trim();

    switch (step) {
      case 'reg:name':
        if (!/^[a-zA-Z'‘’ʻʼ` -]{5,60}$/.test(text))
          return ctx.reply('Ism familiyani lotin harflarida kiriting.');
        data.fullName = text.replace(/[‘’ʻʼ`]/g, "'");
        ctx.session.step = 'reg:phone';
        return ctx.reply(
          'Telefon raqamingizni yuboring:',
          Markup.keyboard([Markup.button.contactRequest('📱 Raqamni yuborish')]).resize(),
        );

      case 'reg:phone':
        return ctx.reply('Pastdagi tugma orqali yuboring.');

      case 'reg:region':
        if (!REGIONS.includes(text)) return ctx.reply('Tugmalardan birini tanlang.');
        data.region = text;
        ctx.session.step = 'reg:district';
        return ctx.reply('Tumaningizni kiriting:', Markup.removeKeyboard());

      case 'reg:district':
        data.district = text;
        ctx.session.step = 'reg:school';
        return ctx.reply('Maktabingizni kiriting (masalan: 15-maktab):');

      case 'reg:school':
        data.school = text;
        ctx.session.step = 'reg:grade';
        return ctx.reply('Nechanchi sinfda o\'qiysiz? (1-11)');

      case 'reg:grade': {
        const grade = Number(text);
        if (!Number.isInteger(grade) || grade < 1 || grade > 11)
          return ctx.reply('1 dan 11 gacha son kiriting.');
        await prisma.student.create({
          data: {
            telegramId: BigInt(ctx.from.id),
            fullName: data.fullName,
            phone: data.phone,
            region: data.region,
            district: data.district,
            school: data.school,
            grade,
          },
        });
        ctx.session = {};
        return ctx.reply("✅ Ro'yxatdan o'tdingiz!", studentMenu);
      }

      case 'check': {
        const match = text.match(/^(\w+)\s*-\s*([a-zA-Z]+)$/);
        if (!match) return ctx.reply('Format: 77-abdbab');
        const [, code, raw] = match;
        const answers = raw.toLowerCase();

        const student = await findStudent(ctx);
        const test = await prisma.test.findUnique({ where: { code } });
        if (!student) return startStudent(ctx, prisma);
        if (!test) return ctx.reply('Bunday test topilmadi.');

        const now = new Date();
        if (now < test.startAt) return ctx.reply(`Test ${format(test.startAt)} da boshlanadi.`);
        if (now > test.endAt) return ctx.reply('Test vaqti tugagan.');
        if (answers.length !== test.answers.length)
          return ctx.reply(`Javoblar soni ${test.answers.length} ta bo'lishi kerak.`);

        const old = await prisma.result.findUnique({
          where: { studentId_testId: { studentId: student.id, testId: test.id } },
        });
        if (old) return ctx.reply('Siz bu testni topshirgansiz.');

        const marks = [...answers].map((a, i) => a === test.answers[i]);
        const correct = marks.filter(Boolean).length;
        await prisma.result.create({
          data: { studentId: student.id, testId: test.id, answers, correct, total: marks.length },
        });
        ctx.session = {};
        const list = marks.map((ok, i) => `${i + 1}${ok ? '✅' : '❌'}`).join('  ');
        return ctx.reply(`${list}\n\nNatija: ${correct}/${marks.length}`, studentMenu);
      }

      default:
        return next();
    }
  });
}
