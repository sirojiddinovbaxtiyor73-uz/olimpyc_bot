import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Telegraf, session } from 'telegraf';
import { isAdmin, registerAdmin } from './admin';
import { BTN, Ctx, adminMenu } from './common';
import { PrismaService } from './prisma.service';
import { registerStudent, startStudent } from './student';

@Injectable()
export class BotService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(BotService.name);
  private bot: Telegraf<Ctx>;

  constructor(private readonly prisma: PrismaService) { }

  onModuleInit() {
    const token = process.env.BOT_TOKEN;
    if (!token) throw new Error("BOT_TOKEN .env faylida yo'q");

    this.bot = new Telegraf<Ctx>(token);
    this.bot.use(session({ defaultSession: () => ({}) }));

    this.bot.use((ctx, next) => (ctx.chat?.type === 'private' ? next() : undefined));

    const showMenu = async (ctx: Ctx) => {
      ctx.session = {};
      if (await isAdmin(ctx, this.prisma)) return ctx.reply('Admin menyusi:', adminMenu);
      return startStudent(ctx, this.prisma);
    };
    this.bot.start(showMenu);
    this.bot.hears(BTN.cancel, showMenu);

    registerAdmin(this.bot, this.prisma);
    registerStudent(this.bot, this.prisma);

    this.bot.catch((error) => this.logger.error(error));

    this.bot.launch().catch((error) => this.logger.error(error));
    this.logger.log('Bot ishga tushdi');
  }

  onModuleDestroy() {
    try {
      this.bot?.stop();
    } catch { }
  }
}
