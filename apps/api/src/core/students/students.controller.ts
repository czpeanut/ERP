import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch } from '../../common/auth/access.decorators';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import {
  CreateStudentDto,
  DuplicateCandidateDto,
  DuplicateQueryDto,
  LinkGuardianDto,
  StudentDetailDto,
  StudentDto,
  StudentListQueryDto,
  UpdateStudentDto,
} from './students.dto';
import { StudentsService } from './students.service';

/**
 * 學生資料全公司共用：任何分校的主任與行政都能查詢與維護基本資料，
 * 但報名紀錄只回傳目前分校（@CurrentBranch）的。
 */
@ApiTags('students')
@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @Get()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiPageResponse(StudentDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: StudentListQueryDto,
  ): Promise<Page<StudentDto>> {
    return this.students.list(branchId, query);
  }

  /** 建檔前檢查：姓名相同、且學生或家長電話相同的既有學生。 */
  @Get('duplicates')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: [DuplicateCandidateDto] })
  duplicates(@Query() query: DuplicateQueryDto): Promise<DuplicateCandidateDto[]> {
    return this.students.findDuplicates(query.name, [query.phone]);
  }

  @Get(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: StudentDetailDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<StudentDetailDto> {
    return this.students.get(branchId, id);
  }

  /**
   * 新增學生，可一併新增或指定家長。
   * 姓名＋電話與既有學生相同時回 409 DUPLICATE（details.candidates 為可能重複的學生），
   * 確認不是同一人後帶 allowDuplicate: true 重新送出。
   */
  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: StudentDto })
  create(@Body() dto: CreateStudentDto): Promise<StudentDto> {
    return this.students.create(dto);
  }

  @Patch(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: StudentDto })
  update(@Param('id') id: string, @Body() dto: UpdateStudentDto): Promise<StudentDto> {
    return this.students.update(id, dto);
  }

  /** 停用學生（不實際刪除）。可用 PATCH active=true 重新啟用。 */
  @Delete(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: StudentDto })
  remove(@Param('id') id: string): Promise<StudentDto> {
    return this.students.deactivate(id);
  }

  /** 新增或更新學生與家長的關係（關係、主要聯絡人）。 */
  @Put(':id/guardians/:guardianId')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(204)
  @ApiNoContentResponse()
  linkGuardian(
    @Param('id') id: string,
    @Param('guardianId') guardianId: string,
    @Body() dto: LinkGuardianDto,
  ): Promise<void> {
    return this.students.linkGuardian(id, guardianId, dto);
  }

  @Delete(':id/guardians/:guardianId')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(204)
  @ApiNoContentResponse()
  unlinkGuardian(@Param('id') id: string, @Param('guardianId') guardianId: string): Promise<void> {
    return this.students.unlinkGuardian(id, guardianId);
  }
}
