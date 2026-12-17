import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiCreatedResponse, ApiNoContentResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import { BranchScoped, CurrentBranch, CurrentUser } from '../../common/auth/access.decorators';
import type { AuthUser } from '../../common/auth/auth-user';
import { ApiPageResponse, type Page } from '../../common/http/pagination';
import { ClassDto, ClassListQueryDto, CreateClassDto, UpdateClassDto } from './classes.dto';
import { ClassesService } from './classes.service';

@ApiTags('classes')
@Controller('classes')
export class ClassesController {
  constructor(private readonly classes: ClassesService) {}

  @Get()
  @BranchScoped()
  @ApiPageResponse(ClassDto)
  list(
    @CurrentBranch() branchId: string,
    @Query() query: ClassListQueryDto,
  ): Promise<Page<ClassDto>> {
    return this.classes.list(branchId, query);
  }

  @Get(':id')
  @BranchScoped()
  @ApiOkResponse({ type: ClassDto })
  get(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ClassDto> {
    return this.classes.get(branchId, id);
  }

  @Post()
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiCreatedResponse({ type: ClassDto })
  create(
    @CurrentBranch() branchId: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: CreateClassDto,
  ): Promise<ClassDto> {
    return this.classes.create(branchId, dto, user);
  }

  /**
   * 修改班級資料。已結業不可修改；已有報名紀錄時不可改課程與總堂數。
   * 課表版本內的班級只有總部可以修改，版本送出校稿後不可修改（409 PLAN_LOCKED）。
   */
  @Patch(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ClassDto })
  update(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateClassDto,
  ): Promise<ClassDto> {
    return this.classes.update(branchId, id, dto, user);
  }

  /** 開班：PLANNED → OPEN */
  @Post(':id/open')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ClassDto })
  open(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ClassDto> {
    return this.classes.open(branchId, id);
  }

  /** 結業：OPEN → CLOSED。結業後不可再報名、不可修改。 */
  @Post(':id/close')
  @HttpCode(200)
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @ApiOkResponse({ type: ClassDto })
  close(@CurrentBranch() branchId: string, @Param('id') id: string): Promise<ClassDto> {
    return this.classes.close(branchId, id);
  }

  /** 刪除尚未開班且沒有報名紀錄的班級。 */
  @Delete(':id')
  @BranchScoped('BRANCH_MANAGER', 'STAFF')
  @HttpCode(204)
  @ApiNoContentResponse()
  remove(
    @CurrentBranch() branchId: string,
    @Param('id') id: string,
    @CurrentUser() user: AuthUser,
  ): Promise<void> {
    return this.classes.remove(branchId, id, user);
  }
}
