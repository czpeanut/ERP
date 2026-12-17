import { Injectable } from '@nestjs/common';
import { type DomainEvent, OnDomainEvent } from '../../common/events/domain-event-bus';
import { BranchesService } from '../../core/branches.service';
import { ClassesService } from '../../core/classes.service';
import { FeePlansService } from '../fee-plans/fee-plans.service';
import { conflict } from '../shared/errors';
import { buildInvoiceLines } from './invoice-calc';
import { InvoicesService } from './invoices.service';

/** 系統觸發（沒有操作者）時寫入 `Invoice.createdById` 的值。 */
export const SYSTEM_ACTOR = 'system';

/**
 * 報名後自動開帳單：訂閱 `enrollment.created`，依班級的預設收費方案開立帳單。
 *
 * 在報名的交易內同步執行（寫入一律用 `event.tx`）；這裡丟出錯誤，整筆報名回復，
 * 因此「報名成功就一定有帳單」。班級沒有預設收費方案時拒絕報名（409）。
 */
@Injectable()
export class EnrollmentInvoicer {
  constructor(
    private readonly branches: BranchesService,
    private readonly classes: ClassesService,
    private readonly feePlans: FeePlansService,
    private readonly invoices: InvoicesService,
  ) {}

  @OnDomainEvent('enrollment.created')
  async onEnrollmentCreated(event: DomainEvent<'enrollment.created'>): Promise<void> {
    const { tx, payload } = event;
    const klass = await this.classes.findInBranch(payload.branchId, payload.classId, tx);
    const plan = await this.feePlans.findDefault(klass.id, tx);
    if (!plan) {
      throw conflict('班級尚未設定收費方案，無法報名；請先建立收費方案', { classId: klass.id });
    }
    const lines = buildInvoiceLines(plan.items, payload.startSessionSeq, klass.totalSessions);

    await this.invoices.create(tx, {
      branchId: payload.branchId,
      studentId: payload.studentId,
      enrollmentId: payload.enrollmentId,
      feePlanId: plan.id,
      lines,
      dueDays: (await this.branches.findInfo(payload.branchId, tx)).invoiceDueDays,
      createdById: payload.actorUserId ?? SYSTEM_ACTOR,
      issuedAt: event.occurredAt,
    });
  }
}
