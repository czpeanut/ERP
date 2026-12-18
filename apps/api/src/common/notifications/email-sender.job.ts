import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { PrismaService } from '../../prisma/prisma.service';
import { JobsService } from './jobs.service';

const BATCH = 20;
const MAX_ATTEMPTS = 5;

/**
 * 寄出 email_outbox 中的信件。設定 SMTP_URL（例如 smtps://user:pass@smtp.example.com）與 MAIL_FROM 才會真的寄；
 * 未設定時只寫日誌並標記為已寄出，方便開發與測試。
 */
@Injectable()
export class EmailSenderJob implements OnModuleInit {
  static readonly NAME = 'email-sender';
  private readonly logger = new Logger(EmailSenderJob.name);
  private transporter: Transporter | null | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register({ name: EmailSenderJob.NAME, intervalMs: 60_000, run: () => this.run() });
  }

  private transport(): Transporter | null {
    if (this.transporter === undefined) {
      const url = process.env.SMTP_URL;
      this.transporter = url && process.env.MAIL_FROM ? createTransport(url) : null;
    }
    return this.transporter;
  }

  async run(): Promise<number> {
    const pending = await this.prisma.emailOutbox.findMany({
      where: { status: 'PENDING' },
      orderBy: { createdAt: 'asc' },
      take: BATCH,
    });
    const transport = this.transport();
    for (const mail of pending) {
      try {
        if (transport) {
          await transport.sendMail({
            from: process.env.MAIL_FROM,
            to: mail.to,
            subject: mail.subject,
            text: mail.body,
          });
        } else {
          this.logger.log(`（未設定 SMTP，略過寄送）${mail.to}：${mail.subject}`);
        }
        await this.prisma.emailOutbox.update({
          where: { id: mail.id },
          data: { status: 'SENT', sentAt: new Date(), attempts: { increment: 1 } },
        });
      } catch (e) {
        const attempts = mail.attempts + 1;
        await this.prisma.emailOutbox.update({
          where: { id: mail.id },
          data: {
            attempts,
            lastError: e instanceof Error ? e.message : String(e),
            status: attempts >= MAX_ATTEMPTS ? 'FAILED' : 'PENDING',
          },
        });
      }
    }
    return pending.length;
  }
}
