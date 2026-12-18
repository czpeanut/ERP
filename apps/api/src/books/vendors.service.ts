import { Injectable } from '@nestjs/common';
import type { Vendor } from '@erp/db';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateVendorDto, UpdateVendorDto, VendorAccountDto, VendorDto } from './books.dto';
import { notFound, unprocessable } from './errors';

@Injectable()
export class VendorsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(includeInactive: boolean): Promise<VendorDto[]> {
    const rows = await this.prisma.vendor.findMany({
      where: includeInactive ? {} : { active: true },
      orderBy: { name: 'asc' },
    });
    return rows.map(toVendorDto);
  }

  async get(id: string): Promise<VendorDto> {
    const v = await this.prisma.vendor.findUnique({ where: { id } });
    if (!v) throw notFound('找不到這家廠商');
    return toVendorDto(v);
  }

  async create(dto: CreateVendorDto): Promise<VendorDto> {
    return toVendorDto(
      await this.prisma.vendor.create({
        data: {
          name: dto.name.trim(),
          contactName: dto.contactName ?? null,
          phone: dto.phone ?? null,
          email: dto.email ?? null,
        },
      }),
    );
  }

  async update(id: string, dto: UpdateVendorDto): Promise<VendorDto> {
    await this.get(id);
    return toVendorDto(
      await this.prisma.vendor.update({
        where: { id },
        data: {
          name: dto.name?.trim(),
          contactName: dto.contactName,
          phone: dto.phone,
          email: dto.email,
          active: dto.active,
        },
      }),
    );
  }

  async accounts(id: string): Promise<VendorAccountDto[]> {
    await this.get(id);
    const users = await this.prisma.user.findMany({
      where: { vendorId: id },
      orderBy: { name: 'asc' },
      select: { id: true, name: true, email: true },
    });
    return users.map((u) => ({ userId: u.id, name: u.name, email: u.email }));
  }

  /** 把擁有「廠商」角色的帳號連結到廠商。 */
  async linkAccount(id: string, userId: string): Promise<VendorAccountDto[]> {
    await this.get(id);
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { roles: { select: { role: true } } },
    });
    if (!user) throw notFound('找不到這個帳號');
    if (!user.roles.some((r) => r.role === 'VENDOR')) {
      throw unprocessable('只有「廠商」角色的帳號可以連結到廠商');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { vendorId: id } });
    return this.accounts(id);
  }

  async unlinkAccount(id: string, userId: string): Promise<VendorAccountDto[]> {
    await this.prisma.user.updateMany({
      where: { id: userId, vendorId: id },
      data: { vendorId: null },
    });
    return this.accounts(id);
  }
}

export function toVendorDto(v: Vendor): VendorDto {
  return {
    id: v.id,
    name: v.name,
    contactName: v.contactName,
    phone: v.phone,
    email: v.email,
    active: v.active,
  };
}
