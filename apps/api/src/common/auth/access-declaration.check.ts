import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import { ACCESS_KEY } from './access.decorators';

/** 啟動時檢查：所有路由都必須宣告 @Public / @Authenticated / @HqOnly / @BranchScoped / @TeamScoped。 */
@Injectable()
export class AccessDeclarationCheck implements OnApplicationBootstrap {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  onApplicationBootstrap() {
    const missing = findRoutesWithoutAccess(this.discovery, this.scanner, this.reflector);
    if (missing.length > 0) {
      throw new Error(
        `以下 API 未宣告存取規則（@Public/@Authenticated/@HqOnly/@BranchScoped/@TeamScoped）：\n  ${missing.join('\n  ')}`,
      );
    }
  }
}

export function findRoutesWithoutAccess(
  discovery: DiscoveryService,
  scanner: MetadataScanner,
  reflector: Reflector,
): string[] {
  const missing: string[] = [];
  for (const wrapper of discovery.getControllers()) {
    const instance = wrapper.instance as object | undefined;
    if (!instance) continue;
    const proto = Object.getPrototypeOf(instance) as Record<string, unknown>;
    const classRule = reflector.get(ACCESS_KEY, instance.constructor);
    for (const name of scanner.getAllMethodNames(proto)) {
      const handler = proto[name] as (...args: unknown[]) => unknown;
      if (reflector.get(PATH_METADATA, handler) === undefined) continue; // 不是路由
      if (!classRule && !reflector.get(ACCESS_KEY, handler)) {
        missing.push(`${instance.constructor.name}.${name}`);
      }
    }
  }
  return missing;
}
