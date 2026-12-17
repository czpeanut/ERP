import { Module } from '@nestjs/common';
import { SessionQueriesModule } from '../scheduling/session-query.service';
import { AuditModule } from './audit/audit.module';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { SessionsService } from './auth/sessions.service';
import { BranchesController } from './branches/branches.controller';
import { BranchesService } from './branches/branches.service';
import { ClassesController } from './classes/classes.controller';
import { ClassesService } from './classes/classes.service';
import { ClassroomsController } from './classrooms/classrooms.controller';
import { ClassroomsService } from './classrooms/classrooms.service';
import { CoursesController } from './courses/courses.controller';
import { CoursesService } from './courses/courses.service';
import { EnrollmentsController } from './enrollments/enrollments.controller';
import { EnrollmentsService } from './enrollments/enrollments.service';
import { GuardiansController } from './guardians/guardians.controller';
import { GuardiansService } from './guardians/guardians.service';
import { OrganizationController } from './organization/organization.controller';
import { OrganizationService } from './organization/organization.service';
import { StudentsController } from './students/students.controller';
import { StudentsService } from './students/students.service';
import { BranchUsersController, MeController, UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';

/**
 * 基礎模組（擁有者：A3）：帳號權限、分校、學生、班級、報名、出缺勤、稽核。
 * 其他模組可使用的 service 由 exports 匯出，import 路徑為 `../core/<名稱>.service`。
 */
@Module({
  imports: [AuditModule, SessionQueriesModule],
  controllers: [
    AuthController,
    BranchesController,
    OrganizationController,
    CoursesController,
    ClassroomsController,
    ClassesController,
    StudentsController,
    GuardiansController,
    EnrollmentsController,
    UsersController,
    BranchUsersController,
    MeController,
  ],
  providers: [
    AuthService,
    SessionsService,
    BranchesService,
    OrganizationService,
    CoursesService,
    ClassroomsService,
    ClassesService,
    StudentsService,
    GuardiansService,
    EnrollmentsService,
    UsersService,
  ],
  exports: [
    BranchesService,
    ClassroomsService,
    ClassesService,
    StudentsService,
    EnrollmentsService,
  ],
})
export class CoreModule {}
